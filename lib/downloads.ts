import AsyncStorage from "@react-native-async-storage/async-storage";
import { getPrefs, isWifi } from "./prefs";
import * as FileSystem from "expo-file-system/legacy";
import * as Linking from "expo-linking";
import * as MediaLibrary from "expo-media-library/legacy";
import { Platform } from "react-native";

import type { MovieSubtitle } from "@shared/moviebox";
import { orderSubtitlesEnglishFirst, type SubtitleTrackMeta } from "@/lib/subtitles";
import { getApiBaseUrl } from "@/constants/oauth";
import { notifyDownloadComplete, requestNotificationPermission } from "@/lib/notifications";
import { getSettings } from "@/lib/library";
import { fetchDownloadPlayback } from "@/lib/moviebox-client";
import { cancelBackgroundDownload, clearBackgroundDownloadRecordMapping, getBackgroundDownloadIdForRecord, getBackgroundDownloadStatus, isBackgroundDownloadSupported, pauseBackgroundDownload, resumeBackgroundDownload, setBackgroundDownloadNotificationsEnabled, startBackgroundDownload } from "@/modules/cinemax-background-download";

const STORAGE_KEY = "cinemax.downloads.v2";
const DOWNLOAD_DIR = `${FileSystem.documentDirectory ?? ""}Cinemax Downloads/`;
const MEDIA_HEADERS = {
  Accept: "*/*",
  Referer: "https://123movienow.cc/",
  Origin: "https://123movienow.cc",
  "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36",
};

type DownloadStatus = "queued" | "downloading" | "paused" | "completed" | "failed";

export type DownloadRecord = {
  id: string;
  subjectId: string;
  detailPath: string;
  title: string;
  seriesTitle?: string;
  episodeTitle?: string;
  cover: string;
  quality: string;
  season: number;
  episode: number;
  url: string;
  localUri?: string;
  partUri?: string;
  subtitleUris?: string[];
  subtitleUrls?: string[];
  /** Language of each subtitleUrls entry, same order (English first). */
  subtitleTracks?: SubtitleTrackMeta[];
  resumeData?: string;
  nativeDownloadId?: number;
  nativeSubtitleDownloadIds?: number[];
  nativeSubtitleRecordIds?: string[];
  downloadedBytes?: number;
  totalBytes?: number;
  includeExtras: boolean;
  savedToDevice?: boolean;
  status: DownloadStatus;
  percent: number;
  error?: string;
  createdAt: number;
  updatedAt: number;
};

const activeTasks = new Map<string, FileSystem.DownloadResumable>();
const activeRuns = new Map<string, Promise<DownloadRecord>>();

function safeName(value: string): string {
  return value.replace(/[^A-Za-z0-9 _-]/g, "").trim().slice(0, 80) || "Cinemax Episode";
}

function episodeLabel(season: number, episode: number): string {
  return season > 0 ? ` S${String(season).padStart(2, "0")}E${String(episode).padStart(2, "0")}` : "";
}

function parseStreamRequest(raw: string): { url: string; headers: Record<string, string> } {
  const [url, ...options] = raw.split("|");
  const headers: Record<string, string> = {};
  const names: Record<string, string> = { referer: "Referer", origin: "Origin", cookie: "Cookie", "user-agent": "User-Agent" };
  for (const option of options) {
    const separator = option.indexOf("=");
    if (separator <= 0) continue;
    const name = names[option.slice(0, separator).trim().toLowerCase()];
    const value = option.slice(separator + 1).trim();
    if (name && value) headers[name] = value;
  }
  return { url: url.trim(), headers };
}

function isAdaptiveUrl(url: string): boolean {
  const clean = parseStreamRequest(url).url.split("?", 1)[0].toLowerCase();
  return clean.endsWith(".m3u8") || clean.endsWith(".mpd");
}

export function isDownloadableStream(stream: { url: string; format?: string }): boolean {
  // HLS downloads via native segment-merge engine; DASH still playback-only.
  if (/^dash$/i.test(stream.format ?? "") || stream.url.split("?",1)[0].toLowerCase().endsWith(".mpd")) return false;
  return true;
}
export function isHlsStream(stream: { url: string; format?: string }): boolean {
  return /^hls$/i.test(stream.format ?? "") || isAdaptiveUrl(stream.url) || stream.url.includes("/api/movies/hls") || stream.url.includes("%2Fapi%2Fmovies%2Fhls");
}

