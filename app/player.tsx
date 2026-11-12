import { useLocalSearchParams, useRouter } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { ActivityIndicator, Pressable, Text, View } from "react-native";

import { AppHeader, CINEMAX, ScreenShell } from "@/components/cinemax";
import { trpc } from "@/lib/trpc";

export default function PlayerScreen() {
  const router = useRouter();
  const { subjectId, detailPath, title, season, episode, url } = useLocalSearchParams<{ subjectId?: string; detailPath?: string; title?: string; season?: string; episode?: string; url?: string }>();
  const playback = trpc.moviebox.playback.useQuery({ subjectId: String(subjectId ?? ""), detailPath: String(detailPath ?? ""), season: Number(season ?? 0), episode: Number(episode ?? 0) }, { enabled: Boolean(subjectId), retry: 1 });
  const streamUrl = String(url ?? "") || playback.data?.streams[playback.data.streams.length - 1]?.url || null;
  const player = useVideoPlayer(streamUrl, (instance) => { if (streamUrl) instance.play(); });
  return <ScreenShell edges={["top", "bottom"]}><AppHeader title={String(title ?? "CINEMAX")} showBack /><View style={{ flex: 1, backgroundColor: "#000", justifyContent: "center" }}>{playback.isLoading ? <View style={{ alignItems: "center" }}><ActivityIndicator color={CINEMAX.red} /><Text style={{ color: CINEMAX.muted, marginTop: 12 }}>Finding the best stream…</Text></View> : null}{playback.isError ? <View style={{ alignItems: "center", padding: 24 }}><Text style={{ color: CINEMAX.white, fontSize: 19, fontWeight: "800", textAlign: "center" }}>No video is available for this title.</Text><Text style={{ color: CINEMAX.muted, textAlign: "center", marginTop: 8 }}>MovieBox did not return a playable stream. Try again later.</Text></View> : null}{streamUrl ? <VideoView player={player} style={{ width: "100%", height: 240 }} fullscreenOptions={{ enable: true }} allowsPictureInPicture nativeControls /> : null}<Pressable onPress={() => router.back()} style={{ alignSelf: "center", marginTop: 22, paddingHorizontal: 18, paddingVertical: 11, borderRadius: 20, backgroundColor: CINEMAX.surface }}><Text style={{ color: CINEMAX.white, fontWeight: "800" }}>Back to details</Text></Pressable></View></ScreenShell>;
}
