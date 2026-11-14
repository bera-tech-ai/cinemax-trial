import { Href, useRouter } from "expo-router";
import { ScrollView, Text, View } from "react-native";

import { AppHeader, CategoryTile, Chip, PosterRail, ScreenShell, SectionHeader, posterImages } from "@/components/cinemax";

const discover = [
  { title: "Dune: Part Two", meta: "Adventure · 2024", image: posterImages[1] },
  { title: "The Wild Signal", meta: "Mystery · 2025", image: posterImages[3] },
  { title: "Midnight Run", meta: "Crime · 2024", image: posterImages[0] },
  { title: "Blue Static", meta: "Drama · 2025", image: posterImages[5] },
];

export default function ExploreScreen() {
  const router = useRouter();
  const openMovies = () => router.push("/movies" as Href);
  const openGenre = (genre: string) => router.push({ pathname: "/movies", params: { genre } });
  return (
    <ScreenShell>
      <AppHeader title="Explore" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }}>
        <Text style={{ color: "#FFFFFF", fontSize: 28, fontWeight: "900", paddingHorizontal: 16, marginTop: 10 }}>What are you in the mood for?</Text>
        <Text style={{ color: "#A7A7A7", fontSize: 13, paddingHorizontal: 16, marginTop: 6 }}>Browse the latest stories, series, and cinematic picks.</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingTop: 20 }}>
          <Chip label="Popular" active />
          <Chip label="Trending" />
          <Chip label="Top rated" />
          <Chip label="Latest" />
        </ScrollView>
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
        <SectionHeader title="Discover something new" action="See all" onPress={openMovies} />
        <PosterRail items={discover} onPress={openMovies} />
        <SectionHeader title="TV Shows" action="Browse" onPress={() => router.push("/tv-shows" as Href)} />
        <PosterRail items={discover.slice().reverse()} onPress={() => router.push("/tv-shows" as Href)} />
      </ScrollView>
    </ScreenShell>
  );
}