function subtitleExtension(url: string): string {
  const clean = url.split("?", 1)[0].toLowerCase();
  return clean.endsWith(".vtt") ? ".vtt" : clean.endsWith(".ass") || clean.endsWith(".ssa") ? ".ass" : ".srt";
}

function now(): number {
  return Date.now();
}

async function saveAll(records: DownloadRecord[]): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(records));
}

async function reconcileNativeDownloads(records: DownloadRecord[]): Promise<DownloadRecord[]> {
  if (!isBackgroundDownloadSupported()) return records;
  let changed = false;
  const next = await Promise.all(records.map(async (record) => {
    if (!record.nativeDownloadId) return record;
    // A completed download with its file already in place needs no native
    // reconciliation — this also protects downloads finished by older app
    // versions whose native ids the current engine no longer knows.
    if (record.status === "completed" && record.localUri) return record;
    const native = await getBackgroundDownloadStatus(record.nativeDownloadId).catch(() => null);
    if (!native) return record;
    const percent = native.totalBytes > 0 ? Math.min(100, Math.round((native.downloadedBytes / native.totalBytes) * 100)) : record.percent;
    const missingCompletedUri = native.status === "completed" && !native.localUri?.trim();
    const status: DownloadStatus = native.status === "completed" && !missingCompletedUri
      ? "completed"
      : native.status === "failed" || native.status === "unknown" || missingCompletedUri
        ? "failed"
        : native.status === "paused"
          ? "paused"
          : native.status === "pending"
            ? "queued"
            : "downloading";
    const subtitleUris = [...(record.subtitleUris ?? [])];
    const nativeSubtitleDownloadIds = [...(record.nativeSubtitleDownloadIds ?? [])];
    for (const [index, recordId] of (record.nativeSubtitleRecordIds ?? []).entries()) {
      if (!nativeSubtitleDownloadIds[index]) {
        const recoveredId = await getBackgroundDownloadIdForRecord(recordId).catch(() => null);
        if (recoveredId) {
          nativeSubtitleDownloadIds[index] = recoveredId;
          changed = true;
        }
      }
    }
    for (const subtitleId of nativeSubtitleDownloadIds) {
      const subtitle = await getBackgroundDownloadStatus(subtitleId).catch(() => null);
      if (subtitle?.status === "completed" && subtitle.localUri && !subtitleUris.includes(subtitle.localUri)) subtitleUris.push(subtitle.localUri);
    }
    const failure = native.status === "unknown" ? "Android download record is unavailable. Remove it and download again." : missingCompletedUri ? "Android finished the download but did not return a local video URI. Remove it and download again." : `Android download failed (${native.reason})`;
    const updated: DownloadRecord = { ...record, nativeSubtitleDownloadIds: nativeSubtitleDownloadIds.length ? nativeSubtitleDownloadIds : record.nativeSubtitleDownloadIds, status, percent: status === "completed" ? 100 : percent, downloadedBytes: native.downloadedBytes > 0 ? native.downloadedBytes : record.downloadedBytes, totalBytes: native.totalBytes > 0 ? native.totalBytes : record.totalBytes, localUri: status === "completed" ? native.localUri : record.localUri, subtitleUris: subtitleUris.length ? subtitleUris : record.subtitleUris, error: status === "failed" ? failure : undefined, updatedAt: now() };
    if (JSON.stringify(updated) !== JSON.stringify(record)) changed = true;
    return updated;
  }));
  if (changed) await saveAll(next);
  return next;
}

