import { useRouter } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { AppHeader, CINEMAX, Icon, ScreenShell } from "@/components/cinemax";

export default function PlayerScreen() {
  const router = useRouter();
  return <ScreenShell edges={["top", "bottom"]}><AppHeader title="The Last Frame" showBack /><View style={{ flex: 1, backgroundColor: "#000", justifyContent: "center" }}><View style={{ height: 220, marginHorizontal: 16, borderRadius: 18, backgroundColor: "#111", alignItems: "center", justifyContent: "center" }}><View style={{ width: 70, height: 70, borderRadius: 35, backgroundColor: CINEMAX.red, alignItems: "center", justifyContent: "center" }}><Icon name="play-arrow" size={40} /></View><Text style={{ color: CINEMAX.muted, fontSize: 12, marginTop: 14 }}>Player placeholder</Text></View><Text style={{ color: CINEMAX.white, fontSize: 17, fontWeight: "800", marginHorizontal: 18, marginTop: 22 }}>Playback will connect to the existing provider in the next stage.</Text><Pressable onPress={() => router.back()} style={{ alignSelf: "center", marginTop: 20, paddingHorizontal: 18, paddingVertical: 11, borderRadius: 20, backgroundColor: CINEMAX.surface }}><Text style={{ color: CINEMAX.white, fontWeight: "800" }}>Back to details</Text></Pressable></View></ScreenShell>;
}
