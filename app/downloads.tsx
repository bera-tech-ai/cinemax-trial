import { useCallback, useState } from "react";
import { ActivityIndicator, AppState, Image, Pressable, ScrollView, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";

import { AppHeader, CINEMAX, EmptyState, Icon, ScreenShell } from "@/components/cinemax";
import { listDownloads, pauseDownload, removeDownload, retryDownload, resumeDownload, type DownloadRecord } from "@/lib/downloads";

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const unit = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** unit;
  return `${value.toFixed(unit >= 2 ? 1 : 0)} ${units[unit]}`;
}

export default function DownloadsScreen() {
  const router = useRouter();
  const [items, setItems] = useState<DownloadRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(() => {
    void listDownloads().then(setItems);
  }, []);

  useFocusEffect(useCallback(() => {
    let focused = true;
    let refreshing = false;
    const load = (showLoading = false) => {
      if (refreshing) return;
      refreshing = true;
      if (showLoading) setLoading(true);
      void listDownloads()
        .then((next) => {
          if (focused) setItems(next);
        })
        .finally(() => {
          refreshing = false;
          if (showLoading && focused) setLoading(false);
        });
    };

    load(true);
    const interval = setInterval(() => {
      if (AppState.currentState === "active") load();
    }, 1200);
    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") load();
    });

    return () => {
      focused = false;
      clearInterval(interval);
      appStateSubscription.remove();
    };
  }, []));

  const act = async (action: () => Promise<unknown>) => {
    await action().catch(() => undefined);
    refresh();
  };
  const inProgress = items.filter((item) => item.status !== "completed");
  const completed = items.filter((item) => item.status === "completed");
  const storageUsed = items.reduce((total, item) => total + (item.downloadedBytes ?? 0), 0);

  const renderItem = (item: DownloadRecord) => {
    const episode = item.season > 0
      ? `S${String(item.season).padStart(2, "0")}E${String(item.episode).padStart(2, "0")}`
      : "Movie";
    const size = item.downloadedBytes ?? item.totalBytes ?? 0;
    const status = item.status === "completed"
      ? `Available offline${size > 0 ? ` · ${formatBytes(size)}` : ""}`
      : item.status === "downloading"
        ? `Downloading ${item.percent}%`
        : item.status === "paused"
          ? `Paused at ${item.percent}%`
          : item.status === "failed"
            ? item.error || "Download failed"
            : "Queued";

    return (
      <View key={item.id} style={{ marginTop: 12, padding: 11, borderRadius: 17, backgroundColor: CINEMAX.surface, flexDirection: "row", gap: 11 }}>
        <Image source={{ uri: item.cover }} style={{ width: 76, height: 76, borderRadius: 13, backgroundColor: CINEMAX.surfaceRaised }} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: CINEMAX.white, fontWeight: "800" }} numberOfLines={1}>{item.title}</Text>
          <Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 4 }}>
            {episode} · {item.quality} · {item.includeExtras ? "Subtitles included" : "Video only"}
          </Text>
          <Text style={{ color: item.status === "completed" ? CINEMAX.green : item.status === "failed" ? CINEMAX.red : CINEMAX.muted, fontSize: 11, fontWeight: "800", marginTop: 6 }}>
            {status}
          </Text>
          {item.status !== "completed" ? (
            <View style={{ height: 4, borderRadius: 3, backgroundColor: CINEMAX.border, marginTop: 7, overflow: "hidden" }}>
              <View style={{ width: `${Math.max(0, Math.min(100, item.percent))}%`, height: 4, backgroundColor: CINEMAX.red }} />
            </View>
          ) : null}
          <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
            {item.status === "completed" && item.localUri ? (
              <Pressable
                onPress={() => router.push({ pathname: "/player", params: { url: item.localUri, title: item.title, subjectId: item.subjectId, season: String(item.season), episode: String(item.episode), live: "0" } })}
                style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: CINEMAX.red }}
              >
                <Text style={{ color: CINEMAX.white, fontSize: 11, fontWeight: "800" }}>Play offline</Text>
              </Pressable>
            ) : null}
            {item.status === "downloading" && !item.nativeDownloadId ? (
              <Pressable onPress={() => void act(() => pauseDownload(item.id))} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: CINEMAX.surfaceRaised }}>
                <Text style={{ color: CINEMAX.white, fontSize: 11, fontWeight: "800" }}>Pause</Text>
              </Pressable>
            ) : null}
            {item.status === "paused" || item.status === "queued" ? (
              <Pressable onPress={() => void act(() => resumeDownload(item.id))} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: CINEMAX.red }}>
                <Text style={{ color: CINEMAX.white, fontSize: 11, fontWeight: "800" }}>Resume</Text>
              </Pressable>
            ) : null}
            {item.status === "failed" ? (
              <Pressable onPress={() => void act(() => retryDownload(item.id))} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: CINEMAX.red }}>
                <Text style={{ color: CINEMAX.white, fontSize: 11, fontWeight: "800" }}>Retry</Text>
              </Pressable>
            ) : null}
            <Pressable onPress={() => void act(() => removeDownload(item.id))} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: CINEMAX.surfaceRaised }}>
              <Icon name="delete-outline" size={15} color={CINEMAX.muted} />
            </Pressable>
          </View>
        </View>
      </View>
    );
  };

  return (
    <ScreenShell>
      <AppHeader title="Downloads" showBack />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 30 }}>
        <Text style={{ color: CINEMAX.muted, fontSize: 13, marginTop: 10 }}>
          Downloads are stored on this device inside Cinemax. Android keeps active transfers running through DownloadManager if you close the app; completed items play here without an internet connection.
        </Text>
        {storageUsed > 0 ? (
          <Text style={{ color: CINEMAX.white, fontSize: 12, fontWeight: "800", marginTop: 10 }}>
            Cinemax downloads are using {formatBytes(storageUsed)} of device storage.
          </Text>
        ) : null}
        {loading ? <ActivityIndicator color={CINEMAX.red} style={{ marginTop: 30 }} /> : null}
        {!loading && !items.length ? <EmptyState icon="download" title="No downloads yet" detail="Choose a movie or episode, select a quality, and save it here for offline viewing." /> : null}
        {inProgress.length ? <>
          <Text style={{ color: CINEMAX.muted, fontSize: 12, fontWeight: "900", marginTop: 22 }}>IN PROGRESS ({inProgress.length})</Text>
          {inProgress.map(renderItem)}
        </> : null}
        {completed.length ? <>
          <Text style={{ color: CINEMAX.muted, fontSize: 12, fontWeight: "900", marginTop: 22 }}>DOWNLOADED ({completed.length})</Text>
          {completed.map(renderItem)}
        </> : null}
      </ScrollView>
    </ScreenShell>
  );
}
