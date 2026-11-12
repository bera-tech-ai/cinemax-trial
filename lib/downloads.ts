import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";

import type { MovieSubtitle } from "@shared/moviebox";

const STORAGE_KEY = "cinemax.downloads.v1";
const DOWNLOAD_DIR = `${FileSystem.documentDirectory ?? ""}Cinemax Downloads/`;

export type DownloadRecord = {
  id: string;
  subjectId: string;
  detailPath: string;
  title: string;
  cover: string;
  quality: string;
  season: number;
  episode: number;
  url: string;
  localUri?: string;
  subtitleUris?: string[];
  includeExtras: boolean;
  status: "queued" | "downloading" | "completed" | "failed";
  percent: number;
  error?: string;
  createdAt: number;
};

function safeName(value: string): string {
  return value.replace(/[^A-Za-z0-9 _-]/g, "").trim().slice(0, 80) || "Cinemax Episode";
}
function episodeLabel(season: number, episode: number): string { return season > 0 ? ` S${String(season).padStart(2, "0")}E${String(episode).padStart(2, "0")}` : ""; }
async function saveAll(records: DownloadRecord[]): Promise<void> { await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(records)); }

export async function listDownloads(): Promise<DownloadRecord[]> {
  try { const raw = await AsyncStorage.getItem(STORAGE_KEY); return raw ? JSON.parse(raw) as DownloadRecord[] : []; } catch { return []; }
}
async function upsert(record: DownloadRecord): Promise<void> { const records = await listDownloads(); const index = records.findIndex((item) => item.id === record.id); if (index >= 0) records[index] = record; else records.unshift(record); await saveAll(records); }

export async function removeDownload(id: string): Promise<void> {
  const records = await listDownloads();
  const target = records.find((item) => item.id === id);
  if (target?.localUri) await FileSystem.deleteAsync(target.localUri, { idempotent: true }).catch(() => undefined);
  for (const uri of target?.subtitleUris ?? []) await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
  await saveAll(records.filter((item) => item.id !== id));
}

export async function startEpisodeDownload(input: { subjectId: string; detailPath: string; title: string; cover: string; quality: string; season: number; episode: number; url: string; subtitles: MovieSubtitle[]; includeExtras: boolean; onProgress?: (percent: number) => void }): Promise<DownloadRecord> {
  if (!FileSystem.documentDirectory || !input.url) throw new Error("A local download path or playable stream is unavailable.");
  const id = `${input.subjectId}-${input.season}-${input.episode}-${input.quality}`.replace(/[^A-Za-z0-9_-]/g, "_");
  const existing = (await listDownloads()).find((item) => item.id === id);
  if (existing?.status === "completed" || existing?.status === "downloading") return existing;
  const baseName = `${safeName(input.title)}${episodeLabel(input.season, input.episode)}-${safeName(input.quality)}`;
  const record: DownloadRecord = { id, subjectId: input.subjectId, detailPath: input.detailPath, title: input.title, cover: input.cover, quality: input.quality, season: input.season, episode: input.episode, url: input.url, includeExtras: input.includeExtras, status: "queued", percent: 0, createdAt: Date.now() };
  await upsert(record);
  try {
    await FileSystem.makeDirectoryAsync(DOWNLOAD_DIR, { intermediates: true });
    const targetUri = `${DOWNLOAD_DIR}${baseName.replace(/\s+/g, "_")}.mp4`;
    record.status = "downloading";
    await upsert(record);
    const task = FileSystem.createDownloadResumable(input.url, targetUri, { headers: { Referer: "https://123movienow.cc/", Origin: "https://123movienow.cc", "User-Agent": "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36" } }, (progress) => { const percent = progress.totalBytesExpectedToWrite > 0 ? Math.round((progress.totalBytesWritten / progress.totalBytesExpectedToWrite) * 100) : 0; input.onProgress?.(percent); void upsert({ ...record, percent }); });
    const result = await task.downloadAsync();
    record.localUri = result?.uri ?? targetUri;
    record.percent = 100;
    if (input.includeExtras && input.subtitles.length) {
      const subtitleUris: string[] = [];
      for (const subtitle of input.subtitles.slice(0, 8)) {
        if (!subtitle.url) continue;
        const subtitleName = `${baseName}.${safeName(subtitle.code || subtitle.language) || "sub"}.vtt`;
        const subtitleResult = await FileSystem.downloadAsync(subtitle.url, `${DOWNLOAD_DIR}${subtitleName}`);
        subtitleUris.push(subtitleResult.uri);
      }
      record.subtitleUris = subtitleUris;
    }
    record.status = "completed";
    await upsert(record);
    input.onProgress?.(100);
    return record;
  } catch (error) {
    record.status = "failed";
    record.error = error instanceof Error ? error.message : "Download failed";
    await upsert(record);
    throw error;
  }
}