export async function listDownloads(): Promise<DownloadRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    const records = raw ? (JSON.parse(raw) as DownloadRecord[]) : [];
    let changed = false;
    const normalized = await Promise.all(records.map(async (record) => {
      let recovered = record;
      if (!recovered.nativeDownloadId && isBackgroundDownloadSupported()) {
        const nativeId = await getBackgroundDownloadIdForRecord(recovered.id).catch(() => null);
        if (nativeId) {
          recovered = { ...recovered, nativeDownloadId: nativeId };
          changed = true;
        }
      }
      const next = { ...recovered, updatedAt: recovered.updatedAt ?? recovered.createdAt ?? now() };
      // Movie Room restores interrupted queued/running work as paused when the process returns.
      if (next.status === "downloading" && !next.nativeDownloadId && !activeTasks.has(next.id)) {
        next.status = "paused";
        changed = true;
      }
      return next;
    }));
    if (changed) await saveAll(normalized);
    return reconcileNativeDownloads(normalized);
  } catch {
    return [];
  }
}

// Parallel Quick Download starts upsert concurrently; serialize the
// read-modify-write so one start cannot overwrite another's record.
let upsertChain: Promise<void> = Promise.resolve();
async function upsert(record: DownloadRecord): Promise<void> {
  const run = upsertChain.then(async () => {
    const records = await listDownloads();
    const index = records.findIndex((item) => item.id === record.id);
    if (index >= 0) records[index] = record;
    else records.unshift(record);
    await saveAll(records);
  });
  upsertChain = run.catch(() => undefined);
  return run;
}

async function getRecord(id: string): Promise<DownloadRecord | undefined> {
  return (await listDownloads()).find((item) => item.id === id);
}

async function deleteFile(uri?: string): Promise<void> {
  if (uri) await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
}

export async function removeDownload(id: string): Promise<void> {
  const task = activeTasks.get(id);
  if (task) {
    await task.cancelAsync().catch(() => undefined);
    activeTasks.delete(id);
  }
  const records = await listDownloads();
  const target = records.find((item) => item.id === id);
  const subtitleRecordIds = target?.nativeSubtitleRecordIds ?? [];
  const mappedSubtitleIds = await Promise.all(subtitleRecordIds.map((recordId) => getBackgroundDownloadIdForRecord(recordId).catch(() => null)));
  const nativeIds = [...new Set([target?.nativeDownloadId, ...(target?.nativeSubtitleDownloadIds ?? []), ...mappedSubtitleIds].filter((value): value is number => typeof value === "number"))];
  if (target) {
    await clearBackgroundDownloadRecordMapping(target.id).catch(() => undefined);
    for (const recordId of subtitleRecordIds) await clearBackgroundDownloadRecordMapping(recordId).catch(() => undefined);
  }
  for (const nativeId of nativeIds) await cancelBackgroundDownload(nativeId).catch(() => undefined);
  await deleteFile(target?.localUri);
  await deleteFile(target?.partUri);
  for (const uri of target?.subtitleUris ?? []) await deleteFile(uri);
  await saveAll(records.filter((item) => item.id !== id));
}

export async function pauseDownload(id: string): Promise<DownloadRecord | undefined> {
  const record = await getRecord(id);
  if (!record || record.status !== "downloading") return record;
  // Native downloads run on the pausable engine: pause stops the transfer and
  // keeps the partial file, so resume continues from the same byte.
  if (record.nativeDownloadId) {
    await pauseBackgroundDownload(record.nativeDownloadId).catch(() => undefined);
    const paused = { ...record, status: "paused" as const, updatedAt: now() };
    await upsert(paused);
    return paused;
  }
  const task = activeTasks.get(id);
  if (!task) {
    const paused = { ...record, status: "paused" as const, updatedAt: now() };
    await upsert(paused);
    return paused;
  }
  try {
    const saved = await task.pauseAsync();
    const paused = { ...record, ...saved, status: "paused" as const, updatedAt: now() };
    await upsert(paused);
    return paused;
  } finally {
    activeTasks.delete(id);
  }
}

export async function cancelDownload(id: string): Promise<void> {
  await removeDownload(id);
}

