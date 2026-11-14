import { ActivityIndicator, Linking, Pressable, ScrollView, Text, View } from "react-native";

import { AppHeader, CINEMAX, ScreenShell } from "@/components/cinemax";
import { CURRENT_APP_VERSION } from "@/lib/app-version";
import { trpc } from "@/lib/trpc";

export default function AppUpdateScreen() {
  const query = trpc.appUpdate.check.useQuery({ currentVersion: CURRENT_APP_VERSION }, { staleTime: 10 * 60 * 1000 });
  const update = query.data;
  return <ScreenShell><AppHeader title="App Update" showBack /><ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 30 }}><View style={{ alignItems: "center", paddingVertical: 28 }}><View style={{ width: 88, height: 88, borderRadius: 30, backgroundColor: CINEMAX.red, alignItems: "center", justifyContent: "center" }}><Text style={{ color: CINEMAX.white, fontSize: 42, fontWeight: "900" }}>▶</Text></View><Text style={{ color: CINEMAX.white, fontSize: 25, fontStyle: "italic", fontWeight: "900", marginTop: 20 }}>CINEMAX</Text>{query.isLoading ? <ActivityIndicator color={CINEMAX.red} style={{ marginTop: 24 }} /> : null}{query.isError ? <Text style={{ color: "#FFB8BA", textAlign: "center", marginTop: 24 }}>Update information is temporarily unavailable.</Text> : null}{update ? <><Text style={{ color: CINEMAX.white, fontSize: 17, fontWeight: "800", marginTop: 24 }}>{update.available ? `Version ${update.version} is available` : "You are up to date."}</Text><Text style={{ color: CINEMAX.muted, fontSize: 13, marginTop: 7 }}>Installed version {CURRENT_APP_VERSION}{update.version ? ` · Latest ${update.version}` : ""}</Text>{update.notes.map((note) => <Text key={note} style={{ color: CINEMAX.muted, fontSize: 13, lineHeight: 20, marginTop: 8 }}>• {note}</Text>)}{update.available && update.url ? <Pressable onPress={() => void Linking.openURL(update.url)} style={{ marginTop: 20, paddingHorizontal: 22, paddingVertical: 12, borderRadius: 22, backgroundColor: CINEMAX.red }}><Text style={{ color: CINEMAX.white, fontWeight: "900" }}>Open update download</Text></Pressable> : null}</> : null}</View></ScrollView></ScreenShell>;
}
