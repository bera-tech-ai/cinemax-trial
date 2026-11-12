import { Href, useRouter } from "expo-router";
import * as Linking from "expo-linking";
import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from "react-native";

import { AppHeader, CINEMAX, EmptyState, Icon, ScreenShell, SectionHeader, posterImages } from "@/components/cinemax";
import { trpc } from "@/lib/trpc";

export default function LiveTvScreen() {
  const router = useRouter();
  const query = trpc.liveTv.channels.useQuery(undefined, { staleTime: 15 * 60 * 1000 });
  const channels = query.data?.channels ?? [];
  const openChannel = (channel: (typeof channels)[number]) => {
    if (channel.kind === "youtube") { void Linking.openURL(channel.url); return; }
    router.push({ pathname: "/player", params: { url: channel.url, title: channel.name, live: "1" } });
  };
  return <ScreenShell><AppHeader title="Live TV" showBack action="search" /><ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }}><View style={{ marginHorizontal: 16, marginTop: 8, borderRadius: 22, padding: 18, backgroundColor: CINEMAX.surface }}><View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: CINEMAX.red }} /><Text style={{ color: CINEMAX.red, fontSize: 11, fontWeight: "900", letterSpacing: 1 }}>LIVE TV</Text></View><Text style={{ color: CINEMAX.white, fontSize: 24, fontWeight: "900", marginTop: 8 }}>Kenyan channels, live.</Text><Text style={{ color: CINEMAX.muted, fontSize: 12, lineHeight: 18, marginTop: 5 }}>The same HLS and YouTube sources used by the original Movie Room Android app.</Text></View><SectionHeader title="Channels" action={`${channels.length || ""} available`} />{query.isLoading ? <ActivityIndicator color={CINEMAX.red} style={{ marginTop: 20 }} /> : null}{query.isError ? <Text style={{ color: "#FFB8BA", textAlign: "center", margin: 18 }}>Live TV channels are temporarily unavailable.</Text> : null}{channels.map((channel, index) => <Pressable key={channel.id} onPress={() => openChannel(channel)} style={({ pressed }) => [{ marginHorizontal: 16, marginBottom: 12, padding: 12, borderRadius: 18, backgroundColor: CINEMAX.surface, flexDirection: "row", alignItems: "center", gap: 12 }, pressed && { opacity: 0.72 }]}><Image source={{ uri: posterImages[index % posterImages.length] }} style={{ width: 78, height: 64, borderRadius: 14 }} /><View style={{ flex: 1 }}><Text style={{ color: CINEMAX.white, fontSize: 15, fontWeight: "800" }}>{channel.name}</Text><Text style={{ color: CINEMAX.muted, fontSize: 12, marginTop: 5 }}>{channel.kind === "youtube" ? "YouTube live" : "HLS live stream"}</Text></View><Icon name={channel.kind === "youtube" ? "open-in-new" : "play-circle-filled"} size={24} color={CINEMAX.red} /></Pressable>)}{!query.isLoading && !channels.length && !query.isError ? <EmptyState icon="live-tv" title="No channels available" detail="The provider did not return any live channels." /> : null}<View style={{ paddingHorizontal: 16, marginTop: 8 }}><Pressable onPress={() => router.push("/live" as Href)}><Text style={{ color: CINEMAX.red, fontWeight: "800" }}>Back to Live</Text></Pressable></View></ScrollView></ScreenShell>;
}
