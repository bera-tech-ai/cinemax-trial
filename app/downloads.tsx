import { useCallback, useState } from "react";
import { ActivityIndicator, AppState, Image, Pressable, ScrollView, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";

import { AppHeader, CINEMAX, EmptyState, Icon, ScreenShell } from "@/components/cinemax";
import { isBackgroundDownloadSupported } from "@/modules/cinemax-background-download";
import { listDownloads, pauseDownload, removeDownload, retryDownload, resumeDownload, type DownloadRecord } from "@/lib/downloads";

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const unit = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** unit;
  return `${value.toFixed(unit >= 2 ? 1 : 0)} ${units[unit]}`;
}

type DownloadGroup = {
  key: string;
  title: string;
  cover: string;
  series: boolean;
  records: DownloadRecord[];
  latestUpdate: number;
};

function inferredSeriesTitle(record: DownloadRecord): string {
  return record.seriesTitle?.trim() || record.title.replace(/\s+S\d{1,2}E\d{1,3}.*$/i, "").trim() || record.title;
}

function groupDownloads(items: DownloadRecord[]): DownloadGroup[] {
  const groups = new Map<string, DownloadGroup>();
  for (const record of items) {
    const series = record.season > 0;
    const title = series ? inferredSeriesTitle(record) : record.title;
    const key = series ? `series:${record.subjectId}` : `movie:${record.id}`;
    const group = groups.get(key) ?? {
      key,
      title,
      cover: record.cover,
      series,
      records: [],
      latestUpdate: record.updatedAt ?? record.createdAt,
    };
    group.records.push(record);
    group.latestUpdate = Math.max(group.latestUpdate, record.updatedAt ?? record.createdAt);
    groups.set(key, group);
  }
  return [...groups.values()]
    .map((group) => ({
      ...group,
      records: [...group.records].sort((left, right) => left.season - right.season || left.episode - right.episode || left.createdAt - right.createdAt),
    }))
    .sort((left, right) => right.latestUpdate - left.latestUpdate);
}

