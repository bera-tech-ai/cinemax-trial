import { useLocalSearchParams, useRouter } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, Text, View } from "react-native";

import { AppHeader, CINEMAX, ScreenShell } from "@/components/cinemax";
import { getApiBaseUrl } from "@/constants/oauth";
import { listHistory, resumePosition, saveProgress } from "@/lib/library";
import type { HistoryItem } from "@/lib/library";
import { trpc } from "@/lib/trpc";
import type { MovieStream, MovieSubtitle } from "@shared/moviebox";

const PLAYER_REFERER = "https://123movienow.cc/";
const PLAYER_USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36";

type StreamOptions = { referer?: string; origin?: string; cookie?: string; "user-agent"?: string };
type Cue = { start: number; end: number; text: string };

function splitStreamOptions(raw: string): { url: string; options: StreamOptions } {
  const [url, ...parts] = raw.split("|");
  const options: StreamOptions = {};
  for (const part of parts) {
    const separator = part.indexOf("=");
    if (separator <= 0) continue;
    const key = part.slice(0, separator).trim().toLowerCase();
    const value = part.slice(separator + 1).trim();
    if (!value || !["referer", "origin", "cookie", "user-agent"].includes(key)) continue;
    (options as Record<string, string>)[key] = value;
  }
  return { url: url.trim(), options };
}

function contentTypeFor(url: string): "auto" | "hls" | "dash" {
  const clean = url.split("?", 1)[0].toLowerCase();
  if (clean.endsWith(".m3u8")) return "hls";
  if (clean.endsWith(".mpd")) return "dash";
  return "auto";
}

function isProxyableHost(url: string): boolean {
  try { return /(^|\.)hakunaymatata\.com$/i.test(new URL(url).hostname); } catch { return false; }
}

function subtitleSeconds(value: string): number {
  const [hours, minutes, seconds] = value.replace(",", ".").split(":").map(Number);
  return (hours * 3600) + (minutes * 60) + seconds;
}

function parseSubtitles(raw: string): Cue[] {
  return raw.replace(/^\uFEFF/, "").split(/\r?\n\s*\r?\n/).flatMap((block) => {
    const lines = block.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const timing = lines.findIndex((line) => line.includes("-->"));
    if (timing < 0) return [];
    const [startRaw, endRaw] = lines[timing].split("-->").map((part) => part.trim().split(/\s+/)[0]);
    const start = subtitleSeconds(startRaw);
    const end = subtitleSeconds(endRaw);
    const text = lines.slice(timing + 1).join("\n").replace(/<[^>]+>/g, "");
    return Number.isFinite(start) && Number.isFinite(end) && text ? [{ start, end, text }] : [];
  });
}

