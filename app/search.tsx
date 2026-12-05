import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, ScrollView, Text, TextInput, useWindowDimensions, View } from "react-native";

import { AppHeader, CINEMAX, EmptyState, PosterCard, PosterRail, ScreenShell, SectionHeader } from "@/components/cinemax";
import { titleToPoster } from "@/lib/moviebox";
import { fetchMovieSearch, useMovieHome, useMovieTrending } from "@/lib/moviebox-client";
import type { MovieTitle } from "@shared/moviebox";

const PAGE_SIZE = 30;

export default function SearchScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MovieTitle[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [searching, setSearching] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef(0);

  const keyword = query.trim();
  const browsing = keyword.length < 2;

  const home = useMovieHome({ enabled: browsing, staleTime: 60_000 });
  const trending = useMovieTrending({ page: 1, perPage: 20 }, { enabled: browsing, staleTime: 60_000 });

  useEffect(() => {
    if (browsing) return;
    const id = ++requestId.current;
    setSearching(true);
    setError("");
    const timer = setTimeout(() => {
      fetchMovieSearch({ keyword, page: 1, perPage: PAGE_SIZE })
        .then((items) => {
          if (requestId.current !== id) return;
          setResults(items);
          setPage(1);
          setHasMore(items.length > 0);
          setSearching(false);
        })
        .catch(() => {
          if (requestId.current !== id) return;
          setResults([]);
          setHasMore(false);
          setError("Search is temporarily unavailable.");
          setSearching(false);
        });
    }, 400);
    return () => clearTimeout(timer);
  }, [keyword, browsing]);

  const loadMore = () => {
    if (browsing || loadingMore || searching || !hasMore) return;
    const id = requestId.current;
    const nextPage = page + 1;
    setLoadingMore(true);
    fetchMovieSearch({ keyword, page: nextPage, perPage: PAGE_SIZE })
      .then((items) => {
        if (requestId.current !== id) return;
        setResults((current) => {
          const seen = new Set(current.map((item) => item.id));
          return [...current, ...items.filter((item) => !seen.has(item.id))];
        });
        setPage(nextPage);
        setHasMore(items.length > 0);
        setLoadingMore(false);
      })
      .catch(() => setLoadingMore(false));
  };

  const openTitle = (id?: string) => id && router.push({ pathname: "/movie/[id]", params: { id } });
  const columnWidth = Math.floor((width - 32 - 16) / 3);

  const searchBox = (
    <View style={{ margin: 16, marginBottom: 4, paddingHorizontal: 16, backgroundColor: CINEMAX.surfaceRaised, borderRadius: 18, flexDirection: "row", alignItems: "center" }}>
      <TextInput value={query} onChangeText={setQuery} autoFocus placeholder="Search movies and series" placeholderTextColor={CINEMAX.muted} style={{ flex: 1, color: CINEMAX.white, paddingVertical: 15, fontSize: 14 }} />
      {keyword.length >= 2 ? <Text style={{ color: CINEMAX.muted, fontSize: 12 }}>Live</Text> : null}
    </View>
  );

  if (browsing) {
    return (
      <ScreenShell>
        <AppHeader title="Search" showBack action="search" />
        <ScrollView contentContainerStyle={{ paddingBottom: 30 }} keyboardShouldPersistTaps="handled">
          {searchBox}
          {home.isLoading ? <ActivityIndicator color={CINEMAX.red} style={{ marginTop: 20 }} /> : null}
          {trending.data?.length ? (
            <>
              <SectionHeader title="Trending now" action="" />
              <PosterRail items={trending.data.map(titleToPoster)} onPress={(item) => openTitle(item.id)} />
            </>
          ) : null}
          {(home.data?.sections ?? []).map((section) => (
            <View key={section.title}>
              <SectionHeader title={section.title} action="" />
              <PosterRail items={section.items.map(titleToPoster)} onPress={(item) => openTitle(item.id)} />
            </View>
          ))}
          {!home.isLoading && !trending.data?.length && !home.data?.sections.length ? (
            <EmptyState icon="search" title="Start exploring" detail="Type a title above, or check back in a moment while the catalogue loads." />
          ) : null}
        </ScrollView>
      </ScreenShell>
    );
  }

  return (
    <ScreenShell>
      <AppHeader title="Search" showBack action="search" />
      {searchBox}
      {searching ? <ActivityIndicator color={CINEMAX.red} style={{ marginTop: 24 }} /> : null}
      {error ? <Text style={{ color: "#FFB8BA", textAlign: "center", margin: 18 }}>{error}</Text> : null}
      {!searching && !error && !results.length ? <EmptyState icon="search" title="No results" detail="Try a different title or keyword." /> : null}
      {results.length ? (
        <FlatList
          data={results}
          keyExtractor={(item) => item.id}
          numColumns={3}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 30 }}
          columnWrapperStyle={{ gap: 8, marginBottom: 14 }}
          renderItem={({ item }) => {
            const poster = titleToPoster(item);
            return <PosterCard title={poster.title} meta={poster.meta} image={poster.image} width={columnWidth} onPress={() => openTitle(poster.id)} />;
          }}
          onEndReached={loadMore}
          onEndReachedThreshold={0.6}
          ListFooterComponent={loadingMore ? <ActivityIndicator color={CINEMAX.red} style={{ marginVertical: 16 }} /> : hasMore ? null : <Text style={{ color: CINEMAX.muted, fontSize: 11, textAlign: "center", marginTop: 6 }}>{results.length} result{results.length === 1 ? "" : "s"} — that's everything for “{keyword}”.</Text>}
        />
      ) : null}
    </ScreenShell>
  );
}
