import { useCallback, useEffect, useState } from "react";
import * as Notifications from "expo-notifications";
import { AppState, Linking, Platform, Pressable, ScrollView, View } from "react-native";
import { ScaledText as Text } from "@/components/scaled-text";
import { AppHeader, CINEMAX, Icon, ScreenShell } from "@/components/cinemax";
import { getSettings, saveSettings, type AppSettings } from "@/lib/library";
import { requestNotificationPermission } from "@/lib/notifications";
import { setBackgroundDownloadNotificationsEnabled } from "@/modules/cinemax-background-download";

const rows: { key: keyof AppSettings; title: string; subtitle: string; icon: "chat-bubble-outline" | "notifications" }[] = [
  { key: "notifications", title: "App Notifications", subtitle: "Receive download status and alerts", icon: "chat-bubble-outline" },
  { key: "releases", title: "New Releases", subtitle: "Preference saved; release alerts coming soon", icon: "notifications" },
  { key: "news", title: "News Updates", subtitle: "Preference saved; news alerts coming soon", icon: "notifications" },
];

type PermissionState = "checking" | "allowed" | "blocked";

export default function NotificationsScreen() {
  const [settings, setSettings] = useState<AppSettings>({ appearance: "dark", notifications: true, releases: true, news: true });
  const [permission, setPermission] = useState<PermissionState>("checking");
  const [message, setMessage] = useState("");

  const refreshPermission = useCallback(async () => {
    if (Platform.OS === "web") {
      setPermission("blocked");
      return;
    }
    const result = await Notifications.getPermissionsAsync().catch(() => null);
    setPermission(result?.granted ? "allowed" : "blocked");
  }, []);

  useEffect(() => {
    void getSettings().then(setSettings);
    void refreshPermission();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refreshPermission();
    });
    return () => subscription.remove();
  }, [refreshPermission]);

  const toggle = async (key: keyof AppSettings) => {
    if (key === "appearance") return;
    const nextValue = !settings[key];
    if (key === "notifications" && nextValue) {
      const granted = await requestNotificationPermission().catch(() => false);
      await refreshPermission();
      if (!granted) {
        setMessage("Android permission is off. Allow Cinemax notifications in system settings to receive download completion alerts.");
        return;
      }
    }
    const next = { ...settings, [key]: nextValue };
    setSettings(next);
    await saveSettings({ [key]: nextValue });
    if (key === "notifications") await setBackgroundDownloadNotificationsEnabled(nextValue).catch(() => undefined);
    setMessage("");
  };

  const sendTestNotification = async () => {
    if (!settings.notifications) {
      setMessage("Turn on App Notifications first.");
      return;
    }
    const granted = await requestNotificationPermission().catch(() => false);
    await refreshPermission();
    if (!granted) {
      setMessage("Android permission is off. Use Open system settings, allow Cinemax notifications, then try again.");
      return;
    }
    try {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: "Cinemax notifications are working",
          body: "This test confirms Android can show Cinemax alerts.",
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 1, channelId: "cinemax-downloads" },
      });
      setMessage("Test alert sent. If it does not appear, check Android's Cinemax and Downloads-channel settings.");
    } catch {
      setMessage("The test alert could not be scheduled. Check Cinemax notification permission in Android settings.");
    }
  };

  const openSystemSettings = () => {
    void Linking.openSettings().catch(() => setMessage("Open Android Settings → Apps → Cinemax → Notifications to allow alerts."));
  };

  return (
    <ScreenShell>
      <AppHeader title="Notifications" showBack />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 30 }}>
        <Text style={{ color: CINEMAX.muted, fontSize: 11, fontWeight: "800", letterSpacing: 1.2, marginBottom: 10 }}>ALERTS</Text>
        {rows.map((row) => (
          <Pressable key={row.key} onPress={() => void toggle(row.key)} style={{ padding: 16, borderRadius: 16, backgroundColor: CINEMAX.surface, flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 10 }}>
            <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: CINEMAX.surfaceRaised, alignItems: "center", justifyContent: "center" }}><Icon name={row.icon} size={20} color={CINEMAX.white} /></View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: CINEMAX.white, fontSize: 14, fontWeight: "800" }}>{row.title}</Text>
              <Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 4 }}>{row.subtitle}</Text>
            </View>
            <View style={{ width: 42, height: 24, borderRadius: 14, backgroundColor: settings[row.key] ? "#FFFFFF" : CINEMAX.border, padding: 3, alignItems: settings[row.key] ? "flex-end" : "flex-start" }}><View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: settings[row.key] ? "#000000" : CINEMAX.muted }} /></View>
          </Pressable>
        ))}
        <View style={{ marginTop: 4, padding: 14, borderRadius: 15, backgroundColor: CINEMAX.surface }}>
          <Text style={{ color: CINEMAX.white, fontSize: 13, fontWeight: "800" }}>Android permission: {permission === "checking" ? "Checking…" : permission === "allowed" ? "Allowed" : "Blocked"}</Text>
          <Text style={{ color: CINEMAX.muted, fontSize: 12, lineHeight: 18, marginTop: 5 }}>Download completion alerts are posted by Android when a transfer finishes. Both this app setting and Android’s Cinemax notification permission must be enabled.</Text>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
            <Pressable onPress={() => void sendTestNotification()} style={{ flex: 1, paddingVertical: 10, borderRadius: 14, alignItems: "center", backgroundColor: "#FFFFFF" }}><Text style={{ color: CINEMAX.onAccent, fontSize: 12, fontWeight: "800" }}>Send test alert</Text></Pressable>
            <Pressable onPress={openSystemSettings} style={{ flex: 1, paddingVertical: 10, borderRadius: 14, alignItems: "center", backgroundColor: CINEMAX.surfaceRaised }}><Text style={{ color: CINEMAX.white, fontSize: 12, fontWeight: "800" }}>Open system settings</Text></Pressable>
          </View>
          {message ? <Text accessibilityLiveRegion="polite" style={{ color: permission === "blocked" ? CINEMAX.muted : CINEMAX.muted, fontSize: 12, lineHeight: 18, marginTop: 10 }}>{message}</Text> : null}
        </View>
      </ScrollView>
    </ScreenShell>
  );
}
