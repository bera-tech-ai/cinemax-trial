import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";

import { AppHeader, CINEMAX, EmptyState, Icon, ScreenShell } from "@/components/cinemax";
import { trpc } from "@/lib/trpc";

export default function SportsEventScreen() {
  const router = useRouter();
  const { link, title } = useLocalSearchParams<{ link?: string; title?: string }>();
  const query = trpc.sports.channels.useQuery({ link: String(link ?? "") }, { enabled: Boolean(link) });
  return <ScreenShell><AppHeader title={String(title ?? "Sports event")} showBack /><ScrollView contentContainerStyle={{ paddingBottom: 30 }}><Text style={{ color: CINEMAX.white, fontSize: 23, fontWeight: "900", paddingHorizontal: 16, paddingTop: 14 }}>{String(title ?? "Live channels")}</Text><Text style={{ color: CINEMAX.muted, fontSize: 13, paddingHorizontal: 16, marginTop: 6 }}>Choose a live feed from the original event-channel service.</Text>{query.isLoading ? <ActivityIndicator color={CINEMAX.red} style={{ marginTop: 25 }} /> : null}{query.isError ? <Text style={{ color: "#FFB8BA", textAlign: "center", margin: 20 }}>No live channel list is available for this event.</Text> : null}{query.data?.map((channel) => <Pressable key={`${channel.name}-${channel.url}`} onPress={() => router.push({ pathname: "/player", params: { url: channel.url, title: `${title ?? "Sports event"} · ${channel.name}`, live: "1" } })} style={({ pressed }) => [{ marginHorizontal: 16, marginTop: 12, padding: 16, borderRadius: 16, backgroundColor: CINEMAX.surface, flexDirection: "row", alignItems: "center", gap: 12 }, pressed && { opacity: 0.72 }]}><View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: CINEMAX.red, alignItems: "center", justifyContent: "center" }}><Icon name="play-arrow" size={22} color={CINEMAX.onAccent} /></View><View style={{ flex: 1 }}><Text style={{ color: CINEMAX.white, fontWeight: "800" }}>{channel.name}</Text><Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 4 }}>Live HLS feed</Text></View><Icon name="chevron-right" size={22} color={CINEMAX.muted} /></Pressable>)}{!query.isLoading && !query.isError && !query.data?.length ? <EmptyState icon="live-tv" title="No channels available" detail="This event currently has no playable feeds." /> : null}</ScrollView></ScreenShell>;
}
