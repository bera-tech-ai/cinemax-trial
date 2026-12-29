import { useLocalSearchParams, useRouter } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Animated, PanResponder, Platform, Pressable, StatusBar, View } from "react-native";
import { ScaledText as Text } from "@/components/scaled-text";
import * as Brightness from "expo-brightness";
import * as FileSystem from "expo-file-system/legacy";
import * as ScreenOrientation from "expo-screen-orientation";

import { CINEMAX, Icon, ScreenShell } from "@/components/cinemax";
import { getApiBaseUrl } from "@/constants/oauth";
import { listHistory, resumePosition, saveProgress } from "@/lib/library";
import type { HistoryItem } from "@/lib/library";
import { listDownloads } from "@/lib/downloads";
import type { DownloadRecord } from "@/lib/downloads";
import { findSubtitleDownloadRecord, orderedOfflineSubtitleUris, parseSubtitles, type Cue } from "@/lib/subtitles";
import { useMovieDetail, useMoviePlayback } from "@/lib/moviebox-client";
import { trpc } from "@/lib/trpc";
import { refetchSportChannels, useSportChannels } from "@/lib/sport-channels";
import { liveStreamHeaders, nextUntriedServer, parseStreamHeaders, resolveStreamHeaders } from "@shared/sports-stream";
import { CinemaxLivePlayerView, isLivePlayerSupported } from "@/modules/cinemax-live-player";

type LiveServer = { name: string; url: string; tag?: string; scheme?: string; api?: string; tokenApi?: string; drm?: boolean };
import { dataSaverActive, getPrefs, savePrefs, type AppPrefs } from "@/lib/prefs";
import { expoContentFit, isVideoFit, nextVideoFit, videoFitLabel, type VideoFit } from "@/lib/video-fit";
import { shareTitle, shareTitleWhatsApp } from "@/lib/share";
import type { MovieStream, MovieSubtitle } from "@shared/moviebox";

// Movies/drama keep the movie-site Referer; live sports and Live TV use
// the stream-feed host as Referer/Origin with a desktop UA (the exact
// defaults the working provider app sends), channel suffix headers on top.
const PLAYER_REFERER = "https://123movienow.cc/";

type PanelKind = "quality" | "subtitles" | "speed" | "servers" | null;

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];

function contentTypeFor(url: string): "auto" | "hls" | "dash" {
  const clean = url.split("?", 1)[0].toLowerCase();
  if (clean.endsWith(".m3u8") || url.includes("/api/movies/hls") || url.includes("%2Fapi%2Fmovies%2Fhls")) return "hls";
  if (clean.endsWith(".mpd")) return "dash";
  return "auto";
}

function isProxyableHost(url: string): boolean {
  try { return /(^|\.)hakunaymatata\.com$/i.test(new URL(url).hostname); } catch { return false; }
}