export default function PlayerScreen() {
  const router = useRouter();
  const { subjectId, detailPath, title, season, episode, url, streamOptions, live } = useLocalSearchParams<{ subjectId?: string; detailPath?: string; title?: string; season?: string; episode?: string; url?: string; streamOptions?: string; live?: string }>();
  const id = String(subjectId ?? "");
  const seasonNumber = Number(season ?? 0);
  const episodeNumber = Number(episode ?? 0);
  const directRaw = String(url ?? "");
  const routeOptions = String(streamOptions ?? "");
  const isLive = String(live ?? "0") === "1";
  const playback = trpc.moviebox.playback.useQuery({ subjectId: id, detailPath: String(detailPath ?? ""), season: seasonNumber, episode: episodeNumber }, { enabled: Boolean(id) && !directRaw, retry: 2, staleTime: 0, refetchOnMount: "always" });
  const streams: MovieStream[] = useMemo(() => playback.data?.streams ?? [], [playback.data?.streams]);
  const preferredStream = useMemo(() => streams.reduce((best: { index: number; distance: number } | null, stream: MovieStream, index: number) => { const distance = stream.resolution > 0 ? Math.abs(stream.resolution - 720) : 10000; return !best || distance < best.distance ? { index, distance } : best; }, null as { index: number; distance: number } | null), [streams]);
  const subtitleList: MovieSubtitle[] = useMemo(() => playback.data?.subtitles ?? [], [playback.data?.subtitles]);
  const [selectedStream, setSelectedStream] = useState<number | null>(null);
  const [subtitleKey, setSubtitleKey] = useState("");
  const [cues, setCues] = useState<Cue[]>([]);
  const [caption, setCaption] = useState("");
  const [resume, setResume] = useState(0);
  const [playerReady, setPlayerReady] = useState(false);
  const [playerError, setPlayerError] = useState(false);
  const lastPosition = useRef(0);
  const activeStreamIndex = selectedStream ?? preferredStream?.index ?? 0;
  const selectedUrl = directRaw || streams[activeStreamIndex]?.url || "";
  const parsed = useMemo(() => splitStreamOptions(selectedUrl || routeOptions), [selectedUrl, routeOptions]);
  const streamUrl = parsed.url;
  const options = useMemo(() => ({ ...parsed.options, ...splitStreamOptions(routeOptions).options }), [parsed.options, routeOptions]);
  const mediaSourceUrl = streamUrl && Platform.OS === "web" && isProxyableHost(streamUrl) ? `${getApiBaseUrl()}/api/media-proxy?url=${encodeURIComponent(streamUrl)}` : streamUrl;
  const localMedia = /^(file|content):/i.test(mediaSourceUrl);
  const headers = localMedia || Platform.OS === "web" ? undefined : { Referer: options.referer || PLAYER_REFERER, Origin: options.origin || (options.referer || PLAYER_REFERER).replace(/\/$/, ""), ...(options.cookie ? { Cookie: options.cookie } : {}), "User-Agent": options["user-agent"] || PLAYER_USER_AGENT };
  const playerSource = mediaSourceUrl ? { uri: mediaSourceUrl, headers, contentType: contentTypeFor(streamUrl), useCaching: Platform.OS !== "web" && !isLive, metadata: { title: String(title ?? "Cinemax"), artist: "Cinemax" } } : null;
  const player = useVideoPlayer(playerSource, (instance) => { instance.timeUpdateEventInterval = 5; if (mediaSourceUrl) instance.play(); });
  const selectedSubtitle = subtitleList.find((item) => (item.code || item.language) === subtitleKey);
  const subtitleSourceUrl = selectedSubtitle?.url && Platform.OS === "web" && isProxyableHost(selectedSubtitle.url) ? `${getApiBaseUrl()}/api/media-proxy?url=${encodeURIComponent(selectedSubtitle.url)}` : selectedSubtitle?.url;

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

  useEffect(() => {
    let active = true;
    if (!subtitleSourceUrl) return;
    void fetch(subtitleSourceUrl).then((response) => { if (!response.ok) throw new Error("Subtitle request failed"); return response.text(); }).then((raw) => { if (active) setCues(parseSubtitles(raw)); }).catch(() => { if (active) setCues([]); });
    return () => { active = false; };
  }, [subtitleSourceUrl]);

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
        if (lastPosition.current > 0 && player.currentTime < 1) player.currentTime = lastPosition.current;
      } else if (status === "error") {
        setPlayerError(true);
      }
    });
    const timeSubscription = player.addListener("timeUpdate", ({ currentTime }) => {
      lastPosition.current = currentTime;
      const activeCue = cues.find((cue) => currentTime >= cue.start && currentTime <= cue.end);
      setCaption(activeCue?.text ?? "");
      const duration = player.duration || 0;
      if (!id || isLive || duration <= 0 || currentTime <= 0) return;
      const finished = currentTime / duration >= 0.95;
      void saveProgress({ id, title: String(title ?? "CINEMAX"), cover: "", detailPath: String(detailPath ?? ""), isSeries: seasonNumber > 0, season: seasonNumber, episode: episodeNumber, position: finished ? duration : currentTime, duration, percent: finished ? 100 : Math.round((currentTime / duration) * 100) });
    });
    return () => { statusSubscription.remove(); timeSubscription.remove(); };
  }, [id, title, detailPath, seasonNumber, episodeNumber, isLive, player, mediaSourceUrl, cues]);

  const saveOnExit = () => {
    const duration = player.duration || 0;
    if (!id || isLive || duration <= 0 || lastPosition.current <= 0) return;
    const finished = lastPosition.current / duration >= 0.95;
    void saveProgress({ id, title: String(title ?? "CINEMAX"), cover: "", detailPath: String(detailPath ?? ""), isSeries: seasonNumber > 0, season: seasonNumber, episode: episodeNumber, position: finished ? duration : lastPosition.current, duration, percent: finished ? 100 : Math.round((lastPosition.current / duration) * 100) });
  };

  return <ScreenShell edges={["top", "bottom"]}><AppHeader title={String(title ?? "CINEMAX")} showBack /><View style={{ flex: 1, backgroundColor: "#000", justifyContent: "center" }}>{playback.isLoading ? <View style={{ alignItems: "center" }}><ActivityIndicator color={CINEMAX.red} size="large" /><Text style={{ color: CINEMAX.muted, marginTop: 12 }}>Finding the best stream…</Text><Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 5 }}>This can take a few seconds.</Text></View> : null}{playback.isError ? <View style={{ alignItems: "center", padding: 24 }}><Text style={{ color: CINEMAX.white, fontSize: 19, fontWeight: "800", textAlign: "center" }}>No video is available for this title.</Text><Text style={{ color: CINEMAX.muted, textAlign: "center", marginTop: 8 }}>MovieBox did not return a playable stream. Try a lower quality or retry later.</Text><Pressable onPress={() => void playback.refetch()} style={{ marginTop: 18, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 20, backgroundColor: CINEMAX.red }}><Text style={{ color: CINEMAX.white, fontWeight: "800" }}>Retry</Text></Pressable></View> : null}{streamUrl ? <View style={{ width: "100%", flex: 1, minHeight: 220, backgroundColor: "#000", position: "relative" }}><VideoView player={player} style={{ width: "100%", height: "100%" }} fullscreenOptions={{ enable: true, orientation: "landscape", autoExitOnRotate: true }} allowsPictureInPicture nativeControls contentFit="contain" />{!playerReady && !playerError ? <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.68)" }}><ActivityIndicator color={CINEMAX.red} size="large" /><Text style={{ color: CINEMAX.white, fontSize: 12, fontWeight: "800", marginTop: 10 }}>Loading video…</Text></View> : null}{playerError ? <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.76)", padding: 18 }}><ActivityIndicator color={CINEMAX.red} size="small" /><Text style={{ color: CINEMAX.white, fontSize: 12, fontWeight: "800", marginTop: 9, textAlign: "center" }}>The stream is taking longer than expected.</Text></View> : null}{caption ? <View style={{ position: "absolute", bottom: 22, left: 16, right: 16, alignItems: "center" }}><Text style={{ color: CINEMAX.white, backgroundColor: "rgba(0,0,0,0.78)", paddingHorizontal: 8, paddingVertical: 4, textAlign: "center", fontSize: 15, fontWeight: "700" }}>{caption}</Text></View> : null}</View> : null}{resume > 0 ? <Text style={{ color: CINEMAX.muted, textAlign: "center", fontSize: 11, marginTop: 9 }}>Resume point saved at {Math.floor(resume / 60)}:{String(Math.floor(resume % 60)).padStart(2, "0")}</Text> : null}{streams.length > 1 ? <View style={{ marginTop: 14, paddingHorizontal: 16 }}><Text style={{ color: CINEMAX.white, fontSize: 12, fontWeight: "800", marginBottom: 7 }}>Quality</Text><View style={{ flexDirection: "row", gap: 7, flexWrap: "wrap" }}>{streams.map((stream: MovieStream, index: number) => <Pressable key={stream.id} onPress={() => { saveOnExit(); setPlayerReady(false); setPlayerError(false); setSelectedStream(index); }} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: activeStreamIndex === index ? CINEMAX.red : CINEMAX.surface }}><Text style={{ color: CINEMAX.white, fontSize: 11, fontWeight: "800" }}>{stream.label || (stream.resolution ? `${stream.resolution}p` : `Stream ${index + 1}`)}</Text></Pressable>)}</View></View> : null}{subtitleList.length ? <View style={{ marginTop: 14, paddingHorizontal: 16 }}><Text style={{ color: CINEMAX.white, fontSize: 12, fontWeight: "800", marginBottom: 7 }}>Subtitles</Text><View style={{ flexDirection: "row", gap: 7, flexWrap: "wrap" }}><Pressable onPress={() => setSubtitleKey("")} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: !subtitleKey ? CINEMAX.red : CINEMAX.surface }}><Text style={{ color: CINEMAX.white, fontSize: 11, fontWeight: "800" }}>Off</Text></Pressable>{subtitleList.slice(0, 8).map((item: MovieSubtitle) => <Pressable key={item.url} onPress={() => setSubtitleKey(item.code || item.language)} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: subtitleKey === (item.code || item.language) ? CINEMAX.red : CINEMAX.surface }}><Text style={{ color: CINEMAX.white, fontSize: 11, fontWeight: "800" }}>{item.language}</Text></Pressable>)}</View><Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 7 }}>Provider subtitles are loaded through the same CDN-header proxy on web and rendered over the player.</Text></View> : null}<Pressable onPress={() => { saveOnExit(); router.back(); }} style={{ alignSelf: "center", marginTop: 22, paddingHorizontal: 18, paddingVertical: 11, borderRadius: 20, backgroundColor: CINEMAX.surface }}><Text style={{ color: CINEMAX.white, fontWeight: "800" }}>Back to details</Text></Pressable></View></ScreenShell>;
}
