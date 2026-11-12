import { useLocalSearchParams, useRouter } from "expo-router";
import { Image, Pressable, ScrollView, Text, View } from "react-native";

import { AppHeader, CINEMAX, Icon, PosterRail, ScreenShell, SectionHeader, posterImages } from "@/components/cinemax";

export default function MovieDetailsScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const title = id === "the-last-frame" ? "The Last Frame" : "Featured story";
  return (
    <ScreenShell>
      <AppHeader title="Details" showBack action="more-vert" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }}>
        <Image source={{ uri: posterImages[1] }} style={{ width: "100%", height: 310 }} />
        <View style={{ padding: 18 }}>
          <Text style={{ color: CINEMAX.white, fontSize: 28, fontWeight: "900" }}>{title}</Text>
          <Text style={{ color: CINEMAX.muted, fontSize: 13, marginTop: 7 }}>Action · Thriller · 2025 · 2h 14m</Text>
          <Text style={{ color: CINEMAX.white, fontSize: 14, lineHeight: 22, marginTop: 16 }}>A final transmission changes everything, sending one crew into a race against time before the last frame is lost forever.</Text>
          <View style={{ flexDirection: "row", gap: 10, marginTop: 18 }}>
            <Pressable onPress={() => router.push("/player" as never)} style={({ pressed }) => [{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 13, borderRadius: 22, backgroundColor: CINEMAX.red }, pressed && { opacity: 0.72 }]}><Icon name="play-arrow" size={19} /><Text style={{ color: CINEMAX.white, fontWeight: "800" }}>Watch now</Text></Pressable>
            <Pressable style={({ pressed }) => [{ width: 48, alignItems: "center", justifyContent: "center", borderRadius: 22, backgroundColor: CINEMAX.surfaceRaised }, pressed && { opacity: 0.72 }]}><Icon name="add" size={22} /></Pressable>
            <Pressable style={({ pressed }) => [{ width: 48, alignItems: "center", justifyContent: "center", borderRadius: 22, backgroundColor: CINEMAX.surfaceRaised }, pressed && { opacity: 0.72 }]}><Icon name="download" size={20} /></Pressable>
          </View>
        </View>
        <SectionHeader title="You may also like" action="" />
        <PosterRail items={[{ title: "Redline", meta: "8.8 ★", image: posterImages[0] }, { title: "Signals", meta: "7.9 ★", image: posterImages[3] }, { title: "Blue Static", meta: "8.1 ★", image: posterImages[5] }]} />
      </ScrollView>
    </ScreenShell>
  );
}