export default function DownloadsScreen() {
  const router = useRouter();
  const [items, setItems] = useState<DownloadRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [openFolders, setOpenFolders] = useState<Record<string, boolean>>({});
  const [actionMessage, setActionMessage] = useState("");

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

  const act = async (action: () => Promise<unknown>, successMessage = "") => {
    setActionMessage("");
    try {
      await action();
      if (successMessage) setActionMessage(successMessage);
    } catch (error) {
      setActionMessage(error instanceof Error ? error.message : "The download action failed. Try again.");
    }
    refresh();
  };

  const storageUsed = items.reduce((total, item) => total + (item.downloadedBytes ?? 0), 0);
  const groups = groupDownloads(items);

  const renderItem = (item: DownloadRecord, nested = false) => {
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
            : "Waiting for the previous transfer";
    const episodeName = item.episodeTitle?.trim() || (item.season > 0 ? `Episode ${item.episode}` : item.title);

    return (
      <View key={item.id} style={{ marginTop: 10, marginLeft: nested ? 10 : 0, padding: 11, borderRadius: 17, backgroundColor: CINEMAX.surface, flexDirection: "row", gap: 11 }}>
        <Image source={{ uri: item.cover }} style={{ width: 68, height: 68, borderRadius: 12, backgroundColor: CINEMAX.surfaceRaised }} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: CINEMAX.white, fontWeight: "800" }} numberOfLines={1}>{episodeName}</Text>
          <Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 4 }}>{episode} · {item.quality} · {item.includeExtras ? "Subtitles included" : "Video only"}</Text>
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
                onPress={() => router.push({ pathname: "/player", params: { url: item.localUri, title: episodeName, subjectId: item.subjectId, season: String(item.season), episode: String(item.episode), live: "0" } })}
                style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: CINEMAX.red }}
              >
                <Text style={{ color: CINEMAX.white, fontSize: 11, fontWeight: "800" }}>Play offline</Text>
              </Pressable>
            ) : null}
            {item.status === "downloading" && !item.nativeDownloadId ? (
              <Pressable onPress={() => void act(() => pauseDownload(item.id), "Download paused.")} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: CINEMAX.surfaceRaised }}>
                <Text style={{ color: CINEMAX.white, fontSize: 11, fontWeight: "800" }}>Pause</Text>
              </Pressable>
            ) : null}
            {(item.status === "paused" || (item.status === "queued" && !item.nativeDownloadId && !isBackgroundDownloadSupported())) ? (
              <Pressable onPress={() => void act(() => resumeDownload(item.id), "Download restarted and added to the queue.")} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: CINEMAX.red }}>
                <Text style={{ color: CINEMAX.white, fontSize: 11, fontWeight: "800" }}>Resume</Text>
              </Pressable>
            ) : null}
            {item.status === "failed" ? (
              <Pressable onPress={() => void act(() => retryDownload(item.id), "Download retry queued.")} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: CINEMAX.red }}>
                <Text style={{ color: CINEMAX.white, fontSize: 11, fontWeight: "800" }}>Retry</Text>
              </Pressable>
            ) : null}
            <Pressable onPress={() => void act(() => removeDownload(item.id), "Download removed.")} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: CINEMAX.surfaceRaised }}>
              <Icon name="delete-outline" size={15} color={CINEMAX.muted} />
            </Pressable>
          </View>
        </View>
      </View>
    );
  };

  const renderGroup = (group: DownloadGroup) => {
    if (!group.series) return <View key={group.key}>{renderItem(group.records[0])}</View>;
    const isOpen = Boolean(openFolders[group.key]);
    const seasons = [...new Set(group.records.map((record) => record.season))].sort((left, right) => left - right);
    const downloaded = group.records.filter((record) => record.status === "completed").length;
    return (
      <View key={group.key} style={{ marginTop: 12, borderRadius: 18, backgroundColor: CINEMAX.surface, overflow: "hidden" }}>
        <Pressable onPress={() => setOpenFolders((current) => ({ ...current, [group.key]: !current[group.key] }))} style={{ minHeight: 88, padding: 12, flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Image source={{ uri: group.cover }} style={{ width: 60, height: 60, borderRadius: 12, backgroundColor: CINEMAX.surfaceRaised }} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: CINEMAX.white, fontSize: 15, fontWeight: "900" }} numberOfLines={1}>{group.title}</Text>
            <Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 5 }}>{group.records.length} episode{group.records.length === 1 ? "" : "s"} · {seasons.length} season{seasons.length === 1 ? "" : "s"}</Text>
            <Text style={{ color: CINEMAX.green, fontSize: 11, fontWeight: "800", marginTop: 3 }}>{downloaded} downloaded · {group.records.length - downloaded} remaining</Text>
          </View>
          <Icon name={isOpen ? "folder-open" : "folder"} size={22} color={CINEMAX.red} />
          <Icon name={isOpen ? "expand-less" : "expand-more"} size={22} color={CINEMAX.muted} />
        </Pressable>
        {isOpen ? (
          <View style={{ paddingHorizontal: 10, paddingBottom: 10 }}>
            {seasons.map((season) => {
              const episodes = group.records.filter((record) => record.season === season);
              return (
                <View key={`${group.key}-season-${season}`}>
                  <View style={{ marginTop: 7, paddingHorizontal: 4, paddingVertical: 8, flexDirection: "row", alignItems: "center" }}>
                    <Text style={{ flex: 1, color: CINEMAX.white, fontSize: 12, fontWeight: "900" }}>SEASON {season}</Text>
                    <Text style={{ color: CINEMAX.muted, fontSize: 10, fontWeight: "800" }}>{episodes.length} EPISODE{episodes.length === 1 ? "" : "S"}</Text>
                  </View>
                  {episodes.map((record) => renderItem(record, true))}
                </View>
              );
            })}
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <ScreenShell>
      <AppHeader title="Downloads" showBack />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 30 }}>
        <Text style={{ color: CINEMAX.muted, fontSize: 13, marginTop: 10, lineHeight: 19 }}>
          Series episodes are queued one at a time in season and episode order. Android keeps the active transfer running through DownloadManager when you close Cinemax; completed files play here offline.
        </Text>
        {storageUsed > 0 ? (
          <Text style={{ color: CINEMAX.white, fontSize: 12, fontWeight: "800", marginTop: 10 }}>
            Cinemax downloads are using {formatBytes(storageUsed)} of device storage.
          </Text>
        ) : null}
        {actionMessage ? <Text accessibilityLiveRegion="polite" style={{ color: CINEMAX.muted, fontSize: 12, marginTop: 10 }}>{actionMessage}</Text> : null}
        {loading ? <ActivityIndicator color={CINEMAX.red} style={{ marginTop: 30 }} /> : null}
        {!loading && !items.length ? <EmptyState icon="download" title="No downloads yet" detail="Choose a movie or episode, select a quality, and save it here for offline viewing." /> : null}
        {groups.length ? <Text style={{ color: CINEMAX.muted, fontSize: 12, fontWeight: "900", marginTop: 22 }}>DOWNLOAD LIBRARY ({groups.length})</Text> : null}
        {groups.map(renderGroup)}
      </ScrollView>
    </ScreenShell>
  );
}