async function runRecord(record: DownloadRecord, onProgress?: (percent: number) => void): Promise<DownloadRecord> {
  if (!FileSystem.documentDirectory || !record.url) throw new Error("A local download path or playable stream is unavailable.");
  const request = parseStreamRequest(record.url);
  if (isAdaptiveUrl(request.url)) throw new Error("This provider returned an adaptive stream. Choose an MP4 quality for offline download.");

  await FileSystem.makeDirectoryAsync(DOWNLOAD_DIR, { intermediates: true });
  const baseName = `${safeName(record.title)}${episodeLabel(record.season, record.episode)}-${safeName(record.quality)}`;
  const finalUri = record.localUri ?? `${DOWNLOAD_DIR}${baseName.replace(/\s+/g, "_")}.mp4`;
  const partUri = record.partUri ?? `${finalUri}.part`;
  const next: DownloadRecord = { ...record, localUri: undefined, partUri, status: "downloading", error: undefined, updatedAt: now() };
  await upsert(next);

  const task = FileSystem.createDownloadResumable(
    request.url,
    partUri,
    { headers: { ...MEDIA_HEADERS, ...request.headers } },
    (progress) => {
      const expected = progress.totalBytesExpectedToWrite;
      const percent = expected > 0 ? Math.min(100, Math.round((progress.totalBytesWritten / expected) * 100)) : next.percent;
      const progressRecord = { ...next, percent, downloadedBytes: progress.totalBytesWritten, totalBytes: expected > 0 ? expected : next.totalBytes, updatedAt: now() };
      onProgress?.(percent);
      void upsert(progressRecord);
    },
    next.resumeData,
  );
  activeTasks.set(next.id, task);

  try {
    const result = await task.downloadAsync();
    if (!result) {
      const paused = { ...next, status: "paused" as const, resumeData: task.savable().resumeData, updatedAt: now() };
      await upsert(paused);
      return paused;
    }

    await deleteFile(finalUri);
    await FileSystem.moveAsync({ from: result.uri || partUri, to: finalUri });
    let subtitleUris = next.subtitleUris ?? [];
    if (next.includeExtras && record.subtitleUris?.length) subtitleUris = record.subtitleUris;
    const completed: DownloadRecord = { ...next, localUri: finalUri, partUri: undefined, resumeData: undefined, subtitleUris, status: "completed", percent: 100, downloadedBytes: next.totalBytes, updatedAt: now() };
    await upsert(completed);
    onProgress?.(100);
    await notifyDownloadComplete(completed);
    return completed;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Download failed";
    const current = (await getRecord(next.id)) ?? next;
    const failed: DownloadRecord = { ...current, status: "failed", error: message, updatedAt: now() };
    await upsert(failed);
    throw error;
  } finally {
    activeTasks.delete(next.id);
  }
}

async function runNativeRecord(record: DownloadRecord, subtitleUrls: string[] = record.subtitleUrls ?? []): Promise<DownloadRecord | null> {
  if (!isBackgroundDownloadSupported()) return null;
  const settings = await getSettings();
  await setBackgroundDownloadNotificationsEnabled(settings.notifications).catch(() => undefined);
  if (settings.notifications) await requestNotificationPermission().catch(() => false);
  const request = parseStreamRequest(record.url);
  const baseName = `${safeName(record.title)}${episodeLabel(record.season, record.episode)}-${safeName(record.quality)}`;
  const started = await startBackgroundDownload({
    url: request.url,
    filename: `${baseName.replace(/\s+/g, "_")}.${isHlsStream({ url: record.url }) ? "ts" : "mp4"}`,
    kind: isHlsStream({ url: record.url }) ? "hls" : undefined,
    title: record.title,
    description: record.season > 0 ? `Downloading S${record.season}E${record.episode} for offline viewing` : "Downloading for offline viewing",
    headers: isHlsStream({ url: record.url }) ? { Accept: "*/*", "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36" } : { ...MEDIA_HEADERS, ...request.headers },
    completionUrl: Linking.createURL("downloads"),
    recordId: record.id,
    notificationsEnabled: settings.notifications,
    // Lets the native engine heal an expired download link on its own: when
    // the CDN rejects the stored URL (403/410), it re-resolves a fresh one
    // from the Cinemax server for the same title/episode/quality and
    // continues from the byte it already has — the KeithFlix behaviour.
    refreshJson: getApiBaseUrl() ? JSON.stringify({ apiBase: getApiBaseUrl(), subjectId: record.subjectId, detailPath: record.detailPath, season: record.season, episode: record.episode, quality: record.quality }) : undefined,
  });
  if (!started) return null;
  const nativeSubtitleRecordIds: string[] = [];
  for (const [index, subtitleUrl] of subtitleUrls.slice(0, 8).entries()) {
    const extension = subtitleExtension(subtitleUrl);
    const subtitleRequest = parseStreamRequest(subtitleUrl);
    const subtitleRecordId = `${record.id}-subtitle-${index}`;
    // Keep the language in the filename (like the non-native path) so the
    // player can pick the English file instead of blindly taking index 0.
    const track = record.subtitleTracks?.[index];
    const languageToken = safeName(track?.code || track?.language || "");
    await startBackgroundDownload({ url: subtitleRequest.url, filename: `${baseName}.${index}${languageToken ? `-${languageToken}` : ""}${extension}`, title: `${record.title} subtitles`, description: "Downloading subtitles for offline viewing", headers: { ...MEDIA_HEADERS, ...subtitleRequest.headers }, recordId: subtitleRecordId, notificationsEnabled: false, kind: "subtitle" });
    nativeSubtitleRecordIds.push(subtitleRecordId);
  }
  const active: DownloadRecord = { ...record, nativeDownloadId: started.id ?? undefined, nativeSubtitleDownloadIds: undefined, nativeSubtitleRecordIds: nativeSubtitleRecordIds.length ? nativeSubtitleRecordIds : undefined, status: started.id ? "downloading" : "queued", error: undefined, updatedAt: now() };
  await upsert(active);
  return active;
}

