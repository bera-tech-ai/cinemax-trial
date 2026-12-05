import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from "react-native";

import { AppHeader, Chip, CINEMAX, EmptyState, ScreenShell } from "@/components/cinemax";
import { trpc } from "@/lib/trpc";

export default function ShortsScreen() {
  const router = useRouter();
  const [kind, setKind] = useState<"latest" | "trending">("latest");
  const feed = trpc.shorts.feed.useQuery({ kind, page: 1, perPage: 8 }, { staleTime: 5 * 60 * 1000 });
  const items = feed.data ?? [];

  return (
    <ScreenShell>
      <AppHeader title="Shorts" showBack />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }}>
        <Text style={{ color: CINEMAX.white, fontSize: 24, fontWeight: "900", paddingHorizontal: 16, marginTop: 10 }}>Short dramas, quick hits</Text>
          <Text style={{ color: CINEMAX.muted, fontSize: 12, paddingHorizontal: 16, marginTop: 5, lineHeight: 18 }}>Vertical mini-series made for your phone — a full story in minutes per episode.</Text>
        <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingTop: 16 }}>
          <Chip label="Latest" active={kind === "latest"} onPress={() => setKind("latest")} />
          <Chip label="Trending" active={kind === "trending"} onPress={() => setKind("trending")} />
        </View>
        {feed.isLoading ? <ActivityIndicator color={CINEMAX.red} style={{ marginTop: 26 }} /> : null}
        {items.length ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, paddingHorizontal: 16, marginTop: 18 }}>
            {items.map((item) => (
              <Pressable key={item.id} onPress={() => router.push({ pathname: "/short/[id]", params: { id: item.id, title: item.title, cover: item.cover } })} style={({ pressed }) => [{ width: "47.5%" }, pressed && { opacity: 0.75 }]}>
                <Image source={{ uri: item.cover }} style={{ width: "100%", height: 210, borderRadius: 16, backgroundColor: CINEMAX.surfaceRaised }} />
                <Text style={{ color: CINEMAX.white, fontSize: 13, fontWeight: "800", marginTop: 8 }} numberOfLines={2}>{item.title}</Text>
                <Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 3 }}>{[item.episodesTotal ? `${item.episodesTotal} episodes` : "", item.score ? `★ ${item.score}` : ""].filter(Boolean).join(" · ") || "Short drama"}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {!feed.isLoading && !items.length ? (
          <View style={{ marginTop: 10 }}>
            <EmptyState icon="smart-display" title="Shorts are not available right now" detail="The shorts provider does not serve this region yet, so there is nothing to show. Movies, series and sports are unaffected." />
          </View>
        ) : null}
      </ScrollView>
    </ScreenShell>
  );
}
