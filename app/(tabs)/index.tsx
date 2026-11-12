import { Href, useRouter } from "expo-router";
import { ScrollView, Text, View } from "react-native";

import {
  AppHeader,
  CategoryTile,
  Chip,
  CINEMAX,
  Hero,
  PosterRail,
  ScreenShell,
  SectionHeader,
  posterImages,
} from "@/components/cinemax";

const trending = [
  { title: "The Last Frame", meta: "Action · 2024", image: posterImages[0] },
  { title: "Neon Horizon", meta: "Sci-fi · 2025", image: posterImages[1] },
  { title: "The Quiet House", meta: "Drama · 2024", image: posterImages[2] },
  { title: "After Midnight", meta: "Thriller · 2025", image: posterImages[3] },
];

const popular = [
  { title: "Redline", meta: "8.8 ★", image: posterImages[4] },
  { title: "City of Ghosts", meta: "8.4 ★", image: posterImages[5] },
  { title: "The Long Way Home", meta: "8.1 ★", image: posterImages[2] },
  { title: "Signals", meta: "7.9 ★", image: posterImages[1] },
];

export default function HomeScreen() {
  const router = useRouter();
  const openMovies = () => router.push("/movies" as Href);
  return (
    <ScreenShell>
      <AppHeader />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }}>
        <Hero
          title="The Last Frame"
          subtitle="Action · Thriller · 2025"
          image={posterImages[1]}
          onPress={() => router.push({ pathname: "/movie/[id]", params: { id: "the-last-frame" } })}
        />
        <SectionHeader title="Trending now" action="See all" onPress={openMovies} />
        <PosterRail items={trending} onPress={openMovies} />
        <SectionHeader title="Browse by genre" action="" />
        <View style={{ flexDirection: "row", gap: 12, paddingHorizontal: 16 }}>
          <CategoryTile label="Action" icon="local-fire-department" onPress={openMovies} />
          <CategoryTile label="Comedy" icon="sentiment-very-satisfied" color="#8F3DFF" onPress={openMovies} />
          <CategoryTile label="Drama" icon="theater-comedy" color="#1677FF" onPress={openMovies} />
          <CategoryTile label="Sci-fi" icon="auto-awesome" color="#00A884" onPress={openMovies} />
        </View>
        <SectionHeader title="Popular movies" action="See all" onPress={openMovies} />
        <PosterRail items={popular} onPress={openMovies} />
        <View style={{ margin: 16, padding: 18, backgroundColor: CINEMAX.surface, borderRadius: 20 }}>
          <Text style={{ color: CINEMAX.red, fontSize: 11, fontWeight: "800", letterSpacing: 1.2 }}>CINEMAX PICKS</Text>
          <Text style={{ color: CINEMAX.white, fontSize: 20, fontWeight: "900", marginTop: 5 }}>Find your next obsession.</Text>
          <Text style={{ color: CINEMAX.muted, fontSize: 12, marginTop: 6 }}>A faster way to watch, discover, and save the stories you love.</Text>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 14 }}>
            <Chip label="Movies" active onPress={openMovies} />
            <Chip label="TV Shows" onPress={() => router.push("/tv-shows" as Href)} />
          </View>
        </View>
      </ScrollView>
    </ScreenShell>
  );
}
