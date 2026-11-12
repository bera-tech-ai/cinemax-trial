import { Href, useRouter } from "expo-router";
import { ScrollView, Text, View } from "react-native";

import { AppHeader, Chip, CINEMAX, Hero, PosterRail, ScreenShell, SectionHeader, posterImages } from "@/components/cinemax";

const fallbackItems = [
  { title: "Redline", meta: "Action · 2025", image: posterImages[0] },
  { title: "Signals", meta: "Sci-fi · 2024", image: posterImages[1] },
  { title: "After Midnight", meta: "Thriller · 2025", image: posterImages[2] },
  { title: "Blue Static", meta: "Drama · 2024", image: posterImages[3] },
];

export function FeatureScreen({ title, subtitle, route = "/movies", showHero = true }: { title: string; subtitle: string; route?: Href; showHero?: boolean }) {
  const router = useRouter();
  return (
    <ScreenShell>
      <AppHeader title={title} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }}>
        <Text style={{ color: CINEMAX.white, fontSize: 27, fontWeight: "900", paddingHorizontal: 16, paddingTop: 12 }}>{title}</Text>
        <Text style={{ color: CINEMAX.muted, fontSize: 13, lineHeight: 19, paddingHorizontal: 16, marginTop: 6 }}>{subtitle}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingTop: 18 }}>
          <Chip label="Popular" active />
          <Chip label="Trending" />
          <Chip label="Top rated" />
          <Chip label="Latest" />
        </ScrollView>
        {showHero ? (
          <View style={{ marginTop: 20 }}>
            <Hero title="Featured tonight" subtitle="A Cinemax pick" image={posterImages[4]} onPress={() => router.push("/movie/featured" as Href)} />
          </View>
        ) : null}
        <SectionHeader title="Popular right now" action="See all" />
        <PosterRail items={fallbackItems} onPress={() => router.push(route)} />
        <SectionHeader title="More to explore" action="See all" />
        <PosterRail items={fallbackItems.slice().reverse()} onPress={() => router.push(route)} />
      </ScrollView>
    </ScreenShell>
  );
}
