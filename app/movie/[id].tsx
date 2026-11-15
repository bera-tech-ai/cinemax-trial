import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from "react-native";

import { AppHeader, CINEMAX, Icon, PosterRail, ScreenShell, SectionHeader, posterImages } from "@/components/cinemax";
import { isDownloadableStream, startEpisodeDownload } from "@/lib/downloads";
import { titleToPoster } from "@/lib/moviebox";
import { isFavorite, toggleFavorite } from "@/lib/library";
import type { MovieDetail } from "@shared/moviebox";
import { trpc } from "@/lib/trpc";

function qualityLabel(stream: { label: string; resolution: number; size: number }): string {
  const resolution = stream.resolution ? `${stream.resolution}p` : "";
  const size = stream.size > 0 ? `${(stream.size / 1024 / 1024 / 1024).toFixed(1)} GB` : "";
  return [stream.label || resolution || "Stream", size].filter(Boolean).join(" · ");
}

function episodeFor(detail: MovieDetail, season: number, number: number) {
  const episodes = detail.episodes[String(season)] ?? [];
  return episodes.find((episode) => episode.number === number) ?? { number, title: `Episode ${number}`, image: detail.backdrop || detail.cover, overview: "", minutes: 0, rating: "" };
}

function DownloadPanel({ detail, season, episode, onClose }: { detail: MovieDetail; season: number; episode: number; onClose: () => void }) {
  const [includeExtras, setIncludeExtras] = useState(true);
  const [selectedQuality, setSelectedQuality] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const playback = trpc.moviebox.playback.useQuery({ subjectId: detail.id, detailPath: detail.detailPath, season, episode }, { retry: 2, staleTime: 0, refetchOnMount: "always" });
  const downloadableStreams = playback.data?.streams.filter((stream) => isDownloadableStream(stream)) ?? [];
  const selectedStream = downloadableStreams.find((stream) => stream.id === selectedQuality) ?? downloadableStreams[0] ?? null;
  const episodeName = episodeFor(detail, season, episode).title || `Episode ${episode}`;
  const begin = async () => {
    if (!selectedStream) return;
    setStatus("Preparing download…");
    try {
      const record = await startEpisodeDownload({ subjectId: detail.id, detailPath: detail.detailPath, title: detail.title, seriesTitle: season > 0 ? detail.title : undefined, episodeTitle: season > 0 ? episodeName : undefined, cover: detail.cover, quality: selectedStream.label, season, episode, url: selectedStream.url, subtitles: includeExtras ? playback.data?.subtitles ?? [] : [], includeExtras, onProgress: (percent) => setStatus(`Downloading ${percent}%`) });
      if (record.status === "completed") setStatus(includeExtras && playback.data?.subtitles.length ? "Saved with subtitles" : "Download complete");
      else if (record.status === "downloading") setStatus("Downloading in background — check Downloads");
      else if (record.status === "queued") setStatus("Queued in episode order — check Downloads");
      else if (record.status === "paused") setStatus("Paused — resume from Downloads");
      else setStatus(record.error || "Download failed");
    } catch (error) { setStatus(error instanceof Error ? error.message : "Download failed"); }
  };
  return <View style={{ marginTop: 14, padding: 16, borderRadius: 20, backgroundColor: CINEMAX.surfaceRaised, borderWidth: 1, borderColor: CINEMAX.border }}><View style={{ flexDirection: "row", alignItems: "center" }}><View style={{ flex: 1 }}><Text style={{ color: CINEMAX.white, fontSize: 16, fontWeight: "900" }}>Download {season > 0 ? `S${season}E${episode}` : "movie"}</Text><Text style={{ color: CINEMAX.muted, fontSize: 12, marginTop: 4 }}>Choose a quality and save it for offline viewing.</Text></View><Pressable onPress={onClose} hitSlop={10}><Icon name="close" size={22} color={CINEMAX.muted} /></Pressable></View>{playback.isLoading ? <ActivityIndicator color={CINEMAX.red} style={{ marginVertical: 20 }} /> : null}{playback.isError ? <Text style={{ color: "#FFB8BA", marginTop: 16 }}>No downloadable file is available for this episode.</Text> : null}{downloadableStreams.map((stream) => <Pressable key={stream.id} onPress={() => setSelectedQuality(stream.id)} style={{ marginTop: 10, padding: 12, borderRadius: 13, backgroundColor: (selectedQuality === stream.id || (!selectedQuality && stream.id === downloadableStreams[0]?.id)) ? CINEMAX.red : CINEMAX.surface, flexDirection: "row", alignItems: "center" }}><View style={{ flex: 1 }}><Text style={{ color: CINEMAX.white, fontWeight: "800" }}>{qualityLabel(stream)}</Text><Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 3 }}>{stream.format || "MP4"}</Text></View><Icon name={(selectedQuality === stream.id || (!selectedQuality && stream.id === downloadableStreams[0]?.id)) ? "check-circle" : "radio-button-unchecked"} size={21} /></Pressable>)}{playback.data && downloadableStreams.length ? <><View style={{ flexDirection: "row", gap: 8, marginTop: 14 }}><Pressable onPress={() => setIncludeExtras(false)} style={{ flex: 1, padding: 11, borderRadius: 13, backgroundColor: !includeExtras ? CINEMAX.red : CINEMAX.surface }}><Text style={{ color: CINEMAX.white, fontSize: 12, textAlign: "center", fontWeight: "800" }}>Video only</Text></Pressable><Pressable onPress={() => setIncludeExtras(true)} style={{ flex: 1, padding: 11, borderRadius: 13, backgroundColor: includeExtras ? CINEMAX.red : CINEMAX.surface }}><Text style={{ color: CINEMAX.white, fontSize: 12, textAlign: "center", fontWeight: "800" }}>Video + subtitles</Text></Pressable></View><Pressable disabled={!selectedStream || ["Preparing", "Queued", "Downloading"].some((label) => status.includes(label))} onPress={() => void begin()} style={{ marginTop: 14, paddingVertical: 13, borderRadius: 22, alignItems: "center", backgroundColor: selectedStream ? CINEMAX.red : CINEMAX.border }}><Text style={{ color: CINEMAX.white, fontWeight: "900" }}>{status || "Start download"}</Text></Pressable></> : null}</View>;
}

