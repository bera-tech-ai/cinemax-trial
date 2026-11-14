import { Href, useRouter } from "expo-router";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";

import {
  AppHeader,
  CategoryTile,
  Chip,
  CINEMAX,
  EmptyState,
  Hero,
  PosterRail,
  ScreenShell,
  SectionHeader,
  posterImages,
} from "@/components/cinemax";
import { titleToHero, titleToPoster } from "@/lib/moviebox";
import { trpc } from "@/lib/trpc";

export default function HomeScreen() {
  const router = useRouter();
  const homeQuery = trpc.moviebox.home.useQuery(undefined, { staleTime: 5 * 60 * 1000 });
  const openMovies = () => router.push("/movies" as Href);
  const openGenre = (genre: string) => router.push({ pathname: "/movies", params: { genre } });
  const openTitle = (item: { id?: string }) => item.id && router.push({ pathname: "/movie/[id]", params: { id: item.id } });
  const heroTitle = homeQuery.data?.hero[0] ?? homeQuery.data?.sections[0]?.items[0];
  const sections = homeQuery.data?.sections ?? [];
  const hero = heroTitle ? titleToHero(heroTitle) : { title: "CINEMAX", subtitle: "Loading your next favorite", image: posterImages[1] };

  return (
    <ScreenShell>
      <AppHeader />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }}>
        <Hero title={hero.title} subtitle={hero.subtitle} image={hero.image || posterImages[1]} onPress={() => heroTitle && openTitle({ id: heroTitle.id })} />
        {homeQuery.isLoading ? <View style={{ paddingTop: 18 }}><ActivityIndicator color={CINEMAX.red} /></View> : null}
        {homeQuery.isError ? <View style={{ margin: 16, padding: 14, borderRadius: 16, backgroundColor: "#2A0A0C" }}><Text style={{ color: CINEMAX.white, fontWeight: "800" }}>MovieBox is temporarily unavailable.</Text><Text style={{ color: "#FFB8BA", fontSize: 12, marginTop: 5 }}>Pull to refresh or try again shortly.</Text></View> : null}
        <SectionHeader title="Browse by genre" action="" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingHorizontal: 16 }}>
          <View style={{ width: 78 }}><CategoryTile label="Action" icon="local-fire-department" onPress={() => openGenre("Action")} /></View>
          <View style={{ width: 78 }}><CategoryTile label="Comedy" icon="sentiment-very-satisfied" color="#8F3DFF" onPress={() => openGenre("Comedy")} /></View>
          <View style={{ width: 78 }}><CategoryTile label="Drama" icon="theater-comedy" color="#1677FF" onPress={() => openGenre("Drama")} /></View>
          <View style={{ width: 78 }}><CategoryTile label="Sci-fi" icon="auto-awesome" color="#00A884" onPress={() => openGenre("Sci-Fi")} /></View>
          <View style={{ width: 78 }}><CategoryTile label="Anime" icon="animation" color="#FF6B35" onPress={() => openGenre("Anime")} /></View>
          <View style={{ width: 78 }}><CategoryTile label="Animation" icon="movie" color="#E91E63" onPress={() => openGenre("Animation")} /></View>
          <View style={{ width: 78 }}><CategoryTile label="Mystery" icon="help-outline" color="#795548" onPress={() => openGenre("Mystery")} /></View>
          <View style={{ width: 78 }}><CategoryTile label="Romance" icon="favorite" color="#EC407A" onPress={() => openGenre("Romance")} /></View>
          <View style={{ width: 78 }}><CategoryTile label="Crime" icon="gavel" color="#607D8B" onPress={() => openGenre("Crime")} /></View>
          <View style={{ width: 78 }}><CategoryTile label="Adventure" icon="explore" color="#4CAF50" onPress={() => openGenre("Adventure")} /></View>
          <View style={{ width: 78 }}><CategoryTile label="Fantasy" icon="auto-awesome" color="#673AB7" onPress={() => openGenre("Fantasy")} /></View>
        </ScrollView>
        {sections.map((section) => { const items = section.items.map(titleToPoster); return <View key={section.title} style={{ marginTop: 4 }}><SectionHeader title={section.title} action="See all" onPress={openMovies} /><PosterRail items={items} onPress={openTitle} /></View>; })}
        {!homeQuery.isLoading && !homeQuery.data && !homeQuery.isError ? <EmptyState title="No catalog yet" detail="MovieBox did not return any titles." /> : null}
        <View style={{ margin: 16, padding: 18, backgroundColor: CINEMAX.surface, borderRadius: 20 }}>
          <Text style={{ color: CINEMAX.red, fontSize: 11, fontWeight: "800", letterSpacing: 1.2 }}>CINEMAX PICKS</Text>
          <Text style={{ color: CINEMAX.white, fontSize: 20, fontWeight: "900", marginTop: 5 }}>Find your next obsession.</Text>
          <Text style={{ color: CINEMAX.muted, fontSize: 12, marginTop: 6 }}>Live catalog data from the same MovieBox provider used by Movie Room.</Text>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 14 }}>
            <Chip label="Movies" active onPress={openMovies} />
            <Chip label="TV Shows" onPress={() => router.push("/tv-shows" as Href)} />
          </View>
        </View>
      </ScrollView>
    </ScreenShell>
  );
}
