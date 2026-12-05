import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, Text } from "react-native";
import { AppHeader, CINEMAX, ListRow, ScreenShell } from "@/components/cinemax";
import { CURRENT_APP_VERSION } from "@/lib/app-version";
import { getSettings } from "@/lib/library";

export default function SettingsScreen() {
  const router = useRouter();
  const [appearanceLabel, setAppearanceLabel] = useState("Dark theme");
  useEffect(() => { void getSettings().then((settings) => setAppearanceLabel(settings.appearance === "light" ? "Light theme" : settings.appearance === "system" ? "System default" : "Dark theme")); }, []);
  return <ScreenShell><AppHeader title="Settings" showBack /><ScrollView contentContainerStyle={{ paddingBottom: 30 }}><Text style={{ color: CINEMAX.muted, fontSize: 11, fontWeight: "800", letterSpacing: 1.2, marginHorizontal: 16, marginTop: 14, marginBottom: 10 }}>PREFERENCES</Text><ListRow title="Appearance Mode" subtitle={appearanceLabel} icon="dark-mode" onPress={() => router.push("/appearance")} /><ListRow title="Notifications" subtitle="Release alerts and updates" icon="notifications" onPress={() => router.push("/notifications")} /><ListRow title="Check for Updates" subtitle={`Cinemax version ${CURRENT_APP_VERSION}`} icon="system-update" onPress={() => router.push("/app-update")} /><Text style={{ color: CINEMAX.muted, fontSize: 11, fontWeight: "800", letterSpacing: 1.2, marginHorizontal: 16, marginTop: 20, marginBottom: 10 }}>ABOUT</Text><ListRow title="About Cinemax" subtitle="Bera Tech · Bruce Bera" icon="info-outline" onPress={() => router.push("/about")} /></ScrollView></ScreenShell>;
}