function formatTime(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return "0:00";
  const whole = Math.floor(totalSeconds);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const seconds = whole % 60;
  const mm = hours > 0 ? String(minutes).padStart(2, "0") : String(minutes);
  const ss = String(seconds).padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  const units = ["B", "KB", "MB", "GB"];
  const unit = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** unit).toFixed(unit >= 2 ? 1 : 0)} ${units[unit]}`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export default function PlayerScreen() {
  const router = useRouter();
  const { subjectId, detailPath, title, season, episode, url, streamOptions, live, eventLink, servers, fs, cover } = useLocalSearchParams<{ subjectId?: string; detailPath?: string; title?: string; season?: string; episode?: string; url?: string; streamOptions?: string; live?: string; eventLink?: string; servers?: string; fs?: string; cover?: string }>();
  const id = String(subjectId ?? "");
  const seasonNumber = Number(season ?? 0);
  const episodeNumber = Number(episode ?? 0);
  const directRaw = String(url ?? "");
  const routeOptions = String(streamOptions ?? "");
  const isLive = String(live ?? "0") === "1";
  // Live server switching: the full channel list for this stream arrives
  // either as a JSON param (match centre) or is fetched from the event's
  // channel file (events feed). Switching swaps the URL in place.
  const passedServers = useMemo(() => {
    try {
      const parsedServers = JSON.parse(String(servers ?? "[]")) as LiveServer[];
      return Array.isArray(parsedServers) ? parsedServers.filter((item) => item && item.url) : [];
    } catch { return []; }
  }, [servers]);
  // Phone-direct channel list (server fallback). Probe-failed channels stay
  // in the list: the phone may play what a datacenter probe could not.
  const eventChannelsQuery = useSportChannels(String(eventLink ?? ""), isLive && !passedServers.length);
  const [extraServers, setExtraServers] = useState<LiveServer[]>([]);
  const serverList = useMemo(() => {
    const base: LiveServer[] = passedServers.length ? passedServers : (eventChannelsQuery.data ?? []).map((channel) => ({ name: channel.name, url: channel.url, tag: channel.tag, scheme: channel.scheme, api: channel.api, tokenApi: channel.tokenApi, drm: channel.drm }));
    const seen = new Set(base.map((server) => server.url));
    return [...base, ...extraServers.filter((server) => !seen.has(server.url))];
  }, [passedServers, eventChannelsQuery.data, extraServers]);
  const utils = trpc.useUtils();
  // Auto-failover bookkeeping: every URL tried this session, switch count,
  // and whether the channel file has already been refetched once.
  const triedUrlsRef = useRef<Set<string>>(new Set());
  const failoverAttemptsRef = useRef(0);
  const failoverRefetchedRef = useRef(false);
  const failoverBusyRef = useRef(false);
  const serverListRef = useRef(serverList);
  useEffect(() => { serverListRef.current = serverList; }, [serverList]);
  const [failoverMessage, setFailoverMessage] = useState("");
  const [failoverExhausted, setFailoverExhausted] = useState(false);
  const [liveErrorDetail, setLiveErrorDetail] = useState("");
  const [liveRetryNonce, setLiveRetryNonce] = useState(0);
  // Live sports plays through the native Media3 player on Android (HLS +
  // DRM DASH); expo-video keeps movies/drama and non-Android live.
  const useNativeLive = isLive && isLivePlayerSupported();
  const [nativePlaying, setNativePlaying] = useState(true);
  const [nativeVolume, setNativeVolume] = useState(1);
  const [videoFit, setVideoFit] = useState<VideoFit>("fit");
  const [serverUrl, setServerUrl] = useState("");
  const playback = useMoviePlayback({ subjectId: id, detailPath: String(detailPath ?? ""), season: seasonNumber, episode: episodeNumber }, { enabled: Boolean(id) && !directRaw, retry: 2, staleTime: 0, refetchOnMount: "always" });
  const streams: MovieStream[] = useMemo(() => playback.data?.streams ?? [], [playback.data?.streams]);
  const [prefs, setPrefs] = useState<AppPrefs | null>(null);
  const [saver, setSaver] = useState(false);
  useEffect(() => { void getPrefs().then((loaded) => { setPrefs(loaded); if (isVideoFit(loaded.videoFit)) setVideoFit(loaded.videoFit); }).catch(() => undefined); void dataSaverActive().then(setSaver).catch(() => undefined); }, []);
  const targetResolution = saver ? 360 : prefs && prefs.defaultQuality !== "auto" ? Number(prefs.defaultQuality) : 720;
  const preferredStream = useMemo(() => streams.reduce((best: { index: number; distance: number } | null, stream: MovieStream, index: number) => { const distance = stream.resolution > 0 ? Math.abs(stream.resolution - targetResolution) : 10000; return !best || distance < best.distance ? { index, distance } : best; }, null as { index: number; distance: number } | null), [streams, targetResolution]);
  const subtitleList: MovieSubtitle[] = useMemo(() => playback.data?.subtitles ?? [], [playback.data?.subtitles]);
  const [selectedStream, setSelectedStream] = useState<number | null>(null);
  const [subtitleKey, setSubtitleKey] = useState("");
  const [cues, setCues] = useState<Cue[]>([]);
  const [subtitleError, setSubtitleError] = useState("");
  const [caption, setCaption] = useState("");
  const [resume, setResume] = useState(0);
  const [offlineSubUri, setOfflineSubUri] = useState("");
  const resumeSeekedRef = useRef("");
  const [playerReady, setPlayerReady] = useState(false);
  const [playerError, setPlayerError] = useState(false);
  const lastPosition = useRef(0);
  const lastProgressSave = useRef(0);
  const activeStreamIndex = selectedStream ?? preferredStream?.index ?? 0;
  const selectedUrl = (isLive && serverUrl) || directRaw || streams[activeStreamIndex]?.url || "";
  const currentLiveServer = serverList.find((server) => server.url === selectedUrl);
  const selectedUrlRef = useRef(selectedUrl);
  useEffect(() => { selectedUrlRef.current = selectedUrl; }, [selectedUrl]);

  // Live auto-failover: on a playback error, refetch the event's channel
  // file once (phone-direct, server fallback), then walk to the next
  // untried server until one plays or the list/budget runs out. Tried URLs
  // are never retried automatically, so this cannot loop. Each server URL
  // carries its own "|Header=Value" suffixes, honoured by the header parser.
  const handleLiveError = useCallback(async (detail?: string) => {
    if (detail) setLiveErrorDetail(detail);
    if (failoverBusyRef.current) return;
    failoverBusyRef.current = true;
    try {
      if (selectedUrlRef.current) triedUrlsRef.current.add(selectedUrlRef.current);
      let next = nextUntriedServer(serverListRef.current, triedUrlsRef.current, failoverAttemptsRef.current);
      if (!next && eventLink && !failoverRefetchedRef.current) {
        failoverRefetchedRef.current = true;
        setFailoverMessage("Trying another server…");
        const fresh = await refetchSportChannels(String(eventLink), (link) => utils.client.sports.channels.query({ link })).catch(() => []);
        const freshServers: LiveServer[] = fresh.map((channel) => ({ name: channel.name, url: channel.url, tag: channel.tag, scheme: channel.scheme, api: channel.api, tokenApi: channel.tokenApi, drm: channel.drm }));
        if (freshServers.length) {
          setExtraServers(freshServers);
          const merged = [...serverListRef.current];
          for (const server of freshServers) if (!merged.some((entry) => entry.url === server.url)) merged.push(server);
          serverListRef.current = merged;
          next = nextUntriedServer(merged, triedUrlsRef.current, failoverAttemptsRef.current);
        }
      }
      if (next) {
        failoverAttemptsRef.current += 1;
        triedUrlsRef.current.add(next.url);
        setFailoverMessage(`Trying another server… ${next.name}`);
        setFailoverExhausted(false);
        setPlayerError(false);
        setPlayerReady(false);
        setServerUrl(next.url);
      } else {
        setFailoverMessage("");
        setFailoverExhausted(true);
        setPlayerError(true);
      }
    } finally {
      failoverBusyRef.current = false;
    }
  }, [eventLink, utils]);
  // Channel URLs carry "&-joined" header suffixes after one "|"
  // (url|User-Agent=…&Referer=…&Origin=…): parse them all, pass every
  // header through. The route's streamOptions only apply while they
  // describe the selected URL — after a server switch the new channel's
  // own suffixes are the ones that count.
  // Playback watchdog: a live channel that neither becomes ready nor
  // errors within 14s is treated as failed and failover moves on, instead
  // of spinning forever on a silent black screen.
  const playerReadyRef = useRef(false);
  useEffect(() => { playerReadyRef.current = playerReady; }, [playerReady]);
  useEffect(() => {
    if (!isLive || !selectedUrl) return;
    const watchedUrl = selectedUrl;
    const timer = setTimeout(() => {
      if (!playerReadyRef.current && selectedUrlRef.current === watchedUrl) {
        void handleLiveError("Timed out waiting for the stream to start.");
      }
    }, 14_000);
    return () => clearTimeout(timer);
  }, [isLive, selectedUrl, liveRetryNonce, handleLiveError]);

  const resolved = useMemo(() => {
    const selected = selectedUrl || routeOptions;
    const route = parseStreamHeaders(routeOptions);
    const base = parseStreamHeaders(selected);
    const merged = route.url && route.url === base.url
      ? `${base.url}|${Object.entries({ ...base.headers, ...route.headers }).map(([key, value]) => `${key}=${value}`).join("&")}`
      : selected;
    if (!isLive && /cinemax\.beratech\.loc\.cc|seg\.beratech\.loc\.cc/.test(merged)) return { url: base.url, headers: {}, requestHeaders: { "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36" } };
    return isLive ? liveStreamHeaders(merged) : resolveStreamHeaders(merged, { referer: PLAYER_REFERER });
  }, [selectedUrl, routeOptions, isLive]);
  const streamUrl = resolved.url;
  const mediaSourceUrl = streamUrl && Platform.OS === "web" && isProxyableHost(streamUrl) ? `${getApiBaseUrl()}/api/media-proxy?url=${encodeURIComponent(streamUrl)}` : streamUrl;
  const localMedia = /^(file|content):/i.test(mediaSourceUrl);
  const headers = localMedia || Platform.OS === "web" ? undefined : resolved.requestHeaders;
  const playerSource = mediaSourceUrl && !useNativeLive ? { uri: mediaSourceUrl, headers, contentType: contentTypeFor(streamUrl), useCaching: false, metadata: { title: String(title ?? "Cinemax"), artist: "Cinemax" } } : null;
  const player = useVideoPlayer(playerSource, (instance) => { instance.timeUpdateEventInterval = 0.25; if (mediaSourceUrl) instance.play(); });
  const selectedSubtitle = subtitleList.find((item) => (item.code || item.language) === subtitleKey);
  // Subtitle files are fetched through the Cinemax server whenever one is
  // configured: the direct phone-to-provider route proved unreliable, and the
  // server's media proxy already allows the subtitle CDN host.
  const subtitleSourceUrl = selectedSubtitle?.url && getApiBaseUrl() && isProxyableHost(selectedSubtitle.url) ? `${getApiBaseUrl()}/api/media-proxy?url=${encodeURIComponent(selectedSubtitle.url)}` : selectedSubtitle?.url;

  // Default to English subtitles when a title has them, until the viewer
  // makes their own choice in the Subtitles panel.
  const subtitleTouched = useRef(false);
  useEffect(() => {
    if (subtitleTouched.current || subtitleKey || !prefs) return;
    if (prefs.subtitleLanguage === "off") return;
    const wanted = prefs.subtitleLanguage.toLowerCase();
    const match = subtitleList.find((item) => (item.code ?? "").trim().toLowerCase().startsWith(wanted))
      ?? subtitleList.find((item) => /^(en|eng)$/i.test((item.code ?? "").trim()) || /english/i.test(item.language ?? ""));
    if (match) setSubtitleKey(match.code || match.language);
  }, [subtitleList, subtitleKey, prefs]);

  useEffect(() => {
    let active = true;
    if (!id || isLive) return;
    void listHistory().then((items: HistoryItem[]) => {
      const found = items.find((item: HistoryItem) => item.id === id && item.season === seasonNumber && item.episode === episodeNumber);
      const point = resumePosition(found);
      if (active) { setResume(point); lastPosition.current = point; }
    });
    return () => { active = false; };
  }, [id, seasonNumber, episodeNumber, isLive]);

  // Resume seek: history loads async and readyToPlay may fire first, so seek
  // whenever both the saved point and a ready player exist (once per title).
  useEffect(() => {
    const key = `${id}|${seasonNumber}|${episodeNumber}|${mediaSourceUrl}`;
    if (!resume || isLive || !playerReady || resumeSeekedRef.current === key) return;
    if (player.currentTime < resume - 5) player.currentTime = resume;
    resumeSeekedRef.current = key;
    lastPosition.current = resume;
  }, [resume, playerReady, id, seasonNumber, episodeNumber, mediaSourceUrl, isLive, player]);

  // ---------------------------------------------------------------------------
  // Next episode + autoplay. The next episode comes from the title's detail
  // (same season, else the first episode of the next season), falling back to
  // whatever episodes are already downloaded. A downloaded copy of the next
  // episode always wins over streaming it.
  // ---------------------------------------------------------------------------
  type NextEpisodeTarget = { season: number; episode: number; localUri?: string };
  const isSeriesEpisode = Boolean(id) && seasonNumber > 0 && !isLive;
  const detail = useMovieDetail({ subjectId: id }, { enabled: isSeriesEpisode });
  const [downloadRecords, setDownloadRecords] = useState<DownloadRecord[]>([]);
  useEffect(() => {
    if (!id) return;
    let active = true;
    void listDownloads().then((records) => { if (active) setDownloadRecords(records); }).catch(() => undefined);
    return () => { active = false; };
  }, [id, seasonNumber, episodeNumber]);
  const nextEpisode: NextEpisodeTarget | null = useMemo(() => {
    if (!isSeriesEpisode) return null;
    let target: { season: number; episode: number } | null = null;
    const data = detail.data;
    if (data) {
      const currentList = (data.episodes[String(seasonNumber)] ?? []).map((entry) => entry.number).sort((a, b) => a - b);
      const inSeason = currentList.find((number) => number > episodeNumber);
      if (inSeason) {
        target = { season: seasonNumber, episode: inSeason };
      } else {
        const nextSeason = [...data.seasons].sort((a, b) => a.season - b.season).find((entry) => entry.season > seasonNumber && entry.maxEpisode > 0);
        if (nextSeason) {
          const list = (data.episodes[String(nextSeason.season)] ?? []).map((entry) => entry.number).sort((a, b) => a - b);
          target = { season: nextSeason.season, episode: list[0] ?? 1 };
        }
      }
    }
    if (!target) {
      const mine = downloadRecords.filter((record) => record.subjectId === id && record.status === "completed" && record.localUri);
      const found = mine.filter((record) => record.season === seasonNumber && record.episode > episodeNumber).sort((a, b) => a.episode - b.episode)[0]
        ?? mine.filter((record) => record.season > seasonNumber).sort((a, b) => (a.season - b.season) || (a.episode - b.episode))[0];
      if (found) target = { season: found.season, episode: found.episode };
    }
    if (!target) return null;
    const local = downloadRecords.find((record) => record.subjectId === id && record.season === target.season && record.episode === target.episode && record.status === "completed" && record.localUri);
    return { ...target, localUri: local?.localUri };
  }, [isSeriesEpisode, detail.data, downloadRecords, id, seasonNumber, episodeNumber]);

  const prevEpisode: NextEpisodeTarget | null = useMemo(() => {
    if (!isSeriesEpisode) return null;
    let target: { season: number; episode: number } | null = null;
    const data = detail.data;
    if (data) {
      const currentList = (data.episodes[String(seasonNumber)] ?? []).map((entry) => entry.number).sort((a, b) => a - b);
      const inSeason = [...currentList].reverse().find((number) => number < episodeNumber);
      if (inSeason) {
        target = { season: seasonNumber, episode: inSeason };
      } else if (episodeNumber > 1) {
        target = { season: seasonNumber, episode: episodeNumber - 1 };
      } else {
        const prevSeason = [...data.seasons].sort((a, b) => b.season - a.season).find((entry) => entry.season < seasonNumber && entry.maxEpisode > 0);
        if (prevSeason) {
          const list = (data.episodes[String(prevSeason.season)] ?? []).map((entry) => entry.number).sort((a, b) => a - b);
          target = { season: prevSeason.season, episode: list[list.length - 1] ?? prevSeason.maxEpisode };
        }
      }
    } else if (episodeNumber > 1) {
      target = { season: seasonNumber, episode: episodeNumber - 1 };
    }
    if (!target) return null;
    const local = downloadRecords.find((record) => record.subjectId === id && record.season === target.season && record.episode === target.episode && record.status === "completed" && record.localUri);
    return { ...target, localUri: local?.localUri };
  }, [isSeriesEpisode, detail.data, downloadRecords, id, seasonNumber, episodeNumber]);

  // The header shows the series title for episodes. Some entry points pass
  // an episode label ("Episode 6") as the title param, and Next-episode
  // jumps reused that param verbatim — so the header kept the old episode's
  // name while the S/E tag (built from the params) stayed correct.
  const displayTitle = seasonNumber > 0 && detail.data?.title ? detail.data.title : String(title ?? "CINEMAX");

  useEffect(() => {
    let active = true;
    // A downloaded copy reads its subtitles from disk (below). Running the
    // online fetch too let a failed offline request clear the disk cues.
    if (!subtitleSourceUrl || localMedia) return;
    const directUrl = selectedSubtitle?.url;
    const load = async (target: string) => { const response = await fetch(target); if (!response.ok) throw new Error("Subtitle request failed"); return response.text(); };
    void load(subtitleSourceUrl)
      .catch(() => (directUrl && directUrl !== subtitleSourceUrl ? load(directUrl) : Promise.reject(new Error("Subtitle request failed"))))
      .then((raw) => { if (active) { setCues(parseSubtitles(raw)); setSubtitleError(""); } })
      .catch(() => { if (active) { setCues([]); setSubtitleError("Subtitles unavailable — they could not be loaded."); } });
    return () => { active = false; };
  }, [subtitleSourceUrl, selectedSubtitle?.url, localMedia]);

  // Offline subtitles: a downloaded copy carries its subtitle files; when
  // playing locally (or the online list is empty) read cues from disk.
  // fetch() of a file:// URI is unreliable in React Native, so read the
  // file with expo-file-system and only fall back to fetch. Candidates are
  // tried English-first until one parses; failure is shown, not silent.
  useEffect(() => {
    if (!localMedia && subtitleList.length) return;
    if (subtitleTouched.current && !subtitleKey) return;
    const record = findSubtitleDownloadRecord(downloadRecords, {
      subjectId: id,
      season: seasonNumber,
      episode: episodeNumber,
      localUri: localMedia ? mediaSourceUrl : undefined,
      title: displayTitle,
    });
    const ordered = orderedOfflineSubtitleUris(record?.subtitleUris, record?.subtitleTracks);
    const candidates = offlineSubUri ? [offlineSubUri, ...ordered.filter((uri) => uri !== offlineSubUri)] : ordered;
    if (!candidates.length) {
      if (localMedia) setSubtitleError("No subtitles saved yet — open Downloads and tap Download subtitles for this title.");
      return;
    }
    let active = true;
    const readLocal = async (uri: string): Promise<string> => {
      if (/^file:/i.test(uri)) {
        try { return await FileSystem.readAsStringAsync(uri); } catch { /* fall through to fetch */ }
      }
      const response = await fetch(uri);
      if (!response.ok) throw new Error("Subtitle file could not be read");
      return response.text();
    };
    void (async () => {
      for (const uri of candidates) {
        try {
          const parsed = parseSubtitles(await readLocal(uri));
          if (parsed.length) {
            if (active) { setCues(parsed); setSubtitleError(""); }
            return;
          }
        } catch { /* try the next saved track */ }
      }
      if (active) { setCues([]); setSubtitleError("Downloaded subtitles could not be read. Re-download subtitles from Downloads."); }
    })();
    return () => { active = false; };
  }, [downloadRecords, id, seasonNumber, episodeNumber, localMedia, mediaSourceUrl, displayTitle, subtitleList.length, subtitleKey, offlineSubUri]);

  useEffect(() => {
    if (!subtitleKey) { Reflect.set(player as object, "subtitleTrack", null); return; }
    const matching = player.availableSubtitleTracks.find((track) => track.language === subtitleKey || track.label === subtitleKey);
    Reflect.set(player as object, "subtitleTrack", matching ?? null);
  }, [player, subtitleKey]);

  useEffect(() => {
    if (!mediaSourceUrl) return;
    const statusSubscription = player.addListener("statusChange", ({ status }) => {
      if (status === "readyToPlay") {
        setPlayerReady(true);
        setPlayerError(false);
        setFailoverMessage("");
        setFailoverExhausted(false);
        if (lastPosition.current > 0 && player.currentTime < 1) player.currentTime = lastPosition.current;
      } else if (status === "error") {
        if (isLive) void handleLiveError("The stream failed to play.");
        else setPlayerError(true);
      }
    });
    const timeSubscription = player.addListener("timeUpdate", ({ currentTime }) => {
      lastPosition.current = currentTime;
      const activeCue = cues.find((cue) => currentTime >= cue.start && currentTime <= cue.end);
      setCaption(activeCue?.text ?? "");
      const duration = player.duration || 0;
      if (!id || isLive || duration <= 0 || currentTime <= 0) return;
      // Captions sample at 0.25s; progress writes stay throttled to ~5s.
      const now = Date.now();
      if (now - lastProgressSave.current < 5000 && currentTime / duration < 0.95) return;
      lastProgressSave.current = now;
      const finished = currentTime / duration >= 0.95;
      void saveProgress({ id, title: displayTitle, cover: String(cover ?? ""), detailPath: String(detailPath ?? ""), isSeries: seasonNumber > 0, season: seasonNumber, episode: episodeNumber, position: finished ? duration : currentTime, duration, percent: finished ? 100 : Math.round((currentTime / duration) * 100) });
    });
    return () => { statusSubscription.remove(); timeSubscription.remove(); };
  }, [id, title, detailPath, seasonNumber, episodeNumber, isLive, player, mediaSourceUrl, cues, handleLiveError]);

  const saveOnExit = () => {
    const duration = player.duration || 0;
    if (!id || isLive || duration <= 0 || lastPosition.current <= 0) return;
    const finished = lastPosition.current / duration >= 0.95;
    void saveProgress({ id, title: displayTitle, cover: String(cover ?? ""), detailPath: String(detailPath ?? ""), isSeries: seasonNumber > 0, season: seasonNumber, episode: episodeNumber, position: finished ? duration : lastPosition.current, duration, percent: finished ? 100 : Math.round((lastPosition.current / duration) * 100) });
  };

  // ---------------------------------------------------------------------------
  // MovieBox-style sliding player UI (presentation only — playback data,
  // streams, subtitles and progress saving above are unchanged).
  // ---------------------------------------------------------------------------
  const videoRef = useRef<VideoView>(null);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [controlsNonce, setControlsNonce] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  // Episode jumps carry fs=1 so a landscape viewer stays in landscape.
  const [isFullscreen, setIsFullscreen] = useState(() => String(fs ?? "") === "1");
  const [panel, setPanel] = useState<PanelKind>(null);
  const [rate, setRate] = useState(1);
  const [uiPosition, setUiPosition] = useState(0);
  const [uiDuration, setUiDuration] = useState(0);
  const [uiBuffered, setUiBuffered] = useState(0);
  const [scrubbing, setScrubbing] = useState(false);
  const [scrubPosition, setScrubPosition] = useState(0);
  const [locked, setLocked] = useState(false);
  const [indicator, setIndicator] = useState<{ kind: "brightness" | "volume" | "seek"; value: number; text: string } | null>(null);
  const [seekFlash, setSeekFlash] = useState<{ side: "left" | "right"; key: number } | null>(null);
  const [upNext, setUpNext] = useState<{ season: number; episode: number; localUri?: string } | null>(null);
  const [upNextSeconds, setUpNextSeconds] = useState(5);
  const controlsAnim = useRef(new Animated.Value(1)).current;
  const panelAnim = useRef(new Animated.Value(0)).current;
  const controlsVisibleRef = useRef(true);
  const lockedRef = useRef(false);
  const panelRef = useRef<PanelKind>(null);
  const originalBrightness = useRef<number | null>(null);
  const brightnessLevel = useRef(0.7);
  const volumeLevel = useRef(1);
  const ignoreRotateRef = useRef(false);
  const tapState = useRef<{ side: "left" | "right" | null; time: number; timer: ReturnType<typeof setTimeout> | null }>({ side: null, time: 0, timer: null });
  const gestureState = useRef<{ startX: number; startY: number; startPos: number; startLevel: number; mode: "none" | "scrub" | "level"; levelKind: "brightness" | "volume"; width: number }>({ startX: 0, startY: 0, startPos: 0, startLevel: 0, mode: "none", levelKind: "volume", width: 0 });

  const pokeControls = useCallback(() => {
    controlsVisibleRef.current = true;
    setControlsVisible(true);
    setControlsNonce((value) => value + 1);
  }, []);

  const hideControls = useCallback(() => {
    controlsVisibleRef.current = false;
    setControlsVisible(false);
  }, []);

  // Navigate to the next episode: the downloaded file when there is one,
  // otherwise a fresh streamed playback for the new episode.
  const goNextEpisode = () => {
    if (!nextEpisode) return;
    setUpNext(null);
    saveOnExit();
    if (nextEpisode.localUri) {
      router.replace({ pathname: "/player", params: { url: nextEpisode.localUri, title: displayTitle, subjectId: id, season: String(nextEpisode.season), episode: String(nextEpisode.episode), live: "0", ...(isFullscreen ? { fs: "1" } : {}) } });
    } else {
      router.replace({ pathname: "/player", params: { subjectId: id, detailPath: String(detailPath ?? ""), title: displayTitle, season: String(nextEpisode.season), episode: String(nextEpisode.episode), live: "0", ...(isFullscreen ? { fs: "1" } : {}) } });
    }
  };

  const goPrevEpisode = () => {
    if (!prevEpisode) return;
    setUpNext(null);
    saveOnExit();
    if (prevEpisode.localUri) {
      router.replace({ pathname: "/player", params: { url: prevEpisode.localUri, title: displayTitle, subjectId: id, season: String(prevEpisode.season), episode: String(prevEpisode.episode), live: "0", ...(isFullscreen ? { fs: "1" } : {}) } });
    } else {
      router.replace({ pathname: "/player", params: { subjectId: id, detailPath: String(detailPath ?? ""), title: displayTitle, season: String(prevEpisode.season), episode: String(prevEpisode.episode), live: "0", ...(isFullscreen ? { fs: "1" } : {}) } });
    }
  };

  // Autoplay: when an episode ends, offer the next one with a short
  // countdown; Play now skips the wait, Cancel stays on the ended episode.
  const nextRef = useRef<{ season: number; episode: number; localUri?: string } | null>(null);
  useEffect(() => { nextRef.current = nextEpisode; }, [nextEpisode]);
  useEffect(() => {
    const subscription = player.addListener("playToEnd", () => {
      if (nextRef.current && !lockedRef.current) {
        setUpNext(nextRef.current);
        setUpNextSeconds(5);
        pokeControls();
      }
    });
    return () => { subscription.remove(); };
  }, [player, pokeControls]);
  useEffect(() => {
    if (!upNext) return;
    if (upNextSeconds <= 0) { goNextEpisode(); return; }
    const timer = setTimeout(() => setUpNextSeconds((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [upNext, upNextSeconds]);

  // Reset per-episode state when navigation swaps in a different episode.
  const routeKey = `${id}|${seasonNumber}|${episodeNumber}|${directRaw}`;
  const prevRouteKey = useRef(routeKey);
  useEffect(() => {
    if (prevRouteKey.current === routeKey) return;
    prevRouteKey.current = routeKey;
    setSelectedStream(null);
    setSubtitleKey("");
    subtitleTouched.current = false;
    setCues([]);
    setCaption("");
    setPlayerReady(false);
    setPlayerError(false);
    setUiPosition(0);
    setUpNext(null);
    lastPosition.current = 0;
  }, [routeKey]);

  useEffect(() => { lockedRef.current = locked; }, [locked]);
  useEffect(() => { panelRef.current = panel; }, [panel]);

  useEffect(() => {
    Animated.timing(controlsAnim, { toValue: controlsVisible ? 1 : 0, duration: 230, useNativeDriver: true }).start();
  }, [controlsAnim, controlsVisible]);

  useEffect(() => {
    Animated.timing(panelAnim, { toValue: panel ? 1 : 0, duration: 220, useNativeDriver: true }).start();
  }, [panelAnim, panel]);

  // The centre icon and auto-hide follow the player actually on screen:
  // native live reports through nativePlaying, movies through isPlaying.
  // Reading the expo player during live sport desynced the pause icon
  // (it showed play while the match was playing and vice versa).
  const effectivePlaying = useNativeLive ? nativePlaying : isPlaying;

  // Auto-hide the bars a few seconds after the last interaction, like MovieBox.
  useEffect(() => {
    if (!controlsVisible || !effectivePlaying || panel || scrubbing || locked) return;
    const timer = setTimeout(() => hideControls(), 3500);
    return () => clearTimeout(timer);
  }, [controlsVisible, controlsNonce, effectivePlaying, panel, scrubbing, locked, hideControls]);

  // UI progress ticker (the data-saving listener above keeps its own cadence).
  useEffect(() => {
    if (!playerReady || useNativeLive) return;
    const subscription = player.addListener("playingChange", ({ isPlaying: playing }) => setIsPlaying(playing));
    setIsPlaying(player.playing);
    const interval = setInterval(() => {
      setUiDuration(player.duration || 0);
      setUiBuffered(player.bufferedPosition || 0);
      if (!scrubbing) setUiPosition(player.currentTime || 0);
    }, 400);
    return () => { subscription.remove(); clearInterval(interval); };
  }, [player, playerReady, scrubbing, useNativeLive]);

  // Remember the device brightness so gestures can adjust it and leaving the
  // player restores it.
  useEffect(() => {
    if (Platform.OS === "web") return;
    let active = true;
    void Brightness.getBrightnessAsync().then((value) => {
      if (!active) return;
      originalBrightness.current = value;
      brightnessLevel.current = value;
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  // Fullscreen: lock landscape while active, restore afterwards.
  useEffect(() => {
    if (Platform.OS === "web") return;
    if (isFullscreen) {
      void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => undefined);
      StatusBar.setHidden(true, "fade");
    } else {
      void ScreenOrientation.unlockAsync().catch(() => undefined);
      StatusBar.setHidden(false, "fade");
    }
  }, [isFullscreen]);

  useEffect(() => () => {
    if (Platform.OS === "web") return;
    // No orientation unlock here: the root layout locks portrait again on
    // every non-player route, and unlocking on unmount raced the next
    // episode's landscape lock during episode jumps (portrait flash).
    StatusBar.setHidden(false);
    if (originalBrightness.current != null) void Brightness.setBrightnessAsync(originalBrightness.current).catch(() => undefined);
  }, []);

  // Rotate the phone to landscape to enter fullscreen, back to portrait to exit.
  useEffect(() => {
    if (Platform.OS === "web" || !streamUrl) return;
    const subscription = ScreenOrientation.addOrientationChangeListener((event) => {
      const orientation = event.orientationInfo.orientation;
      if (orientation === ScreenOrientation.Orientation.PORTRAIT_UP) {
        ignoreRotateRef.current = false;
        setIsFullscreen((current) => (current ? false : current));
      } else if ((orientation === ScreenOrientation.Orientation.LANDSCAPE_LEFT || orientation === ScreenOrientation.Orientation.LANDSCAPE_RIGHT) && !ignoreRotateRef.current) {
        setIsFullscreen((current) => (current ? current : true));
      }
    });
    return () => { ScreenOrientation.removeOrientationChangeListener(subscription); };
  }, [streamUrl]);

  const togglePlay = useCallback(() => {
    if (useNativeLive) {
      setNativePlaying((playing) => !playing);
    } else if (player.playing) player.pause();
    else player.play();
    pokeControls();
  }, [player, pokeControls, useNativeLive]);

  const seekBy = useCallback((delta: number) => {
    const duration = player.duration || 0;
    const next = clamp((player.currentTime || 0) + delta, 0, duration > 0 ? duration : Number.MAX_SAFE_INTEGER);
    player.currentTime = next;
    setUiPosition(next);
  }, [player]);

  const toggleControls = useCallback(() => {
    if (controlsVisibleRef.current) hideControls();
    else pokeControls();
  }, [hideControls, pokeControls]);

  const handleSideTap = useCallback((side: "left" | "right") => {
    const now = Date.now();
    const state = tapState.current;
    if (state.side === side && now - state.time < 300 && state.timer) {
      clearTimeout(state.timer);
      tapState.current = { side: null, time: 0, timer: null };
      seekBy(side === "left" ? -10 : 10);
      setSeekFlash({ side, key: now });
      pokeControls();
      setTimeout(() => setSeekFlash((current) => (current && current.key === now ? null : current)), 550);
      return;
    }
    if (state.timer) clearTimeout(state.timer);
    const timer = setTimeout(() => {
      tapState.current = { side: null, time: 0, timer: null };
      toggleControls();
    }, 300);
    tapState.current = { side, time: now, timer };
  }, [pokeControls, seekBy, toggleControls]);

  const applyLevel = useCallback((kind: "brightness" | "volume", value: number) => {
    if (kind === "volume") {
      volumeLevel.current = value;
      player.volume = value;
      setNativeVolume(value);
      setIndicator({ kind, value, text: `Volume ${Math.round(value * 100)}%` });
    } else {
      brightnessLevel.current = value;
      if (Platform.OS !== "web") void Brightness.setBrightnessAsync(value).catch(() => undefined);
      setIndicator({ kind, value, text: `Brightness ${Math.round(value * 100)}%` });
    }
  }, [player]);

  const gestureHandlers = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_event, gesture) => Math.abs(gesture.dx) > 8 || Math.abs(gesture.dy) > 8,
    onPanResponderGrant: (_event, gesture) => {
      gestureState.current = {
        startX: gesture.x0,
        startY: gesture.y0,
        startPos: player.currentTime || 0,
        startLevel: 0,
        mode: "none",
        levelKind: "volume",
        width: gestureState.current.width,
      };
    },
    onPanResponderMove: (_event, gesture) => {
      if (lockedRef.current || panelRef.current) return;
      const state = gestureState.current;
      const width = state.width || 360;
      if (state.mode === "none") {
        if (Math.abs(gesture.dx) > 12 && Math.abs(gesture.dx) > Math.abs(gesture.dy)) {
          if (isLive) return;
          state.mode = "scrub";
          setScrubbing(true);
        } else if (Math.abs(gesture.dy) > 12) {
          state.mode = "level";
          // The window width decides the side: left half brightness, right half volume.
          state.levelKind = state.startX < width / 2 ? "brightness" : "volume";
          state.startLevel = state.levelKind === "brightness" ? brightnessLevel.current : volumeLevel.current;
        } else {
          return;
        }
      }
      if (state.mode === "scrub") {
        const duration = player.duration || 0;
        if (duration <= 0) return;
        const preview = clamp(state.startPos + (gesture.dx / width) * duration, 0, duration);
        setScrubPosition(preview);
        setIndicator({ kind: "seek", value: preview / duration, text: `${formatTime(preview)} / ${formatTime(duration)}` });
      } else if (state.mode === "level") {
        const value = clamp(state.startLevel - gesture.dy / 220, 0, 1);
        applyLevel(state.levelKind, value);
      }
    },
    onPanResponderRelease: (event, gesture) => {
      const state = gestureState.current;
      const wasMode = state.mode;
      state.mode = "none";
      if (wasMode === "scrub") {
        player.currentTime = scrubPosition;
        setUiPosition(scrubPosition);
        setScrubbing(false);
        setTimeout(() => setIndicator(null), 450);
        pokeControls();
        return;
      }
      if (wasMode === "level") {
        setTimeout(() => setIndicator(null), 450);
        pokeControls();
        return;
      }
      // Plain tap: centre toggles the bars, sides use tap / double-tap logic.
      if (lockedRef.current) { pokeControls(); return; }
      const width = state.width || 360;
      const x = gesture.x0;
      if (isLive) toggleControls();
      else if (x < width * 0.35) handleSideTap("left");
      else if (x > width * 0.65) handleSideTap("right");
      else toggleControls();
    },
    onPanResponderTerminate: () => {
      gestureState.current.mode = "none";
      setScrubbing(false);
      setIndicator(null);
    },
  }), [applyLevel, handleSideTap, isLive, player, pokeControls, scrubPosition, toggleControls]);

  // Track the video area size so gestures know the real width.
  const [areaWidth, setAreaWidth] = useState(360);
  useEffect(() => { gestureState.current.width = areaWidth; }, [areaWidth]);

  const displayPosition = scrubbing ? scrubPosition : uiPosition;
  const progressFraction = uiDuration > 0 ? clamp(displayPosition / uiDuration, 0, 1) : 0;
  const bufferedFraction = uiDuration > 0 ? clamp(uiBuffered / uiDuration, 0, 1) : 0;
  const activeStream = streams[activeStreamIndex];
  const streamLabel = activeStream?.label || (activeStream?.resolution ? `${activeStream.resolution}p` : "Auto");
  const episodeLabel = seasonNumber > 0 ? `S${seasonNumber} E${episodeNumber}` : "";
  const showBars = controlsVisible && !locked;

  const topBarStyle = { opacity: controlsAnim, transform: [{ translateY: controlsAnim.interpolate({ inputRange: [0, 1], outputRange: [-72, 0] }) }] };
  const bottomBarStyle = { opacity: controlsAnim, transform: [{ translateY: controlsAnim.interpolate({ inputRange: [0, 1], outputRange: [110, 0] }) }] };
  const centerStyle = { opacity: controlsAnim };

  // Progress slider: positions are computed from the gesture's page
  // coordinates and the slider's measured window geometry — never from
  // locationX, which is unreliable inside the animated (translated) bottom
  // bar, especially in landscape. The responder is created once and reads
  // everything through refs, so it is never rebuilt mid-gesture; the parent
  // gesture layer is refused termination so it cannot steal the drag, and a
  // termination still commits the seek instead of dropping it.
  const sliderRef = useRef<View | null>(null);
  const sliderGeom = useRef({ x: 0, width: 200 });
  const sliderDrag = useRef({ startFraction: 0 });
  const scrubValueRef = useRef(0);
  const durationRef = useRef(0);
  useEffect(() => { durationRef.current = uiDuration; }, [uiDuration]);
  useEffect(() => { if (!scrubbing) scrubValueRef.current = uiPosition; }, [uiPosition, scrubbing]);
  const measureSlider = useCallback(() => {
    sliderRef.current?.measureInWindow((x, _y, width) => {
      if (width > 0) sliderGeom.current = { x, width };
    });
  }, []);
  const sliderResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (event, gesture) => {
      const duration = durationRef.current;
      if (duration <= 0) return;
      measureSlider();
      const { x, width } = sliderGeom.current;
      const fraction = clamp((gesture.x0 - x) / Math.max(1, width), 0, 1);
      sliderDrag.current = { startFraction: fraction };
      scrubValueRef.current = fraction * duration;
      setScrubbing(true);
      setScrubPosition(fraction * duration);
    },
    onPanResponderMove: (_event, gesture) => {
      const duration = durationRef.current;
      if (duration <= 0) return;
      const { width } = sliderGeom.current;
      const fraction = clamp(sliderDrag.current.startFraction + gesture.dx / Math.max(1, width), 0, 1);
      scrubValueRef.current = fraction * duration;
      setScrubPosition(fraction * duration);
    },
    onPanResponderRelease: () => {
      const duration = durationRef.current;
      if (duration > 0) {
        player.currentTime = scrubValueRef.current;
        setUiPosition(scrubValueRef.current);
      }
      setScrubbing(false);
      pokeControls();
    },
    onPanResponderTerminate: () => {
      const duration = durationRef.current;
      if (duration > 0) {
        player.currentTime = scrubValueRef.current;
        setUiPosition(scrubValueRef.current);
      }
      setScrubbing(false);
      pokeControls();
    },
  }), [measureSlider, player, pokeControls]);

  // Rotation changes the slider's window position; re-measure once it settles.
  useEffect(() => {
    const timer = setTimeout(measureSlider, 380);
    return () => clearTimeout(timer);
  }, [isFullscreen, measureSlider]);

  const openPanel = (kind: Exclude<PanelKind, null>) => {
    setPanel(kind);
    pokeControls();
  };

  const closeAndBack = () => { saveOnExit(); router.back(); };

  const renderPanel = () => {
    if (!panel) return null;
    const rows: { key: string; label: string; detail?: string; active: boolean; onPress: () => void }[] = [];
    if (panel === "quality") {
      streams.forEach((stream, index) => {
        rows.push({
          key: stream.id,
          label: stream.label || (stream.resolution ? `${stream.resolution}p` : `Stream ${index + 1}`),
          detail: [stream.format?.toUpperCase(), formatBytes(stream.size)].filter(Boolean).join(" · "),
          active: activeStreamIndex === index,
          onPress: () => { saveOnExit(); setPlayerReady(false); setPlayerError(false); setSelectedStream(index); setPanel(null); pokeControls(); },
        });
      });
    } else if (panel === "subtitles") {
      rows.push({ key: "off", label: "Off", active: !subtitleKey && !cues.length, onPress: () => { subtitleTouched.current = true; setSubtitleKey(""); setOfflineSubUri(""); setCues([]); setCaption(""); setPanel(null); pokeControls(); } });
      if (localMedia) {
        const record = findSubtitleDownloadRecord(downloadRecords, { subjectId: id, season: seasonNumber, episode: episodeNumber, localUri: mediaSourceUrl, title: displayTitle });
        const uris = record?.subtitleUris ?? [];
        if (uris.length) uris.forEach((uri, index) => {
          const track = record?.subtitleTracks?.[index];
          rows.push({ key: uri, label: track?.language || track?.code || `Downloaded subtitle ${index + 1}`, detail: "Saved with this download", active: offlineSubUri ? offlineSubUri === uri : index === 0 && Boolean(cues.length), onPress: () => { subtitleTouched.current = false; setOfflineSubUri(uri); setPanel(null); pokeControls(); } });
        });
        else if (cues.length) rows.push({ key: "downloaded", label: "Downloaded subtitles", detail: "Saved with this download", active: true, onPress: () => { setPanel(null); pokeControls(); } });
      }
      subtitleList.slice(0, 12).forEach((item) => {
        const key = item.code || item.language;
        rows.push({ key: item.url, label: item.language, detail: item.code?.toUpperCase(), active: subtitleKey === key, onPress: () => { subtitleTouched.current = true; setSubtitleKey(key); setPanel(null); pokeControls(); } });
      });
    } else if (panel === "servers") {
      serverList.forEach((channel) => {
        rows.push({
          key: channel.url,
          label: channel.name,
          detail: channel.tag || undefined,
          active: (serverUrl || directRaw) === channel.url,
          onPress: () => { failoverAttemptsRef.current = 0; triedUrlsRef.current = new Set(); failoverRefetchedRef.current = false; setFailoverMessage(""); setFailoverExhausted(false); setLiveErrorDetail(""); setPlayerReady(false); setPlayerError(false); setLiveRetryNonce((value) => value + 1); setServerUrl(channel.url); setPanel(null); pokeControls(); },
        });
      });
    } else if (panel === "speed") {
      SPEED_OPTIONS.forEach((value) => {
        rows.push({
          key: String(value),
          label: value === 1 ? "Normal (1.0x)" : `${value}x`,
          active: rate === value,
          onPress: () => { player.playbackRate = value; setRate(value); setPanel(null); pokeControls(); },
        });
      });
    }
    return (
      <Animated.View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 40, opacity: panelAnim }}>
        <Pressable onPress={() => setPanel(null)} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: "rgba(0,0,0,0.45)" }} />
        <Animated.View style={{ position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: "rgba(12,12,12,0.97)", borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 22, transform: [{ translateY: panelAnim.interpolate({ inputRange: [0, 1], outputRange: [140, 0] }) }] }}>
          <Text style={{ color: "#FFFFFF", fontSize: 14, fontWeight: "900", marginBottom: 8 }}>{panel === "quality" ? "Quality" : panel === "subtitles" ? "Subtitles" : panel === "servers" ? "Servers — tap to switch" : "Playback speed"}</Text>
          {panel === "subtitles" && subtitleError ? <Text style={{ color: "#FF8A8E", fontSize: 12, lineHeight: 17, marginBottom: 8 }}>{subtitleError}</Text> : null}
          {rows.map((row) => (
            <Pressable key={row.key} onPress={row.onPress} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 11, gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: row.active ? CINEMAX.red : CINEMAX.white, fontSize: 13, fontWeight: "800" }}>{row.label}</Text>
                {row.detail ? <Text style={{ color: "#A7A7A7", fontSize: 11, marginTop: 2 }}>{row.detail}</Text> : null}
              </View>
              {row.active ? <Icon name="check" size={19} color={CINEMAX.red} /> : null}
            </Pressable>
          ))}
        </Animated.View>
      </Animated.View>
    );
  };

  const videoArea = (
    <View
      onLayout={(event) => setAreaWidth(event.nativeEvent.layout.width)}
      style={isFullscreen
        ? { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 60, backgroundColor: "#000" }
        : { width: "100%", aspectRatio: 16 / 9, backgroundColor: "#000", position: "relative" }}
    >
      {playback.isLoading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color={CINEMAX.red} size="large" />
          <Text style={{ color: "#A7A7A7", marginTop: 12 }}>Finding the best stream…</Text>
          <Text style={{ color: "#A7A7A7", fontSize: 11, marginTop: 5 }}>This can take a few seconds.</Text>
        </View>
      ) : playback.isError ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
          <Text style={{ color: "#FFFFFF", fontSize: 17, fontWeight: "800", textAlign: "center" }}>No video is available for this title.</Text>
          <Text style={{ color: "#A7A7A7", textAlign: "center", marginTop: 8 }}>Cinemax did not return a playable stream. Try a lower quality or retry later.</Text>
          <Pressable onPress={() => void playback.refetch()} style={{ marginTop: 18, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 20, backgroundColor: "#FFFFFF" }}>
            <Text style={{ color: "#FFFFFF", fontWeight: "800" }}>Retry</Text>
          </Pressable>
        </View>
      ) : streamUrl ? (
        <>
          {useNativeLive ? (
            <CinemaxLivePlayerView
              key={`${streamUrl}|${liveRetryNonce}`}
              style={{ width: "100%", height: "100%" }}
              playing={nativePlaying}
              volume={nativeVolume}
              resizeMode={videoFit}
              source={{
                url: streamUrl,
                scheme: currentLiveServer?.scheme ?? "",
                api: currentLiveServer?.api ?? "",
                tokenApi: currentLiveServer?.tokenApi ?? "",
                headers: headers ?? {},
              }}
              onStatusChange={({ nativeEvent }) => {
                if (nativeEvent.status === "readyToPlay") {
                  setPlayerReady(true);
                  setPlayerError(false);
                  setFailoverMessage("");
                  setFailoverExhausted(false);
                } else if (nativeEvent.status === "playing") setIsPlaying(true);
                // "paused" also fires while buffering; nativePlaying (the
                // viewer's intent) drives the icon, so ignore it here.
                else if (nativeEvent.status === "error") void handleLiveError(nativeEvent.error || "The stream failed to play.");
              }}
            />
          ) : (
            <VideoView ref={videoRef} player={player} style={{ width: "100%", height: "100%" }} fullscreenOptions={{ enable: false }} nativeControls={false} allowsPictureInPicture contentFit={expoContentFit(videoFit)} />
          )}
          {/* Gesture layer: taps toggle the bars, double-taps skip, swipes scrub / set brightness & volume. */}
          <View {...gestureHandlers.panHandlers} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 5 }} />
          {!playerReady && !playerError ? (
            <View pointerEvents="none" style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.68)", zIndex: 6 }}>
              <ActivityIndicator color={CINEMAX.red} size="large" />
              <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "800", marginTop: 10, textAlign: "center", paddingHorizontal: 18 }}>{failoverMessage || "Loading video…"}</Text>
            </View>
          ) : null}
          {playerError ? (
            <View pointerEvents="none" style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.76)", padding: 18, zIndex: 6 }}>
              <ActivityIndicator color={CINEMAX.red} size="small" />
              <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "800", marginTop: 9, textAlign: "center" }}>{failoverExhausted ? "No server is playing right now. Try the Servers list, or come back in a few minutes." : "The stream is taking longer than expected."}</Text>
              {liveErrorDetail ? <Text style={{ color: "#A7A7A7", fontSize: 10, fontWeight: "700", marginTop: 6, textAlign: "center" }}>{liveErrorDetail}</Text> : null}
            </View>
          ) : null}
          {/* Double-tap seek flashes */}
          {seekFlash ? (
            <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, [seekFlash.side === "left" ? "left" : "right"]: 0, width: "38%", alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.07)", zIndex: 7 }}>
              <Icon name={seekFlash.side === "left" ? "replay-10" : "forward-10"} size={34} color={CINEMAX.white} />
              <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "800", marginTop: 4 }}>{seekFlash.side === "left" ? "-10s" : "+10s"}</Text>
            </View>
          ) : null}
          {/* Gesture indicator (brightness / volume / seek preview) */}
          {indicator ? (
            <View pointerEvents="none" style={{ position: "absolute", top: isFullscreen ? 64 : 44, alignSelf: "center", alignItems: "center", backgroundColor: "rgba(0,0,0,0.72)", borderRadius: 14, paddingHorizontal: 14, paddingVertical: 9, zIndex: 8 }}>
              <Icon name={indicator.kind === "brightness" ? "brightness-6" : indicator.kind === "volume" ? "volume-up" : "fast-forward"} size={19} color={CINEMAX.white} />
              <View style={{ width: 110, height: 4, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.25)", marginTop: 7, overflow: "hidden" }}>
                <View style={{ width: `${Math.round(clamp(indicator.value, 0, 1) * 100)}%`, height: 4, backgroundColor: CINEMAX.red }} />
              </View>
              <Text style={{ color: "#FFFFFF", fontSize: 11, fontWeight: "800", marginTop: 6 }}>{indicator.text}</Text>
            </View>
          ) : null}
          {/* Locked state: only the unlock button shows. */}
          {locked ? (
            <Pressable onPress={() => { setLocked(false); pokeControls(); }} style={{ position: "absolute", left: 14, top: "50%", marginTop: -22, width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center", zIndex: 30 }}>
              <Icon name="lock" size={21} color={CINEMAX.white} />
            </Pressable>
          ) : null}
          {/* Top sliding bar */}
          {!locked ? (
            <Animated.View pointerEvents={showBars ? "box-none" : "none"} style={[{ position: "absolute", top: 0, left: 0, right: 0, zIndex: 20, paddingHorizontal: 10, paddingTop: isFullscreen ? 14 : 8, paddingBottom: 20, backgroundColor: "rgba(0,0,0,0.45)" }, topBarStyle]}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Pressable onPress={closeAndBack} hitSlop={10} style={{ width: 38, height: 38, alignItems: "center", justifyContent: "center" }}>
                  <Icon name="arrow-back" size={24} color="#FFFFFF" />
                </Pressable>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: "#FFFFFF", fontSize: 14, fontWeight: "800" }} numberOfLines={1}>{displayTitle}</Text>
                  {episodeLabel ? <Text style={{ color: "#A7A7A7", fontSize: 11, fontWeight: "700", marginTop: 1 }}>{episodeLabel}</Text> : null}
                </View>
                {isLive ? <View style={{ backgroundColor: CINEMAX.red, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 }}><Text style={{ color: "#FFFFFF", fontSize: 10, fontWeight: "900" }}>LIVE</Text></View> : null}
                {Platform.OS !== "web" ? (
                  <Pressable onPress={() => { void videoRef.current?.startPictureInPicture().catch(() => undefined); }} hitSlop={10} style={{ width: 38, height: 38, alignItems: "center", justifyContent: "center" }}>
                    <Icon name="picture-in-picture-alt" size={21} color="#FFFFFF" />
                  </Pressable>
                ) : null}
                {isFullscreen ? (
                  <Pressable onPress={() => { setLocked(true); hideControls(); }} hitSlop={10} style={{ width: 38, height: 38, alignItems: "center", justifyContent: "center" }}>
                    <Icon name="lock-open" size={20} color="#FFFFFF" />
                  </Pressable>
                ) : null}
              </View>
            </Animated.View>
          ) : null}
          {/* Centre controls */}
          {!locked && playerReady ? (
            <Animated.View pointerEvents={showBars ? "box-none" : "none"} style={[{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 15, alignItems: "center", justifyContent: "center" }, centerStyle]}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: isFullscreen ? 34 : 24 }}>
                {!isLive && prevEpisode ? (
                  <Pressable onPress={() => { goPrevEpisode(); }} accessibilityLabel="Previous episode" style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center" }}>
                    <Icon name="skip-previous" size={27} color="#FFFFFF" />
                  </Pressable>
                ) : null}
                {!isLive ? (
                  <Pressable onPress={() => { seekBy(-10); pokeControls(); }} style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center" }}>
                    <Icon name="replay-10" size={27} color="#FFFFFF" />
                  </Pressable>
                ) : null}
                <Pressable onPress={togglePlay} style={{ width: 68, height: 68, borderRadius: 34, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" }}>
                  <Icon name={effectivePlaying ? "pause" : "play-arrow"} size={36} color="#000000" />
                </Pressable>
                {!isLive ? (
                  <Pressable onPress={() => { seekBy(10); pokeControls(); }} style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center" }}>
                    <Icon name="forward-10" size={27} color="#FFFFFF" />
                  </Pressable>
                ) : null}
                {!isLive && nextEpisode ? (
                  <Pressable onPress={() => { goNextEpisode(); }} style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center" }}>
                    <Icon name="skip-next" size={27} color="#FFFFFF" />
                  </Pressable>
                ) : null}
              </View>
            </Animated.View>
          ) : null}
          {/* Captions sit above the bottom bar. */}
          {caption ? (
            <View pointerEvents="none" style={{ position: "absolute", bottom: showBars ? (isFullscreen ? 108 : 96) : 22, left: 16, right: 16, alignItems: "center", zIndex: 12 }}>
              <Text style={{ color: "#FFFFFF", backgroundColor: prefs?.subtitleBackground === false ? "transparent" : "rgba(0,0,0,0.78)", textShadowColor: "rgba(0,0,0,0.9)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3, paddingHorizontal: 8, paddingVertical: 4, textAlign: "center", fontSize: prefs?.subtitleSize === "small" ? 13 : prefs?.subtitleSize === "large" ? 19 : 15, lineHeight: prefs?.subtitleSize === "large" ? 25 : 20, fontWeight: "700" }}>{caption}</Text>
            </View>
          ) : null}
          {/* Bottom sliding bar */}
          {!locked ? (
            <Animated.View pointerEvents={showBars ? "box-none" : "none"} style={[{ position: "absolute", left: 0, right: 0, bottom: 0, zIndex: 20, paddingHorizontal: 16, paddingTop: 16, paddingBottom: isFullscreen ? 14 : 10, backgroundColor: "rgba(0,0,0,0.45)" }, bottomBarStyle]}>
              {!isLive ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <Text style={{ color: "#FFFFFF", fontSize: 11, fontWeight: "700", minWidth: 38 }}>{formatTime(displayPosition)}</Text>
                  <View ref={sliderRef} {...sliderResponder.panHandlers} onLayout={(event) => { sliderGeom.current = { x: sliderGeom.current.x, width: Math.max(1, event.nativeEvent.layout.width) }; measureSlider(); }} style={{ flex: 1, height: 26, justifyContent: "center" }}>
                    <View style={{ height: 3, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.28)", overflow: "hidden" }}>
                      <View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${bufferedFraction * 100}%`, backgroundColor: "rgba(255,255,255,0.35)" }} />
                      <View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${progressFraction * 100}%`, backgroundColor: CINEMAX.red }} />
                    </View>
                    <View style={{ position: "absolute", left: `${progressFraction * 100}%`, marginLeft: -7, width: 14, height: 14, borderRadius: 7, backgroundColor: CINEMAX.red, borderWidth: 2, borderColor: "#FFFFFF" }} />
                  </View>
                  <Text style={{ color: "#A7A7A7", fontSize: 11, fontWeight: "700", minWidth: 38, textAlign: "right" }}>{formatTime(uiDuration)}</Text>
                </View>
              ) : null}
              <View style={{ flexDirection: "row", alignItems: "center", marginTop: isLive ? 0 : 6, gap: 4 }}>
                {streams.length > 1 ? (
                  <Pressable onPress={() => openPanel("quality")} style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 9, paddingVertical: 7, borderRadius: 12 }}>
                    <Icon name="hd" size={19} color={CINEMAX.white} />
                    <Text style={{ color: "#FFFFFF", fontSize: 11, fontWeight: "800" }}>{streamLabel}</Text>
                  </Pressable>
                ) : null}
                <Pressable onPress={() => openPanel("speed")} style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 9, paddingVertical: 7, borderRadius: 12 }}>
                  <Icon name="speed" size={19} color={CINEMAX.white} />
                  <Text style={{ color: "#FFFFFF", fontSize: 11, fontWeight: "800" }}>{rate === 1 ? "1.0x" : `${rate}x`}</Text>
                </Pressable>
                {subtitleList.length || localMedia ? (
                  <Pressable onPress={() => openPanel("subtitles")} style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 9, paddingVertical: 7, borderRadius: 12 }}>
                    <Icon name="closed-caption" size={19} color={subtitleKey || cues.length ? CINEMAX.red : CINEMAX.white} />
                    <Text style={{ color: "#FFFFFF", fontSize: 11, fontWeight: "800" }}>{localMedia && cues.length ? "Downloaded" : selectedSubtitle ? selectedSubtitle.language : "Off"}</Text>
                  </Pressable>
                ) : null}
                {isLive && serverList.length > 1 ? (
                  <Pressable onPress={() => openPanel("servers")} style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 9, paddingVertical: 7, borderRadius: 12 }}>
                    <Icon name="dns" size={19} color={CINEMAX.white} />
                    <Text style={{ color: "#FFFFFF", fontSize: 11, fontWeight: "800" }}>Servers</Text>
                  </Pressable>
                ) : null}
                <View style={{ flex: 1 }} />
                <Pressable
                  accessibilityLabel={`Video size: ${videoFitLabel(videoFit)}. Tap to change.`}
                  onPress={() => {
                    const next = nextVideoFit(videoFit);
                    setVideoFit(next);
                    void savePrefs({ videoFit: next }).catch(() => undefined);
                    setIndicator({ kind: "seek", value: 1, text: next === "fit" ? "Fit — whole picture" : next === "fill" ? "Fill — full and wide" : "Stretch — full screen" });
                    setTimeout(() => setIndicator(null), 1100);
                    pokeControls();
                  }}
                  style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 9, paddingVertical: 7, borderRadius: 12 }}
                >
                  <Icon name="aspect-ratio" size={20} color={videoFit === "fit" ? CINEMAX.white : CINEMAX.red} />
                  <Text style={{ color: "#FFFFFF", fontSize: 11, fontWeight: "800" }}>{videoFitLabel(videoFit)}</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    if (isFullscreen) { ignoreRotateRef.current = true; setIsFullscreen(false); }
                    else setIsFullscreen(true);
                    pokeControls();
                  }}
                  style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 9, paddingVertical: 7, borderRadius: 12 }}
                >
                  <Icon name={isFullscreen ? "fullscreen-exit" : "fullscreen"} size={21} color={CINEMAX.white} />
                </Pressable>
              </View>
            </Animated.View>
          ) : null}
          {renderPanel()}
          {upNext ? (
            <View style={{ position: "absolute", right: 16, bottom: isFullscreen ? 124 : 108, zIndex: 40, backgroundColor: "rgba(10,10,12,0.94)", borderRadius: 16, padding: 14, width: 252, borderWidth: 1, borderColor: "rgba(255,255,255,0.16)" }}>
              <Text style={{ color: "#A7A7A7", fontSize: 10, fontWeight: "900", letterSpacing: 1 }}>UP NEXT</Text>
              <Text style={{ color: "#FFFFFF", fontSize: 14, fontWeight: "800", marginTop: 4 }}>{`Season ${upNext.season} · Episode ${upNext.episode}`}</Text>
              <Text style={{ color: "#A7A7A7", fontSize: 11, marginTop: 3 }}>Playing in {upNextSeconds}s…</Text>
              <View style={{ flexDirection: "row", gap: 8, marginTop: 11 }}>
                <Pressable onPress={() => { goNextEpisode(); }} style={{ flex: 1, backgroundColor: "#FFFFFF", borderRadius: 12, paddingVertical: 9, alignItems: "center" }}>
                  <Text style={{ color: "#000000", fontSize: 12, fontWeight: "900" }}>Play now</Text>
                </Pressable>
                <Pressable onPress={() => setUpNext(null)} style={{ flex: 1, backgroundColor: "rgba(255,255,255,0.13)", borderRadius: 12, paddingVertical: 9, alignItems: "center" }}>
                  <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "800" }}>Cancel</Text>
                </Pressable>
              </View>
              {id ? (
                <Pressable onPress={() => void shareTitleWhatsApp(displayTitle, id)} style={{ marginTop: 8, backgroundColor: "rgba(255,255,255,0.13)", borderRadius: 12, paddingVertical: 9, alignItems: "center" }}>
                  <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "800" }}>Share this episode</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </>
      ) : (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color={CINEMAX.red} size="large" />
        </View>
      )}
    </View>
  );

  return (
    <ScreenShell edges={["top", "bottom"]}>
      <View style={{ flex: 1, backgroundColor: CINEMAX.bg }}>
        {videoArea}
        {!isFullscreen ? (
          <View style={{ paddingHorizontal: 16, paddingTop: 16 }}>
            <Text style={{ color: CINEMAX.white, fontSize: 19, fontWeight: "900" }} numberOfLines={2}>{displayTitle}</Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 7, flexWrap: "wrap" }}>
              {isLive ? <View style={{ backgroundColor: CINEMAX.red, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 }}><Text style={{ color: CINEMAX.white, fontSize: 10, fontWeight: "900" }}>LIVE</Text></View> : null}
              {episodeLabel ? <Text style={{ color: CINEMAX.muted, fontSize: 12, fontWeight: "700" }}>{episodeLabel}</Text> : null}
              {streamUrl ? <Text style={{ color: CINEMAX.muted, fontSize: 12, fontWeight: "700" }}>{streamLabel}</Text> : null}
              {uiDuration > 0 ? <Text style={{ color: CINEMAX.muted, fontSize: 12, fontWeight: "700" }}>{formatTime(uiDuration)}</Text> : null}
            </View>
            {resume > 0 ? (
              <Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 10 }}>
                Resume point saved at {Math.floor(resume / 60)}:{String(Math.floor(resume % 60)).padStart(2, "0")}
              </Text>
            ) : null}
            <Text style={{ color: CINEMAX.muted, fontSize: 11, lineHeight: 17, marginTop: 12 }}>
              Tap the video for controls. Double-tap the sides to skip 10 seconds, swipe sideways to seek, and swipe up or down on the left for brightness or the right for volume. Rotate the phone for fullscreen.
            </Text>
            <Pressable onPress={closeAndBack} style={{ alignSelf: "flex-start", marginTop: 18, paddingHorizontal: 18, paddingVertical: 11, borderRadius: 20, backgroundColor: CINEMAX.surface }}>
              <Text style={{ color: CINEMAX.white, fontWeight: "800" }}>Back to details</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </ScreenShell>
  );
}
