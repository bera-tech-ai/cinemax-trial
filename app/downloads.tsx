import { useCallback, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";

import { AppHeader, CINEMAX, EmptyState, Icon, ScreenShell } from "@/components/cinemax";
import { listDownloads, removeDownload, type DownloadRecord } from "@/lib/downloads";

export default function DownloadsScreen() {
  const router = useRouter();
  const [items, setItems] = useState<DownloadRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(() => { setLoading(true); void listDownloads().then(setItems).finally(() => setLoading(false)); }, []);
  useFocusEffect(refresh);
  return <ScreenShell><AppHeader title="Downloads" showBack /><ScrollView contentContainerStyle={{ paddingBottom: 30 }}><View style={{ paddingHorizontal: 16, paddingTop: 10 }}><Text style={{ color: CINEMAX.muted, fontSize: 13 }}>Episodes saved inside the Cinemax app for offline viewing.</Text></View>{loading ? <ActivityIndicator color={CINEMAX.red} style={{ marginTop: 30 }} /> : null}{!loading && !items.length ? <EmptyState icon="download" title="No downloads yet" detail="Choose an episode, select a quality, and save it here for offline viewing." /> : null}{items.map((item) => <View key={item.id} style={{ marginHorizontal: 16, marginTop: 13, padding: 11, borderRadius: 17, backgroundColor: CINEMAX.surface, flexDirection: "row", gap: 11 }}><Image source={{ uri: item.cover }} style={{ width: 76, height: 76, borderRadius: 13, backgroundColor: CINEMAX.surfaceRaised }} /><View style={{ flex: 1 }}><Text style={{ color: CINEMAX.white, fontWeight: "800" }} numberOfLines={1}>{item.title}</Text><Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 4 }}>{item.quality} · {item.includeExtras ? "Subtitles included" : "Video only"}</Text><Text style={{ color: item.status === "completed" ? CINEMAX.green : item.status === "failed" ? CINEMAX.red : CINEMAX.muted, fontSize: 11, fontWeight: "800", marginTop: 6 }}>{item.status === "completed" ? "Available offline" : item.status === "downloading" ? `Downloading ${item.percent}%` : item.status === "failed" ? item.error || "Download failed" : "Queued"}</Text><View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>{item.status === "completed" && item.localUri ? <Pressable onPress={() => router.push({ pathname: "/player", params: { url: item.localUri, title: item.title, live: "0" } })} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: CINEMAX.red }}><Text style={{ color: CINEMAX.white, fontSize: 11, fontWeight: "800" }}>Play offline</Text></Pressable> : null}<Pressable onPress={() => void removeDownload(item.id).then(refresh)} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: CINEMAX.surfaceRaised }}><Icon name="delete-outline" size={15} color={CINEMAX.muted} /></Pressable></View></View></View>)}</ScrollView></ScreenShell>;
}
