import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from "react-native";

import { AppHeader, CINEMAX, Icon, PosterRail, ScreenShell, SectionHeader } from "@/components/cinemax";
import { titleToPoster } from "@/lib/moviebox";
import { trpc } from "@/lib/trpc";

export default function MovieDetailsScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const subjectId = String(id ?? "");
  const detailQuery = trpc.moviebox.detail.useQuery({ subjectId }, { enabled: Boolean(subjectId), staleTime: 5 * 60 * 1000 });
  const detail = detailQuery.data;
  return (
    <ScreenShell>
      <AppHeader title="Details" showBack action="more-vert" />
      {detailQuery.isLoading ? <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><ActivityIndicator color={CINEMAX.red} /></View> : null}
      {detailQuery.isError ? <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}><Text style={{ color: CINEMAX.white, fontSize: 19, fontWeight: "800", textAlign: "center" }}>This title could not be loaded.</Text><Text style={{ color: CINEMAX.muted, textAlign: "center", marginTop: 8 }}>The provider may have removed it or is temporarily unavailable.</Text></View> : null}
      {detail ? <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }}>
        <Image source={{ uri: detail.backdrop || detail.cover }} style={{ width: "100%", height: 310, backgroundColor: CINEMAX.surface }} />
        <View style={{ padding: 18 }}>
          <Text style={{ color: CINEMAX.white, fontSize: 28, fontWeight: "900" }}>{detail.title}</Text>
          <Text style={{ color: CINEMAX.muted, fontSize: 13, marginTop: 7 }}>{[detail.year, detail.genre, detail.rating ? `★ ${detail.rating}` : "", detail.duration].filter(Boolean).join(" · ")}</Text>
          <Text style={{ color: CINEMAX.white, fontSize: 14, lineHeight: 22, marginTop: 16 }}>{detail.description || "No synopsis is available for this title."}</Text>
          <View style={{ flexDirection: "row", gap: 10, marginTop: 18 }}>
            <Pressable onPress={() => router.push({ pathname: "/player", params: { subjectId: detail.id, detailPath: detail.detailPath, title: detail.title, season: String(detail.seasons[0]?.season ?? (detail.isSeries ? 1 : 0)), episode: String(detail.isSeries ? 1 : 0) } })} style={({ pressed }) => [{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 13, borderRadius: 22, backgroundColor: CINEMAX.red }, pressed && { opacity: 0.72 }]}><Icon name="play-arrow" size={19} /><Text style={{ color: CINEMAX.white, fontWeight: "800" }}>Watch now</Text></Pressable>
            <Pressable style={({ pressed }) => [{ width: 48, alignItems: "center", justifyContent: "center", borderRadius: 22, backgroundColor: CINEMAX.surfaceRaised }, pressed && { opacity: 0.72 }]}><Icon name="add" size={22} /></Pressable>
            <Pressable style={({ pressed }) => [{ width: 48, alignItems: "center", justifyContent: "center", borderRadius: 22, backgroundColor: CINEMAX.surfaceRaised }, pressed && { opacity: 0.72 }]}><Icon name="download" size={20} /></Pressable>
          </View>
        </View>
        {detail.seasons.length ? <View style={{ paddingHorizontal: 18 }}><Text style={{ color: CINEMAX.white, fontSize: 17, fontWeight: "800" }}>Episodes</Text><Text style={{ color: CINEMAX.muted, fontSize: 12, marginTop: 5 }}>{detail.seasons.map((season) => `Season ${season.season} · ${season.maxEpisode} episodes`).join("  ·  ")}</Text></View> : null}
        {detail.related.length ? <><SectionHeader title="You may also like" action="" /><PosterRail items={detail.related.map(titleToPoster)} onPress={(item) => item.id && router.push({ pathname: "/movie/[id]", params: { id: item.id } })} /></> : null}
      </ScrollView> : null}
    </ScreenShell>
  );
}