function EpisodeCard({ detail, season, episode, selected, onSelect, onWatch, onDownload }: { detail: MovieDetail; season: number; episode: ReturnType<typeof episodeFor>; selected: boolean; onSelect: () => void; onWatch: () => void; onDownload: () => void }) {
  return <View style={{ marginTop: 10, padding: 10, borderRadius: 17, backgroundColor: selected ? "#241012" : CINEMAX.surface, borderWidth: selected ? 1 : 0, borderColor: CINEMAX.red, flexDirection: "row", gap: 10 }}><Pressable onPress={onSelect} style={{ width: 28, height: 28, borderRadius: 9, backgroundColor: selected ? CINEMAX.red : CINEMAX.surfaceRaised, alignItems: "center", justifyContent: "center", marginTop: 4 }}><Icon name={selected ? "check" : "add"} size={18} color={CINEMAX.white} /></Pressable><Image source={{ uri: episode.image || detail.backdrop || detail.cover || posterImages[0] }} style={{ width: 92, height: 66, borderRadius: 11, backgroundColor: CINEMAX.surfaceRaised }} /><View style={{ flex: 1 }}><Text style={{ color: CINEMAX.red, fontSize: 10, fontWeight: "900" }}>EPISODE {episode.number}{episode.rating ? `  ·  ★ ${episode.rating}` : ""}</Text><Text style={{ color: CINEMAX.white, fontSize: 14, fontWeight: "800", marginTop: 3 }} numberOfLines={1}>{episode.title || `Episode ${episode.number}`}</Text><Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 3 }} numberOfLines={1}>{[episode.minutes ? `${episode.minutes} min` : "", episode.overview].filter(Boolean).join(" · ") || "Ready to watch"}</Text><View style={{ flexDirection: "row", gap: 7, marginTop: 7 }}><Pressable onPress={onWatch} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 15, backgroundColor: CINEMAX.red }}><Text style={{ color: CINEMAX.white, fontSize: 11, fontWeight: "800" }}>Watch</Text></Pressable><Pressable onPress={onDownload} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 15, backgroundColor: CINEMAX.surfaceRaised }}><Text style={{ color: CINEMAX.white, fontSize: 11, fontWeight: "800" }}>Quality</Text></Pressable></View></View></View>;
}

