import { useEffect, useState } from "react";
import { Image, Pressable, ScrollView, TextInput, View } from "react-native";
import { ScaledText as Text } from "@/components/scaled-text";
import { useRouter } from "expo-router";

import { AppHeader, CINEMAX, Chip, EmptyState, Icon, ScreenShell, SectionHeader , SkeletonRows, ErrorState } from "@/components/cinemax";
import { listMusicFavorites, toggleMusicFavorite } from "@/lib/library";
import { trpc } from "@/lib/trpc";
import type { MusicTrack } from "@shared/content";

const genres = ["Afrobeats", "Gospel", "Amapiano", "Hip Hop", "R&B", "Bongo Flava", "Reggae", "Pop"];

export default function MusicScreen() {
  const router = useRouter();
  const [query, setQuery] = useState("Afrobeats");
  const [submitted, setSubmitted] = useState("Afrobeats");
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const result = trpc.music.search.useQuery({ keyword: submitted, page: 1 }, { staleTime: 5 * 60 * 1000 });
  const tracks = result.data ?? [];

  useEffect(() => { void listMusicFavorites().then((items) => setFavoriteIds(items.map((item) => item.id))); }, []);

  const toggleTrack = async (track: MusicTrack) => {
    const saved = await toggleMusicFavorite({ ...track, updatedAt: Date.now() });
    setFavoriteIds((current) => saved ? [...new Set([...current, track.id])] : current.filter((id) => id !== track.id));
  };

  return <ScreenShell><AppHeader title="Music" showBack /><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 35 }}><View style={{ margin: 16, paddingHorizontal: 14, borderRadius: 16, backgroundColor: CINEMAX.surfaceRaised, flexDirection: "row", alignItems: "center" }}><Icon name="search" size={20} color={CINEMAX.muted} /><TextInput value={query} onChangeText={setQuery} onSubmitEditing={() => setSubmitted(query)} placeholder="Search music and audio" placeholderTextColor={CINEMAX.muted} style={{ flex: 1, color: CINEMAX.white, paddingVertical: 14, paddingHorizontal: 10 }} /><Pressable onPress={() => setSubmitted(query)}><Text style={{ color: CINEMAX.red, fontWeight: "900" }}>GO</Text></Pressable></View><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>{genres.map((genre) => <Chip key={genre} label={genre} active={submitted === genre} onPress={() => { setQuery(genre); setSubmitted(genre); }} />)}</ScrollView>{result.isLoading ? <SkeletonRows count={3} /> : null}{result.isError ? <Text style={{ color: CINEMAX.muted, textAlign: "center", margin: 18 }}>Music is temporarily unavailable.</Text> : null}{!result.isLoading && !result.isError && !tracks.length ? <EmptyState icon="music-note" title="No tracks found" detail="Try another artist, genre, or country." /> : null}<SectionHeader title={`${submitted} music`} action={`${tracks.length} results`} />{tracks.map((track: MusicTrack) => <View key={track.id} style={{ marginHorizontal: 16, marginBottom: 12, padding: 10, borderRadius: 16, backgroundColor: CINEMAX.surface, flexDirection: "row", gap: 12 }}><Image source={{ uri: track.cover }} style={{ width: 70, height: 70, borderRadius: 13, backgroundColor: CINEMAX.surfaceRaised }} /><View style={{ flex: 1 }}><Text style={{ color: CINEMAX.white, fontSize: 15, fontWeight: "800" }} numberOfLines={2}>{track.title}</Text><Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 4 }}>{[track.artist, track.genre, track.country].filter(Boolean).join(" · ") || "Music"}</Text><View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}><Pressable onPress={() => router.push({ pathname: "/player", params: { title: track.title, subjectId: track.id, detailPath: track.detailPath } })} style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 15, backgroundColor: "#FFFFFF" }}><Icon name="play-arrow" size={15} color="#000000" /><Text style={{ color: CINEMAX.onAccent, fontSize: 11, fontWeight: "800" }}>Play</Text></Pressable><Pressable onPress={() => void toggleTrack(track)} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 15, backgroundColor: CINEMAX.surfaceRaised }}><Icon name={favoriteIds.includes(track.id) ? "favorite" : "favorite-border"} size={15} color={favoriteIds.includes(track.id) ? CINEMAX.red : CINEMAX.muted} /></Pressable></View></View></View>)}</ScrollView></ScreenShell>;
}
