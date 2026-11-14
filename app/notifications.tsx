import { useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, Text, View } from "react-native";
import { AppHeader, CINEMAX, Icon, ScreenShell } from "@/components/cinemax";
import { getSettings, saveSettings, type AppSettings } from "@/lib/library";
import { requestNotificationPermission } from "@/lib/notifications";
import { setBackgroundDownloadNotificationsEnabled } from "@/modules/cinemax-background-download";

const rows: { key: keyof AppSettings; title: string; subtitle: string; icon: "chat-bubble-outline" | "notifications" }[] = [
  { key: "notifications", title: "App Notifications", subtitle: "Receive download status and alerts", icon: "chat-bubble-outline" },
  { key: "releases", title: "New Releases", subtitle: "Preference saved; release alerts coming soon", icon: "notifications" },
  { key: "news", title: "News Updates", subtitle: "Preference saved; news alerts coming soon", icon: "notifications" },
];

export default function NotificationsScreen() {
  const [settings, setSettings] = useState<AppSettings>({ appearance: "dark", notifications: true, releases: true, news: true });

  useEffect(() => { void getSettings().then(setSettings); }, []);

  const toggle = async (key: keyof AppSettings) => {
    if (key === "appearance") return;
    const nextValue = !settings[key];
    if (key === "notifications" && nextValue) {
      const granted = await requestNotificationPermission();
      if (!granted) {
        Alert.alert("Notifications are off", "Allow Cinemax notifications in Android settings to receive download and release alerts.");
        return;
      }
    }
    const next = { ...settings, [key]: nextValue };
    setSettings(next);
    await saveSettings({ [key]: nextValue });
    if (key === "notifications") await setBackgroundDownloadNotificationsEnabled(nextValue).catch(() => undefined);
  };

  return <ScreenShell><AppHeader title="Notifications" showBack /><ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 30 }}><Text style={{ color: CINEMAX.muted, fontSize: 11, fontWeight: "800", letterSpacing: 1.2, marginBottom: 10 }}>ALERTS</Text>{rows.map((row) => <Pressable key={row.key} onPress={() => void toggle(row.key)} style={{ padding: 16, borderRadius: 16, backgroundColor: CINEMAX.surface, flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 10 }}><View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: "#2A0A0C", alignItems: "center", justifyContent: "center" }}><Icon name={row.icon} size={20} color={CINEMAX.red} /></View><View style={{ flex: 1 }}><Text style={{ color: CINEMAX.white, fontSize: 14, fontWeight: "800" }}>{row.title}</Text><Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 4 }}>{row.subtitle}</Text></View><View style={{ width: 42, height: 24, borderRadius: 14, backgroundColor: settings[row.key] ? CINEMAX.red : CINEMAX.border, padding: 3, alignItems: settings[row.key] ? "flex-end" : "flex-start" }}><View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: CINEMAX.white }} /></View></Pressable>)}<Text style={{ color: CINEMAX.muted, fontSize: 12, lineHeight: 18, marginTop: 5 }}>Cinemax posts a completion alert after an offline download finishes. You can change Android notification permissions in system settings.</Text></ScrollView></ScreenShell>;
}