export default function MovieDetailsScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const subjectId = String(id ?? "");
  const detailQuery = trpc.moviebox.detail.useQuery({ subjectId }, { enabled: Boolean(subjectId), staleTime: 5 * 60 * 1000 });
  const utils = trpc.useUtils();
  const detail = detailQuery.data;
  const [seasonIndex, setSeasonIndex] = useState(0);
  const [episodeNumber, setEpisodeNumber] = useState(1);
  const [downloadEpisode, setDownloadEpisode] = useState<{ season: number; episode: number } | null>(null);
  const [selectedEpisodes, setSelectedEpisodes] = useState<number[]>([]);
  const [bulkStatus, setBulkStatus] = useState("");
  const [favorite, setFavorite] = useState(false);
  useEffect(() => { if (detail?.id) void isFavorite(detail.id).then(setFavorite); }, [detail?.id]);
  const season = detail?.seasons[seasonIndex]?.season ?? 0;
  const maxEpisode = detail?.seasons[seasonIndex]?.maxEpisode ?? (detail?.isSeries ? 1 : 0);
  const episodes = useMemo(() => detail ? Array.from({ length: maxEpisode }, (_, index) => episodeFor(detail, season, index + 1)) : [], [detail, maxEpisode, season]);
  const allSelected = episodes.length > 0 && selectedEpisodes.length === episodes.length;
  const toggleEpisode = (number: number) => setSelectedEpisodes((current) => current.includes(number) ? current.filter((item) => item !== number) : [...current, number]);
  const play = (episode: number) => router.push({ pathname: "/player", params: { subjectId: detail?.id, detailPath: detail?.detailPath, title: detail?.title, season: String(season), episode: String(episode) } });
  const downloadSelected = async () => {
    if (!detail || !selectedEpisodes.length) return;
    setBulkStatus(`Preparing ${selectedEpisodes.length} episode${selectedEpisodes.length === 1 ? "" : "s"}…`);
    let queued = 0;
    try {
      const orderedEpisodes = [...selectedEpisodes].sort((left, right) => left - right);
      for (const number of orderedEpisodes) {
        const playback = await utils.moviebox.playback.fetch({ subjectId: detail.id, detailPath: detail.detailPath, season, episode: number });
        const stream = playback.streams.find((item) => isDownloadableStream(item));
        if (stream) {
          const item = episodeFor(detail, season, number);
          await startEpisodeDownload({ subjectId: detail.id, detailPath: detail.detailPath, title: detail.title, seriesTitle: detail.title, episodeTitle: item.title || `Episode ${number}`, cover: item.image || detail.cover, quality: stream.label, season, episode: number, url: stream.url, subtitles: playback.subtitles, includeExtras: true });
          queued += 1;
        }
        setBulkStatus(`Queued ${queued}/${orderedEpisodes.length} · preparing episode ${number}`);
      }
      setBulkStatus(queued ? `${queued} episode${queued === 1 ? "" : "s"} queued in order — check Downloads for progress` : "No MP4 downloads available for the selected episodes");
    } catch (error) { setBulkStatus(error instanceof Error ? error.message : "Bulk download failed"); }
  };
  return <ScreenShell><AppHeader title="Details" showBack action="more-vert" />{detailQuery.isLoading ? <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><ActivityIndicator color={CINEMAX.red} /></View> : null}{detailQuery.isError ? <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}><Text style={{ color: CINEMAX.white, fontSize: 19, fontWeight: "800", textAlign: "center" }}>This title could not be loaded.</Text><Text style={{ color: CINEMAX.muted, textAlign: "center", marginTop: 8 }}>The provider may have removed it or is temporarily unavailable.</Text></View> : null}{detail ? <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }}><Image source={{ uri: detail.backdrop || detail.cover }} style={{ width: "100%", height: 270, backgroundColor: CINEMAX.surface }} /><View style={{ padding: 18 }}><Text style={{ color: CINEMAX.white, fontSize: 28, fontWeight: "900" }}>{detail.title}</Text><Text style={{ color: CINEMAX.muted, fontSize: 13, marginTop: 7 }}>{[detail.year, detail.genre, detail.rating ? `★ ${detail.rating}` : "", detail.duration].filter(Boolean).join(" · ")}</Text><View style={{ flexDirection: "row", gap: 10, marginTop: 16 }}><Pressable onPress={() => play(detail.isSeries ? episodeNumber : 0)} style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 13, borderRadius: 22, backgroundColor: CINEMAX.red }}><Icon name="play-arrow" size={19} /><Text style={{ color: CINEMAX.white, fontWeight: "800" }}>Watch now</Text></Pressable><Pressable onPress={() => { void toggleFavorite({ id: detail.id, title: detail.title, cover: detail.cover, backdrop: detail.backdrop, detailPath: detail.detailPath, isSeries: detail.isSeries, year: detail.year, rating: detail.rating, updatedAt: Date.now() }).then(setFavorite); }} style={{ width: 48, alignItems: "center", justifyContent: "center", borderRadius: 22, backgroundColor: CINEMAX.surfaceRaised }}><Icon name={favorite ? "favorite" : "favorite-border"} size={20} color={favorite ? CINEMAX.red : CINEMAX.white} /></Pressable></View>{detail.seasons.length ? <View style={{ marginTop: 18, padding: 14, borderRadius: 20, backgroundColor: CINEMAX.surfaceRaised, borderWidth: 1, borderColor: CINEMAX.border }}><View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}><View style={{ width: 38, height: 38, borderRadius: 14, backgroundColor: CINEMAX.red, alignItems: "center", justifyContent: "center" }}><Icon name="download" size={20} color={CINEMAX.white} /></View><View style={{ flex: 1 }}><Text style={{ color: CINEMAX.white, fontWeight: "900", fontSize: 15 }}>Quick Download</Text><Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 3 }}>{selectedEpisodes.length ? `${selectedEpisodes.length} selected` : "Pick episodes below or select the whole season"}</Text></View><Pressable onPress={() => setSelectedEpisodes(allSelected ? [] : episodes.map((episode) => episode.number))} style={{ paddingHorizontal: 11, paddingVertical: 8, borderRadius: 16, backgroundColor: allSelected ? CINEMAX.red : CINEMAX.surface }}><Text style={{ color: CINEMAX.white, fontSize: 11, fontWeight: "900" }}>{allSelected ? "Clear all" : "Select all"}</Text></Pressable></View><Pressable disabled={!selectedEpisodes.length || Boolean(bulkStatus.includes("Preparing"))} onPress={() => void downloadSelected()} style={{ marginTop: 12, paddingVertical: 12, borderRadius: 18, alignItems: "center", backgroundColor: selectedEpisodes.length ? CINEMAX.red : CINEMAX.border }}><Text style={{ color: CINEMAX.white, fontWeight: "900" }}>{bulkStatus || (selectedEpisodes.length ? `Download ${selectedEpisodes.length} selected` : "Select episodes to download")}</Text></Pressable></View> : null}<Text style={{ color: CINEMAX.white, fontSize: 14, lineHeight: 22, marginTop: 16 }}>{detail.description || "No synopsis is available for this title."}</Text>{detail.seasons.length ? <View style={{ marginTop: 24 }}><SectionHeader title="Episodes" action={`${maxEpisode} available`} /><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 0 }}>{detail.seasons.map((item, index) => <Pressable key={item.season} onPress={() => { setSeasonIndex(index); setEpisodeNumber(1); setDownloadEpisode(null); }} style={{ paddingHorizontal: 15, paddingVertical: 10, borderRadius: 18, backgroundColor: seasonIndex === index ? CINEMAX.red : CINEMAX.surface }}><Text style={{ color: CINEMAX.white, fontWeight: "800", fontSize: 12 }}>Season {item.season}</Text><Text style={{ color: seasonIndex === index ? "#FFD7D8" : CINEMAX.muted, fontSize: 10, marginTop: 3 }}>{item.maxEpisode} episodes</Text></Pressable>)}</ScrollView><View style={{ marginTop: 4 }}>{episodes.map((episode) => <EpisodeCard key={`${season}-${episode.number}`} detail={detail} season={season} episode={episode} selected={selectedEpisodes.includes(episode.number)} onSelect={() => toggleEpisode(episode.number)} onWatch={() => { setEpisodeNumber(episode.number); play(episode.number); }} onDownload={() => { setEpisodeNumber(episode.number); setDownloadEpisode({ season, episode: episode.number }); }} />)}{downloadEpisode ? <DownloadPanel detail={detail} season={downloadEpisode.season} episode={downloadEpisode.episode} onClose={() => setDownloadEpisode(null)} /> : null}</View></View> : null}</View>{detail.related.length ? <><SectionHeader title="You may also like" action="" /><PosterRail items={detail.related.map(titleToPoster)} onPress={(item) => item.id && router.push({ pathname: "/movie/[id]", params: { id: item.id } })} /></> : null}</ScrollView> : null}</ScreenShell>;
}
