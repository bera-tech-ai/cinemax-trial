import { Href, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, Share, View } from "react-native";
import { ScaledText as Text } from "@/components/scaled-text";
import * as FileSystem from "expo-file-system/legacy";
import { AppHeader, ChoiceRow, CINEMAX, ListRow, ScreenShell, ToggleRow } from "@/components/cinemax";
import { CURRENT_APP_VERSION } from "@/lib/app-version";
import { clearHistory } from "@/lib/library";
import { getPrefs, savePrefs, type AppPrefs } from "@/lib/prefs";
import { getActiveProfile } from "@/lib/profiles";
import { SHARE_BASE } from "@/lib/share";
import { listDownloads } from "@/lib/downloads";

function Section({ title }: { title: string }) {
  return <Text style={{ color: CINEMAX.muted, fontSize: 11, fontWeight: "800", letterSpacing: 1.2, marginHorizontal: 16, marginTop: 22, marginBottom: 10 }}>{title}</Text>;
}
const mb = (bytes: number) => bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`;

export default function SettingsScreen() {
  const router = useRouter();
  const [prefs, setPrefs] = useState<AppPrefs | null>(null);
  const [profileName, setProfileName] = useState("Guest");
  const [storage, setStorage] = useState("");

  useEffect(() => {
    void getPrefs().then(setPrefs);
    void getActiveProfile().then((p) => setProfileName(p.name));
    void (async () => {
      try {
        const [records, free, total] = await Promise.all([
          listDownloads().catch(() => []),
          FileSystem.getFreeDiskStorageAsync().catch(() => 0),
          FileSystem.getTotalDiskCapacityAsync().catch(() => 0),
        ]);
        const used = records.reduce((sum, r) => sum + (r.downloadedBytes ?? 0), 0);
        setStorage(`Downloads ${mb(used)}${total ? ` · ${mb(free)} free of ${mb(total)}` : ""}`);
      } catch { /* storage line optional */ }
    })();
  }, []);

  const patch = useCallback((next: Partial<AppPrefs>) => {
    setPrefs((current) => (current ? { ...current, ...next } : current));
    void savePrefs(next).then(setPrefs);
  }, []);

  if (!prefs) return <ScreenShell><AppHeader title="Settings" showBack /></ScreenShell>;
  return (
    <ScreenShell>
      <AppHeader title="Settings" showBack />
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        <Section title="PROFILE" />
        <ListRow title="Switch profile" subtitle={`Active: ${profileName} · Guest, Kids and family profiles`} icon="account-circle" onPress={() => router.push("/profiles" as Href)} />
        <ListRow title="My profile" subtitle="My List, watch history" icon="person" onPress={() => router.push("/more" as Href)} />

        <Section title="PLAYBACK" />
        <ChoiceRow title="Default quality" subtitle="Auto picks for your connection. Provider offers up to 480p on most titles." value={prefs.defaultQuality}
          options={[{ label: "Auto", value: "auto" }, { label: "360p", value: "360" }, { label: "480p", value: "480" }, { label: "720p", value: "720" }, { label: "1080p", value: "1080" }]}
          onChange={(defaultQuality) => patch({ defaultQuality })} />
        <ChoiceRow title="Subtitle language" subtitle="Used when a title has that track." value={prefs.subtitleLanguage}
          options={[{ label: "English", value: "en" }, { label: "Spanish", value: "es" }, { label: "French", value: "fr" }, { label: "Arabic", value: "ar" }, { label: "Off", value: "off" }]}
          onChange={(subtitleLanguage) => patch({ subtitleLanguage })} />
        <ChoiceRow title="Subtitle size" value={prefs.subtitleSize}
          options={[{ label: "Small", value: "small" }, { label: "Medium", value: "medium" }, { label: "Large", value: "large" }]}
          onChange={(subtitleSize) => patch({ subtitleSize })} />
        <ToggleRow title="Subtitle background" subtitle="Dark backing behind caption text." value={prefs.subtitleBackground} onChange={(subtitleBackground) => patch({ subtitleBackground })} />
        <ToggleRow title="Autoplay trailers" subtitle="Muted trailer on the home hero." value={prefs.autoplayTrailers} onChange={(autoplayTrailers) => patch({ autoplayTrailers })} />

        <Section title="DOWNLOADS" />
        <ToggleRow title="Wi-Fi only downloads" subtitle="Wait for Wi-Fi before starting a download." value={prefs.wifiOnlyDownloads} onChange={(wifiOnlyDownloads) => patch({ wifiOnlyDownloads })} />
        <ListRow title="Storage" subtitle={storage || "Calculating…"} icon="storage" onPress={() => router.push("/downloads" as Href)} />
        <ListRow title="Clear watch history" subtitle="For the active profile only." icon="history" danger onPress={() => Alert.alert("Clear history?", "Continue Watching and history for this profile will be removed.", [
          { text: "Cancel", style: "cancel" },
          { text: "Clear", style: "destructive", onPress: () => void clearHistory() },
        ])} />

        <Section title="NOTIFICATIONS" />
        <ToggleRow title="New episodes" subtitle="Series and drama drops." value={prefs.notifEpisodes} onChange={(notifEpisodes) => patch({ notifEpisodes })} />
        <ToggleRow title="Live matches" subtitle="Football and sports alerts." value={prefs.notifMatches} onChange={(notifMatches) => patch({ notifMatches })} />
        <ToggleRow title="Drama drops" subtitle="New short-drama episodes." value={prefs.notifDrama} onChange={(notifDrama) => patch({ notifDrama })} />

        <Section title="APPEARANCE & DATA" />
        <ChoiceRow title="Data saver" subtitle="Auto lowers artwork and quality on mobile data, full clarity on Wi-Fi." value={prefs.dataSaver}
          options={[{ label: "Auto", value: "auto" }, { label: "On", value: "on" }, { label: "Off", value: "off" }]}
          onChange={(dataSaver) => patch({ dataSaver })} />
        <ToggleRow title="Larger text" subtitle="Bigger text across the whole app." value={prefs.largerText} onChange={(largerText) => patch({ largerText })} />
        <ListRow title="Appearance Mode" subtitle="Dark theme" icon="dark-mode" onPress={() => router.push("/appearance" as Href)} />

        <Section title="ABOUT" />
        <ListRow title="Check for Updates" subtitle={`Cinemax version ${CURRENT_APP_VERSION}`} icon="system-update" onPress={() => router.push("/app-update" as Href)} />
        <ListRow title="Share Cinemax" subtitle="Send the app to a friend" icon="share" onPress={() => void Share.share({ message: `Cinemax — movies, series, live sports and short dramas, free.\n${SHARE_BASE}` }).catch(() => undefined)} />
        <ListRow title="About Cinemax" subtitle="Bera Tech · Bruce Bera" icon="info-outline" onPress={() => router.push("/about" as Href)} />
        <Text style={{ color: CINEMAX.muted, fontSize: 11, textAlign: "center", marginTop: 18 }}>Cinemax {CURRENT_APP_VERSION} · Guest-first, account optional</Text>
      </ScrollView>
    </ScreenShell>
  );
}