export async function resumeDownload(id: string, onProgress?: (percent: number) => void): Promise<DownloadRecord> {
  const existingRun = activeRuns.get(id);
  if (existingRun) return existingRun;
  const record = await getRecord(id);
  if (!record) throw new Error("Download not found.");
  if (record.status === "completed") return record;
  let nativeStatus: string | undefined;
  if (record.nativeDownloadId) {
    const current = (await listDownloads()).find((item) => item.id === id) ?? record;
    nativeStatus = (await getBackgroundDownloadStatus(record.nativeDownloadId).catch(() => null))?.status;
    if (nativeStatus === "running" || nativeStatus === "pending") return current;
    if (nativeStatus === "paused" || nativeStatus === "failed") {
      // Resume in place: the engine continues from the partial file's bytes.
      await resumeBackgroundDownload(record.nativeDownloadId).catch(() => undefined);
      const resumed = { ...current, status: "downloading" as const, error: undefined, updatedAt: now() };
      await upsert(resumed);
      return resumed;
    }
  }
  const recordIds = [record.id, ...(record.nativeSubtitleRecordIds ?? [])];
  for (const recordId of recordIds) await clearBackgroundDownloadRecordMapping(recordId).catch(() => undefined);
  if (record.nativeDownloadId && nativeStatus !== "completed") await cancelBackgroundDownload(record.nativeDownloadId).catch(() => undefined);
  const restart: DownloadRecord = { ...record, status: "queued", percent: 0, downloadedBytes: undefined, totalBytes: undefined, nativeDownloadId: undefined, nativeSubtitleDownloadIds: undefined, nativeSubtitleRecordIds: undefined, localUri: undefined, partUri: undefined, error: undefined, updatedAt: now() };
  if (isBackgroundDownloadSupported()) await upsert(restart);
  const nativeResult = await runNativeRecord(restart);
  if (nativeResult) return nativeResult;
  const run = runRecord(record, onProgress).finally(() => activeRuns.delete(id));
  activeRuns.set(id, run);
  return run;
}

