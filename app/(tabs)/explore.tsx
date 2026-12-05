import { Href, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";

import { AppHeader, CINEMAX, CategoryTile, Chip, PosterRail, ScreenShell, SectionHeader } from "@/components/cinemax";
import { titleToPoster } from "@/lib/moviebox";
import { useMovieHome, useMovieTrending } from "@/lib/moviebox-client";
import type { MovieTitle } from "@shared/moviebox";

type ExploreMode = "popular" | "trending" | "top" | "latest";

const MODES: { key: ExploreMode; label: string }[] = [
  { key: "popular", label: "Popular" },
  { key: "trending", label: "Trending" },
  { key: "top", label: "Top rated" },
  { key: "latest", label: "Latest" },
];

export default function ExploreScreen() {
  const router = useRouter();
  const [mode, setMode] = useState<ExploreMode>("popular");
  const home = useMovieHome();
  const trending = useMovieTrending({ page: 1, perPage: 30 }, { enabled: mode === "trending" });
  const openMovies = () => router.push("/movies" as Href);
  const openGenre = (genre: string) => router.push({ pathname: "/movies", params: { genre } });
  const openTitle = (id?: string) => { if (id) router.push({ pathname: "/movie/[id]", params: { id } }); };

  const allTitles = useMemo(() => {
    const seen = new Set<string>();
    const titles: MovieTitle[] = [];
    for (const title of [...(home.data?.hero ?? []), ...(home.data?.sections ?? []).flatMap((section) => section.items)]) {
      if (!title.id || seen.has(title.id)) continue;
      seen.add(title.id);
      titles.push(title);
    }
    return titles;
  }, [home.data]);

  const railTitles = useMemo(() => {
    if (mode === "trending") return trending.data ?? [];
    if (mode === "top") return [...allTitles].sort((a, b) => (Number.parseFloat(b.rating) || 0) - (Number.parseFloat(a.rating) || 0)).slice(0, 20);
    if (mode === "latest") return [...allTitles].sort((a, b) => (Number.parseInt(b.year, 10) || 0) - (Number.parseInt(a.year, 10) || 0)).slice(0, 20);
    return allTitles.slice(0, 20);
  }, [mode, allTitles, trending.data]);

  const railLoading = mode === "trending" ? trending.isLoading : home.isLoading;
  const railError = mode === "trending" ? trending.isError : home.isError;
  const activeLabel = MODES.find((item) => item.key === mode)?.label ?? "Popular";

  return (
    <ScreenShell>
      <AppHeader title="Explore" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }}>
        <Text style={{ color: CINEMAX.white, fontSize: 28, fontWeight: "900", paddingHorizontal: 16, marginTop: 10 }}>What are you in the mood for?</Text>
        <Text style={{ color: CINEMAX.muted, fontSize: 13, paddingHorizontal: 16, marginTop: 6 }}>Browse the latest stories, series, and cinematic picks.</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingTop: 20 }}>
          {MODES.map((item) => (
            <Chip key={item.key} label={item.label} active={mode === item.key} onPress={() => setMode(item.key)} />
          ))}
        </ScrollView>
        <SectionHeader title={activeLabel} action="See all" onPress={openMovies} />
        {railLoading ? <ActivityIndicator color={CINEMAX.red} style={{ marginVertical: 24 }} /> : null}
        {!railLoading && railError ? <Text style={{ color: CINEMAX.muted, fontSize: 12, paddingHorizontal: 16, lineHeight: 18 }}>Cinemax could not load this list right now. Pull back later or check your connection.</Text> : null}
        {!railLoading && !railError && railTitles.length ? (
          <PosterRail items={railTitles.map(titleToPoster)} onPress={(item) => openTitle(item.id)} />
        ) : null}
        {!railLoading && !railError && !railTitles.length ? <Text style={{ color: CINEMAX.muted, fontSize: 12, paddingHorizontal: 16 }}>No titles to show here yet.</Text> : null}
        <SectionHeader title="More ways to watch" action="" />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, paddingHorizontal: 16 }}>
          <CategoryTile label="Shorts" icon="smart-display" color="#FF6B35" onPress={() => router.push("/shorts" as Href)} />
          <CategoryTile label="Categories" icon="grid-view" color="#1677FF" onPress={() => router.push("/categories" as Href)} />
        </View>
        <SectionHeader title="Genres" action="See all" onPress={openMovies} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, paddingHorizontal: 16 }}>
          <CategoryTile label="Action" icon="local-fire-department" onPress={() => openGenre("Action")} />
          <CategoryTile label="Comedy" icon="sentiment-very-satisfied" color="#8F3DFF" onPress={() => openGenre("Comedy")} />
          <CategoryTile label="Drama" icon="theater-comedy" color="#1677FF" onPress={() => openGenre("Drama")} />
          <CategoryTile label="Horror" icon="visibility-off" color="#DD237B" onPress={() => openGenre("Horror")} />
          <CategoryTile label="Sci-fi" icon="auto-awesome" color="#00A884" onPress={() => openGenre("Sci-Fi")} />
          <CategoryTile label="Thriller" icon="bolt" color="#D99116" onPress={() => openGenre("Thriller")} />
          <CategoryTile label="Anime" icon="animation" color="#FF6B35" onPress={() => openGenre("Anime")} />
          <CategoryTile label="Animation" icon="movie" color="#E91E63" onPress={() => openGenre("Animation")} />
          <CategoryTile label="Mystery" icon="help-outline" color="#795548" onPress={() => openGenre("Mystery")} />
          <CategoryTile label="Romance" icon="favorite" color="#EC407A" onPress={() => openGenre("Romance")} />
          <CategoryTile label="Crime" icon="gavel" color="#607D8B" onPress={() => openGenre("Crime")} />
          <CategoryTile label="Adventure" icon="explore" color="#4CAF50" onPress={() => openGenre("Adventure")} />
          <CategoryTile label="Fantasy" icon="auto-awesome" color="#673AB7" onPress={() => openGenre("Fantasy")} />
        </View>
        <SectionHeader title="TV Shows" action="Browse" onPress={() => router.push("/tv-shows" as Href)} />
        {allTitles.filter((title) => title.isSeries).length ? (
          <PosterRail items={allTitles.filter((title) => title.isSeries).slice(0, 12).map(titleToPoster)} onPress={(item) => openTitle(item.id)} />
        ) : (
          <Text style={{ color: CINEMAX.muted, fontSize: 12, paddingHorizontal: 16 }}>Series from the catalog will appear here.</Text>
        )}
      </ScrollView>
    </ScreenShell>
  );
}
