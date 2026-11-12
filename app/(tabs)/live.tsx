import { Href, useRouter } from "expo-router";
import { Image, Pressable, ScrollView, Text, View } from "react-native";

import { AppHeader, CINEMAX, Icon, ScreenShell, SectionHeader, posterImages } from "@/components/cinemax";

const liveItems = [
  { label: "Live TV", detail: "Channels and live events", icon: "live-tv" as const, route: "/live-tv" as Href, image: posterImages[3] },
  { label: "Football & Sports", detail: "Matches, leagues, and highlights", icon: "sports-soccer" as const, route: "/sports" as Href, image: posterImages[1] },
  { label: "Music", detail: "Playlists for every mood", icon: "headphones" as const, route: "/music" as Href, image: posterImages[5] },
  { label: "News", detail: "The latest stories", icon: "public" as const, route: "/news" as Href, image: posterImages[2] },
];

export default function LiveScreen() {
  const router = useRouter();
  return (
    <ScreenShell>
      <AppHeader title="Live" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }}>
        <View style={{ marginHorizontal: 16, marginTop: 8, borderRadius: 22, overflow: "hidden", backgroundColor: CINEMAX.surface }}>
          <Image source={{ uri: posterImages[3] }} style={{ width: "100%", height: 190 }} />
          <View style={{ padding: 16 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: CINEMAX.red }} /><Text style={{ color: CINEMAX.red, fontSize: 11, fontWeight: "900", letterSpacing: 1 }}>LIVE NOW</Text></View>
            <Text style={{ color: CINEMAX.white, fontSize: 21, fontWeight: "900", marginTop: 8 }}>Stay in the moment.</Text>
            <Text style={{ color: CINEMAX.muted, fontSize: 12, marginTop: 4 }}>Live channels, sports, music, and breaking stories.</Text>
          </View>
        </View>
        <SectionHeader title="Watch live" action="" />
        {liveItems.map((item) => (
          <Pressable key={item.label} onPress={() => router.push(item.route)} style={({ pressed }) => [{ marginHorizontal: 16, marginBottom: 12, padding: 12, borderRadius: 18, backgroundColor: CINEMAX.surface, flexDirection: "row", alignItems: "center", gap: 12 }, pressed && { opacity: 0.72 }]}>
            <Image source={{ uri: item.image }} style={{ width: 74, height: 74, borderRadius: 14 }} />
            <View style={{ flex: 1 }}><Text style={{ color: CINEMAX.white, fontSize: 15, fontWeight: "800" }}>{item.label}</Text><Text style={{ color: CINEMAX.muted, fontSize: 12, marginTop: 5 }}>{item.detail}</Text></View>
            <Icon name={item.icon} size={23} color={CINEMAX.red} />
          </Pressable>
        ))}
      </ScrollView>
    </ScreenShell>
  );
}