export async function retryDownload(id: string, onProgress?: (percent: number) => void): Promise<DownloadRecord> {
  const record = await getRecord(id);
  if (!record) throw new Error("Download not found.");
  // Re-resolve the stream phone-direct before retrying: the stored URL may
  // carry a CDN signature bound to a server IP, which the CDN rejects on
  // the phone with HTTP 426 — resuming it would fail identically forever.
  try {
    const playback = await fetchDownloadPlayback({
      subjectId: record.subjectId,
      detailPath: record.detailPath,
      season: record.season,
      episode: record.episode,
    });
    const streams = playback.streams.filter((stream) => isDownloadableStream(stream));
    const stream =
      streams.find((item) => item.label === record.quality) ?? streams[0];
    if (stream && stream.url !== record.url) {
      if (record.nativeDownloadId) {
        await cancelBackgroundDownload(record.nativeDownloadId).catch(() => undefined);
      }
      for (const recordId of [record.id, ...(record.nativeSubtitleRecordIds ?? [])]) {
        await clearBackgroundDownloadRecordMapping(recordId).catch(() => undefined);
      }
      const refreshed: DownloadRecord = {
        ...record,
        url: stream.url,
        quality: stream.label || record.quality,
        status: "queued",
        percent: 0,
        downloadedBytes: undefined,
        totalBytes: undefined,
        nativeDownloadId: undefined,
        nativeSubtitleDownloadIds: undefined,
        nativeSubtitleRecordIds: undefined,
        localUri: undefined,
        partUri: undefined,
        error: undefined,
        updatedAt: now(),
      };
      await upsert(refreshed);
      const nativeResult = await runNativeRecord(refreshed);
      if (nativeResult) return nativeResult;
      return resumeDownload(refreshed.id, onProgress);
    }
  } catch {
    // Fresh resolution failed; fall through to a plain resume attempt.
  }
  return resumeDownload(id, onProgress);
}

export async function startEpisodeDownload(input: { subjectId: string; detailPath: string; title: string; seriesTitle?: string; episodeTitle?: string; cover: string; quality: string; season: number; episode: number; url: string; subtitles: MovieSubtitle[]; includeExtras: boolean; onProgress?: (percent: number) => void }): Promise<DownloadRecord> {
  if (!FileSystem.documentDirectory || !input.url) throw new Error("A local download path or playable stream is unavailable.");
  const prefs = await getPrefs().catch(() => null);
  if (prefs?.wifiOnlyDownloads && !(await isWifi())) throw new Error("Wi-Fi only downloads is on. Connect to Wi-Fi or turn it off in Settings.");
  if (!isDownloadableStream({ url: input.url })) throw new Error("Choose a quality for offline download.");

  // English first (the player's streaming default), capped at 8 tracks;
  // track metadata stays aligned with subtitleUrls for offline selection.
  const orderedSubtitles = input.includeExtras
    ? orderSubtitlesEnglishFirst(input.subtitles.filter((subtitle) => subtitle.url)).slice(0, 8)
    : [];
  const subtitleUrls = orderedSubtitles.map((subtitle) => subtitle.url);
  const subtitleTracks: SubtitleTrackMeta[] = orderedSubtitles.map((subtitle) => ({ code: subtitle.code ?? "", language: subtitle.language ?? "" }));

  const id = `${input.subjectId}-${input.season}-${input.episode}-${input.quality}`.replace(/[^A-Za-z0-9_-]/g, "_");
  const existing = (await listDownloads()).find((item) => item.id === id);
  if (existing?.status === "completed" || existing?.status === "downloading" || existing?.status === "queued") return existing;
  if (existing) {
    const refreshed = { ...existing, title: input.title, seriesTitle: input.seriesTitle, episodeTitle: input.episodeTitle, url: input.url, subtitleUrls, subtitleTracks, includeExtras: input.includeExtras, updatedAt: now() };
    await upsert(refreshed);
    return resumeDownload(refreshed.id, input.onProgress);
  }

  const record: DownloadRecord = {
    id,
    subjectId: input.subjectId,
    detailPath: input.detailPath,
    title: input.title,
    seriesTitle: input.seriesTitle,
    episodeTitle: input.episodeTitle,
    cover: input.cover,
    quality: input.quality,
    season: input.season,
    episode: input.episode,
    url: input.url,
    subtitleUrls,
    subtitleTracks,
    includeExtras: input.includeExtras,
    status: "queued",
    percent: 0,
    createdAt: now(),
    updatedAt: now(),
  };
  await upsert(record);

  try {
    const nativeResult = await runNativeRecord(record);
    if (nativeResult) return nativeResult;
    const result = await resumeDownload(record.id, input.onProgress);
    if (result.status !== "completed") return result;

    if (input.includeExtras && orderedSubtitles.length) {
      const subtitleUris: string[] = [];
      const baseName = `${safeName(input.title)}${episodeLabel(input.season, input.episode)}-${safeName(input.quality)}`;
      for (const [index, subtitle] of orderedSubtitles.entries()) {
        const ext = subtitleExtension(subtitle.url);
        const name = `${baseName}.${index}-${safeName(subtitle.code || subtitle.language) || `sub${index}`}${ext}`;
        const subtitleRequest = parseStreamRequest(subtitle.url);
        const subtitleResult = await FileSystem.downloadAsync(subtitleRequest.url, `${DOWNLOAD_DIR}${name}`, { headers: { ...MEDIA_HEADERS, ...subtitleRequest.headers } });
        subtitleUris.push(subtitleResult.uri);
      }
      const withSubtitles = { ...result, subtitleUris, updatedAt: now() };
      await upsert(withSubtitles);
      return withSubtitles;
    }
    return result;
  } catch (error) {
    const current = await getRecord(id);
    if (current?.status === "queued") {
      const message = error instanceof Error ? error.message : "Download could not be queued";
      await upsert({ ...current, status: "failed", error: message, updatedAt: now() });
    }
    throw error;
  }
}

