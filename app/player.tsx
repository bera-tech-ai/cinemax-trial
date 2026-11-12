import { useLocalSearchParams, useRouter } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Platform, Pressable, Text, View } from "react-native";
import { AppHeader, CINEMAX, ScreenShell } from "@/components/cinemax";
import { getApiBaseUrl } from "@/constants/oauth";
import { listHistory, saveProgress } from "@/lib/library";
import { trpc } from "@/lib/trpc";

export default function PlayerScreen() {
  const router = useRouter();
  const { subjectId, detailPath, title, season, episode, url } = useLocalSearchParams<{ subjectId?: string; detailPath?: string; title?: string; season?: string; episode?: string; url?: string }>();
  const id = String(subjectId ?? "");
  const seasonNumber = Number(season ?? 0);
  const episodeNumber = Number(episode ?? 0);
  const directUrl = String(url ?? "");
  const playback = trpc.moviebox.playback.useQuery({ subjectId: id, detailPath: String(detailPath ?? ""), season: seasonNumber, episode: episodeNumber }, { enabled: Boolean(id) && !directUrl, retry: 1, staleTime: 0, refetchOnMount: "always" });
  const defaultStream = playback.data?.streams.reduce((best, stream) => {
    if (!best) return stream;
    const bestDistance = best.resolution > 0 ? Math.abs(best.resolution - 720) : 10000;
    const streamDistance = stream.resolution > 0 ? Math.abs(stream.resolution - 720) : 10000;
    return streamDistance < bestDistance ? stream : best;
  }, playback.data?.streams[0] ?? null);
  const streamUrl = directUrl || defaultStream?.url || null;
  const mediaSourceUrl = streamUrl && Platform.OS === "web" && (() => {
    try {
      const host = new URL(streamUrl).hostname;
      return /(^|\.)hakunaymatata\.com$/i.test(host);
    } catch {
      return false;
    }
  })()
    ? `${getApiBaseUrl()}/api/media-proxy?url=${encodeURIComponent(streamUrl)}`
    : streamUrl;
  const playerSource = mediaSourceUrl
    ? {
        uri: mediaSourceUrl,
        headers: mediaSourceUrl.startsWith("file:") || Platform.OS === "web"
          ? undefined
          : {
              Referer: "https://123movienow.cc/",
              Origin: "https://123movienow.cc",
              "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36",
            },
      }
    : { uri: "" };
  const [resume, setResume] = useState(0);
  const [subtitle, setSubtitle] = useState("");
  const subtitleList = useMemo(() => playback.data?.subtitles ?? [], [playback.data?.subtitles]);
  const player = useVideoPlayer(playerSource, (instance) => {
    instance.timeUpdateEventInterval = 5;
    if (mediaSourceUrl) instance.play();
  });

  useEffect(() => {
    let active = true;
    if (!id) return;
    void listHistory().then((items) => {
      const found = items.find((item) => item.id === id && item.season === seasonNumber && item.episode === episodeNumber);
      if (active && found) setResume(found.position);
    });
    return () => { active = false; };
  }, [id, seasonNumber, episodeNumber]);

  useEffect(() => {
    if (!mediaSourceUrl) return;
    const subscription = player.addListener("timeUpdate", ({ currentTime }) => {
      const duration = player.duration || 0;
      if (id && currentTime > 0) void saveProgress({ id, title: String(title ?? "CINEMAX"), cover: "", detailPath: String(detailPath ?? ""), isSeries: seasonNumber > 0, season: seasonNumber, episode: episodeNumber, position: currentTime, duration, percent: duration > 0 ? Math.round((currentTime / duration) * 100) : 0 });
    });
    return () => subscription.remove();
  }, [id, title, detailPath, seasonNumber, episodeNumber, player, mediaSourceUrl]);

  return <ScreenShell edges={["top", "bottom"]}><AppHeader title={String(title ?? "CINEMAX")} showBack /><View style={{ flex: 1, backgroundColor: "#000", justifyContent: "center" }}>{playback.isLoading ? <View style={{ alignItems: "center" }}><ActivityIndicator color={CINEMAX.red} /><Text style={{ color: CINEMAX.muted, marginTop: 12 }}>Finding the best stream…</Text></View> : null}{playback.isError ? <View style={{ alignItems: "center", padding: 24 }}><Text style={{ color: CINEMAX.white, fontSize: 19, fontWeight: "800", textAlign: "center" }}>No video is available for this title.</Text><Text style={{ color: CINEMAX.muted, textAlign: "center", marginTop: 8 }}>MovieBox did not return a playable stream. Try again later.</Text></View> : null}{streamUrl ? <VideoView player={player} style={{ width: "100%", height: 240 }} fullscreenOptions={{ enable: true }} allowsPictureInPicture nativeControls contentFit="contain" /> : null}{resume > 0 ? <Text style={{ color: CINEMAX.muted, textAlign: "center", fontSize: 11, marginTop: 9 }}>Resume point saved at {Math.floor(resume / 60)}:{String(Math.floor(resume % 60)).padStart(2, "0")}</Text> : null}{subtitleList.length ? <View style={{ marginTop: 14, paddingHorizontal: 16 }}><Text style={{ color: CINEMAX.white, fontSize: 12, fontWeight: "800", marginBottom: 7 }}>Subtitles available in provider</Text><View style={{ flexDirection: "row", gap: 7, flexWrap: "wrap" }}>{subtitleList.slice(0, 8).map((item) => <Pressable key={item.url} onPress={() => setSubtitle(item.language)} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: subtitle === item.language ? CINEMAX.red : CINEMAX.surface }}><Text style={{ color: CINEMAX.white, fontSize: 11, fontWeight: "800" }}>{item.language}</Text></Pressable>)}</View></View> : null}<Pressable onPress={() => router.back()} style={{ alignSelf: "center", marginTop: 22, paddingHorizontal: 18, paddingVertical: 11, borderRadius: 20, backgroundColor: CINEMAX.surface }}><Text style={{ color: CINEMAX.white, fontWeight: "800" }}>Back to details</Text></Pressable></View></ScreenShell>;
}
