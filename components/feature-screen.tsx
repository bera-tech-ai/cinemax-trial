import { Href, useLocalSearchParams, useRouter } from "expo-router";
import { ScrollView, View } from "react-native";
import { ScaledText as Text } from "@/components/scaled-text";

import { AppHeader, Chip, CINEMAX, EmptyState, ErrorState, Hero, PosterRail, ScreenShell, SectionHeader, SkeletonRail } from "@/components/cinemax";
import { titleToHero, titleToPoster } from "@/lib/moviebox";
import { useMovieHome } from "@/lib/moviebox-client";
import type { MovieTitle } from "@shared/moviebox";

function matchesGenre(title: MovieTitle, genre: string): boolean {
  return title.genre.toLowerCase().replace(/[^a-z0-9]/g, "").includes(genre.toLowerCase().replace(/[^a-z0-9]/g, ""));
}

export function FeatureScreen({ title, subtitle, route = "/movies", showHero = true }: { title: string; subtitle: string; route?: Href; showHero?: boolean }) {
  const router = useRouter();
  const { genre } = useLocalSearchParams<{ genre?: string }>();
  const query = useMovieHome({ staleTime: 5 * 60 * 1000 });
  const allTitles = query.data?.sections.flatMap((section) => section.items) ?? [];
  const uniqueTitles = [...new Map(allTitles.map((item) => [item.id, item])).values()];
  const filtered = genre ? uniqueTitles.filter((item) => matchesGenre(item, genre)) : uniqueTitles;
  const hero = filtered[0] ? titleToHero(filtered[0]) : null;
  const items = filtered.map(titleToPoster);
  const openTitle = (item: { id?: string }) => item.id && router.push({ pathname: "/movie/[id]", params: { id: item.id } });
  const openGenre = (value: string) => router.push({ pathname: route as never, params: { genre: value } });
  const genreOptions = ["Action", "Comedy", "Drama", "Horror", "Sci-Fi", "Thriller", "Anime", "Animation", "Mystery", "Romance", "Crime", "Adventure", "Fantasy"];

  return <ScreenShell><AppHeader title={genre ? `${genre} ${title}` : title} /><ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }}><Text style={{ color: CINEMAX.white, fontSize: 27, fontWeight: "900", paddingHorizontal: 16, paddingTop: 12 }}>{genre ? `${genre} picks` : title}</Text><Text style={{ color: CINEMAX.muted, fontSize: 13, lineHeight: 19, paddingHorizontal: 16, marginTop: 6 }}>{subtitle}</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingTop: 18 }}><Chip label="All" active={!genre} onPress={() => router.push(route)} />{genreOptions.map((value) => <Chip key={value} label={value} active={genre?.toLowerCase() === value.toLowerCase()} onPress={() => openGenre(value)} />)}</ScrollView>{showHero && !genre && hero ? <View style={{ marginTop: 20 }}><Hero title={hero.title} subtitle={hero.subtitle} image={hero.image} fallbackImage={hero.fallbackImage} onPress={() => filtered[0] && openTitle({ id: filtered[0].id })} /></View> : null}{query.isLoading ? <><SkeletonRail /><SkeletonRail /></> : null}{query.isError ? <ErrorState title="Catalogue unavailable" detail="Check your connection and try again." onRetry={() => void query.refetch()} /> : null}{items.length ? <><SectionHeader title={genre ? `${genre} catalog` : "All catalog"} action={`${items.length} titles`} /><PosterRail items={items} onPress={openTitle} /></> : null}{!query.isLoading && !items.length && !query.isError ? <EmptyState title={genre ? `No ${genre} titles found` : "No titles returned"} detail="Try another genre or check again in a moment." /> : null}</ScrollView></ScreenShell>;
}
