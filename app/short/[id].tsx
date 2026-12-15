import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Image, Pressable, ScrollView, View } from "react-native";
import { ScaledText as Text } from "@/components/scaled-text";

import { AppHeader, CINEMAX, EmptyState, Icon, ScreenShell, SkeletonRows } from "@/components/cinemax";
import { isDownloadableStream, startEpisodeDownload } from "@/lib/downloads";
import { fetchDownloadPlayback } from "@/lib/moviebox-client";
import type { ShortEpisode } from "@shared/moviebox";
import { trpc } from "@/lib/trpc";

function ShortDownloadPanel({ shortTitle, cover, episode, onClose }: { shortTitle: string; cover: string; episode: ShortEpisode; onClose: () => void }) {
  const [status, setStatus] = useState("Preparing…");
  const [started, setStarted] = useState(false);
  const begin = async () => {
    if (started) return;
    setStarted(true);
    try {
      let url = episode.videoUrl;
      let quality = "Original";
      let subtitles: { language: string; code: string; url: string }[] = [];
      if (!url || !isDownloadableStream({ url })) {
        const playback = await fetchDownloadPlayback({ subjectId: episode.subjectId, detailPath: "", season: episode.season, episode: episode.number });
        const stream = playback.streams.filter((item) => isDownloadableStream(item)).sort((a, b) => b.resolution - a.resolution)[0];
        if (!stream) { setStatus("This episode is playback-only (no MP4 file to save)."); return; }
        url = stream.url;
        quality = stream.label || "MP4";
        subtitles = playback.subtitles;
      }
      const record = await startEpisodeDownload({
        subjectId: episode.subjectId,
        detailPath: "",
        title: shortTitle,
        seriesTitle: shortTitle,
        episodeTitle: `Episode ${episode.number}`,
        cover,
        quality,
        season: episode.season,
        episode: episode.number,
        url,
        subtitles,
        includeExtras: true,
        onProgress: (percent) => setStatus(`Downloading ${percent}%`),
      });
      if (record.status === "completed") setStatus("Saved — find it in Downloads");
      else if (record.status === "downloading") setStatus("Downloading in background — check Downloads");
      else if (record.status === "queued") setStatus("Queued — check Downloads");
      else if (record.status === "paused") setStatus("Paused — resume from Downloads");
      else setStatus(record.error || "Download failed");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Download failed");
    }
  };
  return (
    <View style={{ marginTop: 10, padding: 14, borderRadius: 16, backgroundColor: CINEMAX.surfaceRaised, borderWidth: 1, borderColor: CINEMAX.border }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Text style={{ color: CINEMAX.white, fontWeight: "900", flex: 1 }}>Download Episode {episode.number}</Text>
        <Pressable onPress={onClose} hitSlop={10}><Icon name="close" size={20} color={CINEMAX.muted} /></Pressable>
      </View>
      <Text style={{ color: CINEMAX.muted, fontSize: 12, marginTop: 5 }}>Saved into Downloads under “{shortTitle}”, in episode order, with subtitles when available.</Text>
      <Pressable disabled={started && !status.includes("failed") && !status.includes("playback-only")} onPress={() => void begin()} style={{ marginTop: 12, paddingVertical: 12, borderRadius: 18, alignItems: "center", backgroundColor: "#FFFFFF" }}>
        <Text style={{ color: "#000000", fontWeight: "900" }}>{started ? status : "Start download"}</Text>
      </Pressable>
    </View>
  );
}

export default function ShortDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; title?: string; cover?: string }>();
  const subjectId = String(params.id ?? "");
  const info = trpc.shorts.info.useQuery({ subjectId }, { enabled: Boolean(subjectId), staleTime: 5 * 60 * 1000 });
  const episodes = trpc.shorts.episodes.useQuery({ subjectId }, { enabled: Boolean(subjectId), staleTime: 5 * 60 * 1000 });
  const list = episodes.data ?? [];
  const title = info.data?.title || String(params.title ?? "Short");
  const cover = info.data?.cover || String(params.cover ?? "");
  const [downloadEpisode, setDownloadEpisode] = useState<ShortEpisode | null>(null);

  const play = (episode: (typeof list)[number]) => {
    if (episode.videoUrl) {
      router.push({ pathname: "/player", params: { url: episode.videoUrl, title: `${title} — Episode ${episode.number}` } });
    } else {
      router.push({ pathname: "/player", params: { subjectId: episode.subjectId, detailPath: "", title, season: String(episode.season), episode: String(episode.number) } });
    }
  };

  return (
    <ScreenShell>
      <AppHeader title="Short" showBack />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }}>
        {cover ? <Image source={{ uri: cover }} style={{ width: "100%", height: 300, backgroundColor: CINEMAX.surface }} /> : null}
        <View style={{ padding: 16 }}>
          <Text style={{ color: CINEMAX.white, fontSize: 24, fontWeight: "900" }}>{title}</Text>
          {info.data?.tags.length ? <Text style={{ color: CINEMAX.muted, fontSize: 12, fontWeight: "700", marginTop: 6 }}>{info.data.tags.join(" · ")}</Text> : null}
          {info.data?.description ? <Text style={{ color: CINEMAX.muted, fontSize: 13, lineHeight: 20, marginTop: 10 }}>{info.data.description}</Text> : null}
          <Text style={{ color: CINEMAX.white, fontSize: 16, fontWeight: "900", marginTop: 20 }}>Episodes {list.length ? `· ${list.length}` : ""}</Text>
          {episodes.isLoading ? <SkeletonRows count={3} /> : null}
          {list.map((episode) => (
            <View key={episode.id}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 10, padding: 11, borderRadius: 15, backgroundColor: CINEMAX.surface }}>
                <Pressable onPress={() => play(episode)} style={{ flexDirection: "row", alignItems: "center", gap: 12, flex: 1 }}>
                  {episode.cover ? <Image source={{ uri: episode.cover }} style={{ width: 52, height: 70, borderRadius: 10, backgroundColor: CINEMAX.surfaceRaised }} /> : <View style={{ width: 52, height: 70, borderRadius: 10, backgroundColor: CINEMAX.surfaceRaised, alignItems: "center", justifyContent: "center" }}><Icon name="play-arrow" size={22} color={CINEMAX.muted} /></View>}
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: CINEMAX.muted, fontSize: 10, fontWeight: "800" }}>EPISODE {episode.number}</Text>
                    <Text style={{ color: CINEMAX.white, fontSize: 13, fontWeight: "800", marginTop: 3 }} numberOfLines={1}>{episode.title}</Text>
                  </View>
                </Pressable>
                <Pressable onPress={() => setDownloadEpisode(downloadEpisode?.id === episode.id ? null : episode)} hitSlop={8} style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: CINEMAX.surfaceRaised, alignItems: "center", justifyContent: "center" }}>
                  <Icon name="download" size={19} color={CINEMAX.white} />
                </Pressable>
                <Pressable onPress={() => play(episode)} hitSlop={8}>
                  <Icon name="play-circle-filled" size={26} color={CINEMAX.red} />
                </Pressable>
              </View>
              {downloadEpisode?.id === episode.id ? <ShortDownloadPanel shortTitle={title} cover={cover} episode={episode} onClose={() => setDownloadEpisode(null)} /> : null}
            </View>
          ))}
          {!episodes.isLoading && !list.length ? <EmptyState icon="smart-display" title="No episodes available" detail="This short has no playable episodes listed right now." /> : null}
        </View>
      </ScrollView>
    </ScreenShell>
  );
}
