import { Href, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import { ScaledText as Text } from "@/components/scaled-text";

import { AppHeader, CINEMAX, CategoryTile, Chip, PosterGrid, PosterRail, ScreenShell, SectionHeader, SkeletonGrid, ErrorState } from "@/components/cinemax";
import { GENRE_OPTIONS } from "@/lib/catalog";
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

const GRID_BATCH = 18;

const GENRE_ICONS: Record<string, "local-fire-department" | "sentiment-very-satisfied" | "theater-comedy" | "visibility-off" | "auto-awesome" | "bolt" | "animation" | "movie" | "help-outline" | "favorite" | "gavel" | "explore"> = {
  Action: "local-fire-department",
  Comedy: "sentiment-very-satisfied",
  Drama: "theater-comedy",
  Horror: "visibility-off",
  "Sci-Fi": "auto-awesome",
  Thriller: "bolt",
  Anime: "animation",
  Animation: "movie",
  Mystery: "help-outline",
  Romance: "favorite",
  Crime: "gavel",
  Adventure: "explore",
  Fantasy: "auto-awesome",
};

/**
 * Browse screen. Its main Popular / Trending / Top rated / Latest list
 * used to be a sideways horizontal rail showing ~3.5 posters; it is now
 * the same vertical 3-column poster grid as the genre catalogs, batched
 * 18 at a time with "Load more". The genre tiles and the TV Shows strip
 * below stay as they are: they are navigation / a preview whose "Browse"
 * action lands on the TV Shows grid.
 */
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
  const [visibleCount, setVisibleCount] = useState(GRID_BATCH);
  const visibleTitles = railTitles.slice(0, visibleCount);
  const hasMore = railTitles.length > visibleCount;

  return (
    <ScreenShell>
      <AppHeader title="Explore" />
      <PosterGrid
        items={visibleTitles.map(titleToPoster)}
        onPress={(item) => openTitle(item.id)}
        hasMore={hasMore}
        onLoadMore={() => setVisibleCount((current) => current + GRID_BATCH)}
        endLabel={railTitles.length ? `Showing all ${railTitles.length} titles` : undefined}
        ListHeaderComponent={
          <View style={{ marginHorizontal: -16 }}>
            <Text style={{ color: CINEMAX.white, fontSize: 28, fontWeight: "900", paddingHorizontal: 16, marginTop: 10 }}>What are you in the mood for?</Text>
            <Text style={{ color: CINEMAX.muted, fontSize: 13, paddingHorizontal: 16, marginTop: 6 }}>Browse the latest stories, series, and cinematic picks.</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingTop: 20 }}>
              {MODES.map((item) => (
                <Chip key={item.key} label={item.label} active={mode === item.key} onPress={() => { setMode(item.key); setVisibleCount(GRID_BATCH); }} />
              ))}
            </ScrollView>
            <SectionHeader title={activeLabel} action="See all" onPress={openMovies} />
          </View>
        }
        ListEmptyComponent={
          railLoading ? <SkeletonGrid count={9} /> :
          railError ? <ErrorState title="List unavailable" detail="Check your connection and try again." onRetry={() => { void home.refetch(); void trending.refetch(); }} /> :
          <Text style={{ color: CINEMAX.muted, fontSize: 12, paddingHorizontal: 16 }}>No titles to show here yet.</Text>
        }
        ListFooterComponent={
          <View style={{ marginHorizontal: -16 }}>
            <SectionHeader title="More ways to watch" action="" />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, paddingHorizontal: 16 }}>
              <CategoryTile label="Shorts" icon="smart-display" onPress={() => router.push("/shorts" as Href)} />
              <CategoryTile label="Categories" icon="grid-view" onPress={() => router.push("/categories" as Href)} />
            </View>
            <SectionHeader title="Genres" action="See all" onPress={openMovies} />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, paddingHorizontal: 16 }}>
              {GENRE_OPTIONS.map((genre) => (
                <CategoryTile key={genre} label={genre} icon={GENRE_ICONS[genre]} onPress={() => openGenre(genre)} />
              ))}
            </View>
            <SectionHeader title="TV Shows" action="Browse" onPress={() => router.push("/tv-shows" as Href)} />
            {allTitles.filter((title) => title.isSeries).length ? (
              <PosterRail items={allTitles.filter((title) => title.isSeries).slice(0, 12).map(titleToPoster)} onPress={(item) => openTitle(item.id)} />
            ) : (
              <Text style={{ color: CINEMAX.muted, fontSize: 12, paddingHorizontal: 16 }}>Series from the catalog will appear here.</Text>
            )}
          </View>
        }
      />
    </ScreenShell>
  );
}
