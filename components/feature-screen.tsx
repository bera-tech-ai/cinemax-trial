import { Href, useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";

import { AppHeader, Chip, CINEMAX, EmptyState, Hero, PosterRail, ScreenShell, SectionHeader, posterImages } from "@/components/cinemax";
import { titleToHero, titleToPoster } from "@/lib/moviebox";
import { trpc } from "@/lib/trpc";
import type { MovieTitle } from "@shared/moviebox";

function matchesGenre(title: MovieTitle, genre: string): boolean {
  return title.genre.toLowerCase().replace(/[^a-z0-9]/g, "").includes(genre.toLowerCase().replace(/[^a-z0-9]/g, ""));
}

export function FeatureScreen({ title, subtitle, route = "/movies", showHero = true }: { title: string; subtitle: string; route?: Href; showHero?: boolean }) {
  const router = useRouter();
  const { genre } = useLocalSearchParams<{ genre?: string }>();
  const query = trpc.moviebox.home.useQuery(undefined, { staleTime: 5 * 60 * 1000 });
  const allTitles = query.data?.sections.flatMap((section) => section.items) ?? [];
  const uniqueTitles = [...new Map(allTitles.map((item) => [item.id, item])).values()];
  const filtered = genre ? uniqueTitles.filter((item) => matchesGenre(item, genre)) : uniqueTitles;
  const hero = filtered[0] ? titleToHero(filtered[0]) : null;
  const items = filtered.map(titleToPoster);
  const openTitle = (item: { id?: string }) => item.id && router.push({ pathname: "/movie/[id]", params: { id: item.id } });
  const openGenre = (value: string) => router.push({ pathname: "/movies", params: { genre: value } });
  const genreOptions = ["Action", "Comedy", "Drama", "Horror", "Sci-Fi", "Thriller", "Anime", "Animation", "Mystery", "Romance", "Crime", "Adventure", "Fantasy"];

  return <ScreenShell><AppHeader title={genre ? `${genre} ${title}` : title} /><ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }}><Text style={{ color: CINEMAX.white, fontSize: 27, fontWeight: "900", paddingHorizontal: 16, paddingTop: 12 }}>{genre ? `${genre} picks` : title}</Text><Text style={{ color: CINEMAX.muted, fontSize: 13, lineHeight: 19, paddingHorizontal: 16, marginTop: 6 }}>{subtitle}</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingTop: 18 }}><Chip label="All" active={!genre} onPress={() => router.push(route)} />{genreOptions.map((value) => <Chip key={value} label={value} active={genre?.toLowerCase() === value.toLowerCase()} onPress={() => openGenre(value)} />)}</ScrollView>{showHero && !genre ? <View style={{ marginTop: 20 }}><Hero title={hero?.title || "Featured tonight"} subtitle={hero?.subtitle || "Live from MovieBox"} image={hero?.image || posterImages[4]} onPress={() => filtered[0] && openTitle({ id: filtered[0].id })} /></View> : null}{query.isLoading ? <View style={{ paddingTop: 24 }}><ActivityIndicator color={CINEMAX.red} /></View> : null}{query.isError ? <View style={{ margin: 16, padding: 14, borderRadius: 16, backgroundColor: "#2A0A0C" }}><Text style={{ color: CINEMAX.white, fontWeight: "800" }}>The live catalog could not be loaded.</Text><Text style={{ color: "#FFB8BA", fontSize: 12, marginTop: 5 }}>Try again in a moment.</Text></View> : null}{items.length ? <><SectionHeader title={genre ? `${genre} catalog` : "All catalog"} action={`${items.length} titles`} /><PosterRail items={items} onPress={openTitle} /></> : null}{!query.isLoading && !items.length && !query.isError ? <EmptyState title={genre ? `No ${genre} titles found` : "No titles returned"} detail="Try another genre or check again in a moment." /> : null}<View style={{ paddingHorizontal: 16, paddingTop: 18 }}><Chip label="Open provider route" onPress={() => router.push(route)} /></View></ScrollView></ScreenShell>;
}
