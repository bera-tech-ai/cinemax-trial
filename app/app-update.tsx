import { ScrollView, Text, View } from "react-native";
import { AppHeader, CINEMAX, ScreenShell } from "@/components/cinemax";

export default function AppUpdateScreen() {
  return <ScreenShell><AppHeader title="App Update" showBack action="more-vert" /><ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 30 }}><View style={{ alignItems: "center", paddingVertical: 28 }}><View style={{ width: 88, height: 88, borderRadius: 30, backgroundColor: CINEMAX.red, alignItems: "center", justifyContent: "center" }}><Text style={{ color: CINEMAX.white, fontSize: 42, fontWeight: "900" }}>▶</Text></View><Text style={{ color: CINEMAX.white, fontSize: 25, fontStyle: "italic", fontWeight: "900", marginTop: 20 }}>CINEMAX</Text><Text style={{ color: CINEMAX.white, fontSize: 17, fontWeight: "800", marginTop: 24 }}>You are up to date.</Text><Text style={{ color: CINEMAX.muted, fontSize: 13, marginTop: 7 }}>Version 1.0.0 · Cinematic mode enabled</Text></View></ScrollView></ScreenShell>;
}
