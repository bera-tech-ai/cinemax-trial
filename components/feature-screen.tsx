import { Href, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import { ScaledText as Text } from "@/components/scaled-text";

import { AppHeader, Chip, CINEMAX, EmptyState, ErrorState, Hero, PosterGrid, ScreenShell, SectionHeader, SkeletonGrid } from "@/components/cinemax";
import { CATALOG_PAGE_SIZE, catalogTitles, GENRE_OPTIONS, paginateCatalog } from "@/lib/catalog";
import { titleToHero, titleToPoster } from "@/lib/moviebox";
import { useMovieHome } from "@/lib/moviebox-client";
import { getActiveProfile, subscribeProfile } from "@/lib/profiles";

/**
 * Genre / Movies / TV Shows catalog. This was the screen in Bera's
 * 2026-12-11 screenshot: a sideways horizontal rail showing ~3.5 posters
 * with empty black space below. It is now a vertical 3-column poster
 * grid — titles + year + rating under each poster, scrolling top to
 * bottom, loading the next batch on scroll or via "Load more".
 * The home feed is the only catalog source, so paging is client-side
 * over the real filtered total (30 titles per batch).
 */
export function FeatureScreen({ title, subtitle, route = "/movies", showHero = true }: { title: string; subtitle: string; route?: Href; showHero?: boolean }) {
  const router = useRouter();
  const { genre } = useLocalSearchParams<{ genre?: string }>();
  const query = useMovieHome({ staleTime: 5 * 60 * 1000 });
  const [kids, setKids] = useState(false);
  useEffect(() => {
    void getActiveProfile().then((profile) => setKids(profile.kids)).catch(() => undefined);
    return subscribeProfile((profile) => setKids(profile.kids));
  }, []);
  const filtered = useMemo(
    () => catalogTitles(query.data?.sections ?? [], { genre, kids }),
    [query.data?.sections, genre, kids],
  );
  const hero = filtered[0] ? titleToHero(filtered[0]) : null;
  const [visibleCount, setVisibleCount] = useState(CATALOG_PAGE_SIZE);
  useEffect(() => { setVisibleCount(CATALOG_PAGE_SIZE); }, [genre, kids]);
  const { visible, hasMore, total } = paginateCatalog(filtered, visibleCount);
  const items = visible.map(titleToPoster);
  const openTitle = (item: { id?: string }) => item.id && router.push({ pathname: "/movie/[id]", params: { id: item.id } });
  const openGenre = (value: string) => router.push({ pathname: route as never, params: { genre: value } });

  return (
    <ScreenShell>
      <AppHeader title={genre ? `${genre} ${title}` : title} />
      <PosterGrid
        items={items}
        onPress={openTitle}
        hasMore={hasMore}
        onLoadMore={() => setVisibleCount((current) => current + CATALOG_PAGE_SIZE)}
        endLabel={total > 0 ? `Showing all ${total} title${total === 1 ? "" : "s"}` : undefined}
        ListHeaderComponent={
          <View style={{ marginHorizontal: -16 }}>
            <Text style={{ color: CINEMAX.white, fontSize: 27, fontWeight: "900", paddingHorizontal: 16, paddingTop: 12 }}>{genre ? `${genre} picks` : title}</Text>
            <Text style={{ color: CINEMAX.muted, fontSize: 13, lineHeight: 19, paddingHorizontal: 16, marginTop: 6 }}>{subtitle}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingTop: 18 }}>
              <Chip label="All" active={!genre} onPress={() => router.push(route)} />
              {GENRE_OPTIONS.map((value) => <Chip key={value} label={value} active={genre?.toLowerCase() === value.toLowerCase()} onPress={() => openGenre(value)} />)}
            </ScrollView>
            {showHero && !genre && hero ? <View style={{ marginTop: 20 }}><Hero title={hero.title} subtitle={hero.subtitle} image={hero.image} fallbackImage={hero.fallbackImage} onPress={() => filtered[0] && openTitle({ id: filtered[0].id })} /></View> : null}
            <SectionHeader title={genre ? `${genre} catalog` : "All catalog"} action={total ? `${total} titles` : ""} />
          </View>
        }
        ListEmptyComponent={
          query.isLoading ? <SkeletonGrid count={9} /> :
          query.isError ? <ErrorState title="Catalogue unavailable" detail="Check your connection and try again." onRetry={() => void query.refetch()} /> :
          <EmptyState title={genre ? `No ${genre} titles found` : "No titles returned"} detail="Try another genre or check again in a moment." />
        }
      />
    </ScreenShell>
  );
}