/**
 * Copies a completed download into the phone's own media storage, in a
 * "Cinemax" album (Movies/Cinemax in a file manager). The in-app copy stays
 * where it is, so offline playback inside Cinemax is unaffected. The video is
 * moved within MediaStore (not duplicated) when it joins the album.
 */
export async function saveDownloadToDevice(id: string): Promise<"saved" | "already" | "denied" | "unavailable"> {
  const record = await getRecord(id);
  if (!record?.localUri || record.status !== "completed") return "unavailable";
  if (record.savedToDevice) return "already";
  if (Platform.OS === "web") return "unavailable";
  try {
    const permission = await MediaLibrary.requestPermissionsAsync(true);
    if (!permission.granted) return "denied";
    const asset = await MediaLibrary.createAssetAsync(record.localUri);
    const existingAlbum = await MediaLibrary.getAlbumAsync("Cinemax");
    if (existingAlbum) {
      await MediaLibrary.addAssetsToAlbumAsync([asset], existingAlbum, false);
    } else {
      await MediaLibrary.createAlbumAsync("Cinemax", asset, false);
    }
    await upsert({ ...record, savedToDevice: true, updatedAt: now() });
    return "saved";
  } catch {
    return "unavailable";
  }
}

export function isNativeDownloadSupported(): boolean {
  return Platform.OS !== "web" && Boolean(FileSystem.documentDirectory);
}

/** Download subtitle files for an already-downloaded title and attach them. */
export async function attachSubtitlesToDownload(id: string, subtitles: MovieSubtitle[]): Promise<DownloadRecord> {
  const record = await getRecord(id);
  if (!record) throw new Error("Download not found.");
  const ordered = orderSubtitlesEnglishFirst(subtitles.filter((subtitle) => subtitle.url)).slice(0, 8);
  if (!ordered.length) throw new Error("No subtitles are available for this title yet.");
  await FileSystem.makeDirectoryAsync(DOWNLOAD_DIR, { intermediates: true }).catch(() => undefined);
  const baseName = `${safeName(record.title)}${episodeLabel(record.season, record.episode)}-${safeName(record.quality)}`;
  const subtitleUris: string[] = [];
  for (const [index, subtitle] of ordered.entries()) {
    const ext = subtitleExtension(subtitle.url);
    const name = `${baseName}.${index}-${safeName(subtitle.code || subtitle.language) || `sub${index}`}${ext}`;
    const req = parseStreamRequest(subtitle.url);
    const result = await FileSystem.downloadAsync(req.url, `${DOWNLOAD_DIR}${name}`, { headers: { ...MEDIA_HEADERS, ...req.headers } });
    subtitleUris.push(result.uri);
  }
  const updated: DownloadRecord = { ...record, subtitleUris, subtitleUrls: ordered.map((x) => x.url), subtitleTracks: ordered.map((x) => ({ code: x.code ?? "", language: x.language ?? "" })), includeExtras: true, updatedAt: now() };
  await upsert(updated);
  return updated;
}
