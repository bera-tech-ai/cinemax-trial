import { useCallback, useEffect, useState } from "react";
import { AppState, Image, Pressable, ScrollView, View } from "react-native";
import { ScaledText as Text } from "@/components/scaled-text";
import { useFocusEffect, useRouter } from "expo-router";
import * as FileSystem from "expo-file-system/legacy";

import { AppHeader, CINEMAX, EmptyState, Icon, ScreenShell, SkeletonRows } from "@/components/cinemax";
import { artworkChain } from "@/lib/artwork";
import { isBackgroundDownloadSupported } from "@/modules/cinemax-background-download";
import { attachSubtitlesToDownload, listDownloads, pauseDownload, removeDownload, retryDownload, resumeDownload, saveDownloadToDevice, type DownloadRecord } from "@/lib/downloads";
import { fetchDownloadPlayback } from "@/lib/moviebox-client";
import { listPendingQuickDownloads, processQuickDownloadQueue, removePendingQuickDownloads } from "@/lib/quick-download";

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

function groupBytes(group: DownloadGroup): number {
  return group.records.reduce((total, record) => total + (record.downloadedBytes ?? record.totalBytes ?? 0), 0);
}

export default function DownloadsScreen() {
  const router = useRouter();
  const [items, setItems] = useState<DownloadRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [openFolderKey, setOpenFolderKey] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState("");
  const [deviceStorage, setDeviceStorage] = useState<{ total: number; free: number } | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "movies" | "series">("all");
  const [pending, setPending] = useState<Awaited<ReturnType<typeof listPendingQuickDownloads>>>([]);
  // Long-press multi-select: keys are `pending:<jobId>:<episode>` for
  // preparing entries and `record:<id>` for download records.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const selecting = selected.size > 0;

  const refresh = useCallback(() => {
    void Promise.all([listDownloads(), listPendingQuickDownloads()]).then(([next, nextPending]) => {
      setItems(next);
      setPending(nextPending);
    });
  }, []);

  const toggleSelected = (key: string) => {
    setConfirmBulkDelete(false);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };
  const selectKeys = (keys: string[]) => {
    setConfirmBulkDelete(false);
    setSelected((prev) => new Set([...prev, ...keys]));
  };
  const clearSelection = () => { setSelected(new Set()); setConfirmBulkDelete(false); };

  const deleteSelected = async () => {
    const pendingEntries = [...selected]
      .filter((key) => key.startsWith("pending:"))
      .map((key) => { const [, jobId, ep] = key.split(":"); return { jobId, episodeNumber: Number(ep) }; });
    const recordIds = [...selected].filter((key) => key.startsWith("record:")).map((key) => key.slice(7));
    const count = pendingEntries.length + recordIds.length;
    clearSelection();
    await act(async () => {
      if (pendingEntries.length) await removePendingQuickDownloads(pendingEntries);
      for (const id of recordIds) await removeDownload(id);
    }, `${count} download${count === 1 ? "" : "s"} deleted.`);
  };

  const renderCheckbox = (key: string) => selecting ? (
    <View style={{ width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: selected.has(key) ? CINEMAX.red : CINEMAX.surfaceRaised, borderWidth: 1.5, borderColor: selected.has(key) ? CINEMAX.red : CINEMAX.muted }}>
      {selected.has(key) ? <Icon name="check" size={16} color="#FFFFFF" /> : null}
    </View>
  ) : null;

  const renderSelectionBar = () => selecting ? (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 14, padding: 12, borderRadius: 16, backgroundColor: CINEMAX.surface }}>
      <Pressable onPress={clearSelection} hitSlop={8} style={{ width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: CINEMAX.surfaceRaised }}>
        <Icon name="close" size={18} color={CINEMAX.white} />
      </Pressable>
      <Text style={{ color: CINEMAX.white, fontSize: 14, fontWeight: "900", flex: 1 }}>{selected.size} selected</Text>
      <Pressable onPress={() => selectKeys([...pending.map((e) => `pending:${e.jobId}:${e.episode.number}`), ...items.map((i) => `record:${i.id}`)])} hitSlop={8} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, backgroundColor: CINEMAX.surfaceRaised }}>
        <Text style={{ color: CINEMAX.white, fontSize: 12, fontWeight: "800" }}>Select all</Text>
      </Pressable>
      <Pressable
        onPress={() => { if (!confirmBulkDelete) { setConfirmBulkDelete(true); return; } void deleteSelected(); }}
        hitSlop={8}
        style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, backgroundColor: CINEMAX.red }}
      >
        <Icon name="delete-outline" size={15} color="#FFFFFF" />
        <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "900" }}>{confirmBulkDelete ? `Tap again to delete ${selected.size}` : "Delete"}</Text>
      </Pressable>
    </View>
  ) : null;

  useFocusEffect(useCallback(() => {
    let focused = true;
    let refreshing = false;
    const load = (showLoading = false) => {
      if (refreshing) return;
      refreshing = true;
      if (showLoading) setLoading(true);
      void Promise.all([listDownloads(), listPendingQuickDownloads()])
        .then(([next, nextPending]) => {
          if (focused) { setItems(next); setPending(nextPending); }
        })
        .finally(() => {
          refreshing = false;
          if (showLoading && focused) setLoading(false);
        });
    };

    load(true);
    void processQuickDownloadQueue();
    const interval = setInterval(() => {
      if (AppState.currentState === "active") load();
    }, 1200);
    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") { load(); void processQuickDownloadQueue(); }
    });

    return () => {
      focused = false;
      clearInterval(interval);
      appStateSubscription.remove();
    };
  }, []));

  // Device capacity for the storage bar (read-only, presentation only).
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [total, free] = await Promise.all([FileSystem.getTotalDiskCapacityAsync(), FileSystem.getFreeDiskStorageAsync()]);
        if (active && Number.isFinite(total) && total > 0) setDeviceStorage({ total, free: Number.isFinite(free) ? free : 0 });
      } catch {
        // Capacity is unavailable on some platforms; the screen falls back to a text summary.
      }
    })();
    return () => { active = false; };
  }, []);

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
        ? `Downloading ${item.percent}%${item.totalBytes ? ` · ${formatBytes(item.downloadedBytes ?? 0)} of ${formatBytes(item.totalBytes)}` : ""}`
        : item.status === "paused"
          ? `Paused at ${item.percent}%`
          : item.status === "failed"
            ? item.error || "Download failed"
            : "Waiting for the previous transfer";
    const episodeName = item.episodeTitle?.trim() || (item.season > 0 ? `Episode ${item.episode}` : item.title);

    const selectKey = `record:${item.id}`;
    return (
      <Pressable key={item.id} delayLongPress={350} onLongPress={() => selectKeys([selectKey])} onPress={() => { if (selecting) toggleSelected(selectKey); }} style={{ marginTop: 10, marginLeft: nested ? 0 : 0, padding: 12, borderRadius: 16, backgroundColor: selected.has(selectKey) ? CINEMAX.surfaceRaised : nested ? CINEMAX.surfaceRaised : CINEMAX.surface, borderWidth: selected.has(selectKey) ? 1.5 : 0, borderColor: CINEMAX.red, flexDirection: "row", gap: 12, alignItems: "center" }}>
        {renderCheckbox(selectKey)}
        <Image source={{ uri: artworkChain(480, item.cover)[0] ?? item.cover }} style={{ width: 104, height: 59, borderRadius: 8, backgroundColor: CINEMAX.surfaceRaised }} resizeMode="cover" />
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
            <Text style={{ color: CINEMAX.white, fontSize: 15, fontWeight: "800", flex: 1 }} numberOfLines={1}>{episodeName}</Text>
            {item.status === "completed" && item.localUri ? (
              <Pressable onPress={() => router.push({ pathname: "/player", params: { url: item.localUri, title: item.title || episodeName, subjectId: item.subjectId, season: String(item.season), episode: String(item.episode), live: "0", cover: item.cover } })} hitSlop={8} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" }}>
                <Icon name="play-arrow" size={22} color="#000000" />
              </Pressable>
            ) : null}
          </View>
          <Text style={{ color: CINEMAX.muted, fontSize: 12, marginTop: 4 }}>{item.season > 0 ? `${item.title} · ${episode} · ` : ""}{item.quality}{size > 0 ? ` · ${formatBytes(size)}` : ""} · {item.subtitleTracks?.length ? `Subtitles: ${item.subtitleTracks.map((t) => t.language || t.code).filter(Boolean).join(", ")}` : item.subtitleUris?.length ? "Subtitles included" : "No subtitles saved"}</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5, marginTop: 5 }}>
            {item.status === "completed" ? <Icon name="check-circle" size={14} color={CINEMAX.white} /> : null}
            <Text style={{ color: item.status === "completed" ? CINEMAX.white : item.status === "failed" ? CINEMAX.red : CINEMAX.muted, fontSize: 12, fontWeight: "700" }}>{status}</Text>
          </View>
          {item.status !== "completed" ? (
            <View style={{ height: 4, borderRadius: 3, backgroundColor: CINEMAX.border, marginTop: 7, overflow: "hidden" }}>
              <View style={{ width: `${Math.max(0, Math.min(100, item.percent))}%`, height: 4, backgroundColor: CINEMAX.red }} />
            </View>
          ) : null}
          <View style={{ flexDirection: "row", gap: 8, marginTop: 9, alignItems: "center" }}>
            {item.status === "completed" && !item.subtitleUris?.length ? (
              <Pressable onPress={() => void act(async () => { const playback = await fetchDownloadPlayback({ subjectId: item.subjectId, detailPath: item.detailPath ?? "", season: item.season, episode: item.episode }); await attachSubtitlesToDownload(item.id, playback.subtitles); }, "Subtitles downloaded and saved with this title.")} style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 11, paddingVertical: 6, borderRadius: 14, backgroundColor: "#FFFFFF" }}>
                <Icon name="closed-caption" size={14} color="#000000" />
                <Text style={{ color: "#000000", fontSize: 11, fontWeight: "800" }}>Download subtitles</Text>
              </Pressable>
            ) : null}
            {item.status === "completed" && item.localUri ? (
              <Pressable
                onPress={() => void act(async () => {
                  const result = await saveDownloadToDevice(item.id);
                  if (result === "denied") throw new Error("Permission needed to save to your device storage.");
                  if (result === "unavailable") throw new Error("This file could not be saved to device storage.");
                }, item.savedToDevice ? "Already in your Cinemax album on this device." : "Saved to the Cinemax album on your device.")}
                style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 11, paddingVertical: 6, borderRadius: 14, backgroundColor: CINEMAX.surfaceRaised }}
              >
                <Icon name={item.savedToDevice ? "check-circle" : "phone-android"} size={14} color={item.savedToDevice ? CINEMAX.white : CINEMAX.white} />
                <Text style={{ color: CINEMAX.white, fontSize: 11, fontWeight: "800" }}>{item.savedToDevice ? "On device" : "Save to device"}</Text>
              </Pressable>
            ) : null}
            {item.status === "downloading" ? (
              <Pressable onPress={() => void act(() => pauseDownload(item.id), "Download paused.")} style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 11, paddingVertical: 6, borderRadius: 14, backgroundColor: CINEMAX.surfaceRaised }}>
                <Icon name="pause" size={14} color={CINEMAX.white} />
                <Text style={{ color: CINEMAX.white, fontSize: 11, fontWeight: "800" }}>Pause</Text>
              </Pressable>
            ) : null}
            {(item.status === "paused" || (item.status === "queued" && !item.nativeDownloadId && !isBackgroundDownloadSupported())) ? (
              <Pressable onPress={() => void act(() => resumeDownload(item.id), "Download restarted and added to the queue.")} style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 11, paddingVertical: 6, borderRadius: 14, backgroundColor: "#FFFFFF" }}>
                <Icon name="play-arrow" size={14} color="#000000" />
                <Text style={{ color: "#000000", fontSize: 11, fontWeight: "800" }}>Resume</Text>
              </Pressable>
            ) : null}
            {item.status === "failed" ? (
              <Pressable onPress={() => void act(() => retryDownload(item.id), "Download retry queued.")} style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 11, paddingVertical: 6, borderRadius: 14, backgroundColor: "#FFFFFF" }}>
                <Icon name="refresh" size={14} color="#000000" />
                <Text style={{ color: "#000000", fontSize: 11, fontWeight: "800" }}>Retry</Text>
              </Pressable>
            ) : null}
            <View style={{ flex: 1 }} />
            <Pressable onPress={() => void act(() => removeDownload(item.id), "Download removed.")} hitSlop={8} style={{ width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: CINEMAX.surfaceRaised }}>
              <Icon name="delete-outline" size={16} color={CINEMAX.muted} />
            </Pressable>
          </View>
        </View>
      </Pressable>
    );
  };

  const renderGroup = (group: DownloadGroup) => {
    if (!group.series) return <View key={group.key}>{renderItem(group.records[0])}</View>;
    const isOpen = openFolderKey === group.key;
    const seasons = [...new Set(group.records.map((record) => record.season))].sort((left, right) => left - right);
    const downloaded = group.records.filter((record) => record.status === "completed").length;
    const allDownloaded = downloaded === group.records.length;
    const totalSize = groupBytes(group);
    const confirming = confirmDeleteKey === group.key;
    return (
      <View key={group.key} style={{ marginTop: 12, borderRadius: 16, backgroundColor: CINEMAX.surface, overflow: "hidden" }}>
        <Pressable delayLongPress={350} onLongPress={() => selectKeys(group.records.map((r) => `record:${r.id}`))} onPress={() => { if (selecting) { const keys = group.records.map((r) => `record:${r.id}`); if (keys.every((k) => selected.has(k))) { setSelected((prev) => { const next = new Set(prev); keys.forEach((k) => next.delete(k)); return next; }); } else selectKeys(keys); } else setOpenFolderKey(group.key); }} style={{ minHeight: 96, padding: 12, flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Image source={{ uri: artworkChain(480, group.cover)[0] ?? group.cover }} style={{ width: 104, height: 59, borderRadius: 8, backgroundColor: CINEMAX.surfaceRaised }} resizeMode="cover" />
          <View style={{ flex: 1 }}>
            <Text style={{ color: CINEMAX.white, fontSize: 15, fontWeight: "900" }} numberOfLines={1}>{group.title}</Text>
            <Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 4 }}>
              {seasons.map((season) => `Season ${season}`).join(" · ")} · {group.records.length} episode{group.records.length === 1 ? "" : "s"}{totalSize > 0 ? ` · ${formatBytes(totalSize)}` : ""}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 5, marginTop: 5 }}>
              {allDownloaded ? <Icon name="check-circle" size={13} color={CINEMAX.white} /> : null}
              <Text style={{ color: allDownloaded ? CINEMAX.white : CINEMAX.muted, fontSize: 11, fontWeight: "800" }}>
                {downloaded} of {group.records.length} downloaded{allDownloaded ? "" : ` · ${group.records.length - downloaded} remaining`}
              </Text>
            </View>
            {!allDownloaded ? (
              <View style={{ height: 4, borderRadius: 3, backgroundColor: CINEMAX.border, marginTop: 7, overflow: "hidden" }}>
                <View style={{ width: `${group.records.length ? (downloaded / group.records.length) * 100 : 0}%`, height: 4, backgroundColor: CINEMAX.red }} />
              </View>
            ) : null}
          </View>
          <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: CINEMAX.surfaceRaised, alignItems: "center", justifyContent: "center" }}>
            <Icon name="folder-open" size={20} color={CINEMAX.white} />
          </View>
          <Icon name="chevron-right" size={22} color={CINEMAX.muted} />
        </Pressable>
        {isOpen ? (
          <View style={{ paddingHorizontal: 10, paddingBottom: 12 }}>
            <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 4, paddingTop: 2 }}>
              <Text style={{ flex: 1, color: CINEMAX.muted, fontSize: 11, fontWeight: "700" }}>{formatBytes(totalSize)} total</Text>
              <Pressable
                onPress={() => {
                  if (!confirming) { setConfirmDeleteKey(group.key); return; }
                  setConfirmDeleteKey(null);
                  setOpenFolderKey(null);
                  void act(async () => { for (const record of group.records) await removeDownload(record.id); }, "Series removed from downloads.");
                }}
                hitSlop={8}
                style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, backgroundColor: confirming ? CINEMAX.red : CINEMAX.surfaceRaised }}
              >
                <Text style={{ color: confirming ? CINEMAX.onAccent : CINEMAX.red, fontSize: 11, fontWeight: "800" }}>{confirming ? "Tap again to delete all" : "Delete all"}</Text>
              </Pressable>
            </View>
            {seasons.map((season) => {
              const episodes = group.records.filter((record) => record.season === season);
              return (
                <View key={`${group.key}-season-${season}`}>
                  <View style={{ marginTop: 9, paddingHorizontal: 4, paddingVertical: 6, flexDirection: "row", alignItems: "center" }}>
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

  const usedFraction = deviceStorage ? Math.min(1, storageUsed / deviceStorage.total) : 0;

  const openGroup = openFolderKey ? groups.find((group) => group.key === openFolderKey) : undefined;
  if (openGroup) {
    // Separate page: only this series' episodes — scrolling never reaches
    // another series below it. Back returns to the downloads list.
    return (
      <ScreenShell>
        <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingTop: 12, gap: 10 }}>
          <Pressable onPress={() => setOpenFolderKey(null)} hitSlop={10} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: CINEMAX.surface, alignItems: "center", justifyContent: "center" }}>
            <Icon name="arrow-back" size={20} color={CINEMAX.white} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={{ color: CINEMAX.white, fontSize: 22, fontWeight: "900" }} numberOfLines={1}>{openGroup.title}</Text>
            <Text style={{ color: CINEMAX.muted, fontSize: 12, marginTop: 2 }}>{openGroup.records.length} downloaded episode{openGroup.records.length === 1 ? "" : "s"} · subtitles saved with each episode</Text>
          </View>
        </View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 30 }}>
          {actionMessage ? <Text accessibilityLiveRegion="polite" style={{ color: CINEMAX.muted, fontSize: 12, marginTop: 10 }}>{actionMessage}</Text> : null}
          {renderSelectionBar()}
          {renderGroup(openGroup)}
        </ScrollView>
      </ScreenShell>
    );
  }

  return (
    <ScreenShell>
      <AppHeader showBack />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 30 }}>
        <Text style={{ color: CINEMAX.white, fontSize: 32, fontWeight: "900", letterSpacing: -0.6, marginTop: 8 }}>Downloads</Text>
        <Text style={{ color: CINEMAX.muted, fontSize: 14, marginTop: 4 }}>Your offline content</Text>
        <View style={{ marginTop: 18, padding: 16, borderRadius: 16, backgroundColor: CINEMAX.surface }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={{ color: CINEMAX.white, fontSize: 14, fontWeight: "800", flex: 1 }}>{deviceStorage ? `${formatBytes(storageUsed)} of ${formatBytes(deviceStorage.total)} used` : `${formatBytes(storageUsed)} downloaded`}</Text>
            {deviceStorage ? <Text style={{ color: CINEMAX.muted, fontSize: 11, fontWeight: "700" }}>{formatBytes(deviceStorage.free)} free</Text> : null}
          </View>
          {deviceStorage ? (
            <>
              <View style={{ height: 4, borderRadius: 2, backgroundColor: CINEMAX.border, marginTop: 12, overflow: "hidden" }}>
                <View style={{ width: `${Math.max(usedFraction * 100, storageUsed > 0 ? 1.5 : 0)}%`, height: 4, backgroundColor: CINEMAX.red }} />
              </View>
            </>
          ) : (
            <Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 8 }}>
              {storageUsed > 0 ? `Cinemax downloads are using ${formatBytes(storageUsed)} of device storage.` : "Nothing downloaded yet."}
            </Text>
          )}
        </View>
        <View style={{ flexDirection: "row", gap: 8, marginTop: 16 }}>
          {([["all", "All"], ["movies", "Movies"], ["series", "Series"]] as const).filter(([key]) => key === "all" || groups.some((group) => key === "series" ? group.series : !group.series)).map(([key, label]) => (
            <Pressable key={key} onPress={() => setFilter(key)} style={{ paddingHorizontal: 18, paddingVertical: 10, borderRadius: 20, backgroundColor: filter === key ? "#FFFFFF" : CINEMAX.surfaceRaised }}>
              <Text style={{ color: filter === key ? "#000000" : CINEMAX.muted, fontSize: 13, fontWeight: "800" }}>{label}</Text>
            </Pressable>
          ))}
        </View>
        {actionMessage ? <Text accessibilityLiveRegion="polite" style={{ color: CINEMAX.muted, fontSize: 12, marginTop: 10 }}>{actionMessage}</Text> : null}
        {renderSelectionBar()}
        {!selecting && (pending.length || items.length) ? <Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 10 }}>Long-press a download to select several and delete them together.</Text> : null}
        {loading ? <SkeletonRows count={3} /> : null}
        {!loading && !items.length && !pending.length ? <EmptyState icon="download" title="No downloads yet" detail="Choose a movie or episode, select a quality, and save it here for offline viewing." /> : null}
        {pending.length ? <><Text style={{ color: CINEMAX.muted, fontSize: 12, fontWeight: "900", letterSpacing: 0.8, marginTop: 24 }}>PREPARING</Text>{pending.map((entry) => { const selectKey = `pending:${entry.jobId}:${entry.episode.number}`; return (<Pressable key={`${entry.jobId}-${entry.episode.number}`} delayLongPress={350} onLongPress={() => selectKeys([selectKey])} onPress={() => { if (selecting) toggleSelected(selectKey); }} style={{ marginTop: 10, padding: 12, borderRadius: 16, backgroundColor: selected.has(selectKey) ? CINEMAX.surfaceRaised : CINEMAX.surface, borderWidth: selected.has(selectKey) ? 1.5 : 0, borderColor: CINEMAX.red, flexDirection: "row", gap: 12, alignItems: "center" }}>{renderCheckbox(selectKey)}<Image source={{ uri: artworkChain(480, entry.cover)[0] ?? entry.cover }} style={{ width: 104, height: 59, borderRadius: 8, backgroundColor: CINEMAX.surfaceRaised }} resizeMode="cover" /><View style={{ flex: 1, justifyContent: "center" }}><Text style={{ color: CINEMAX.white, fontSize: 15, fontWeight: "800" }} numberOfLines={1}>{entry.episode.title || `Episode ${entry.episode.number}`}</Text><Text style={{ color: CINEMAX.muted, fontSize: 12, marginTop: 4 }}>{entry.title} · S{String(entry.season).padStart(2, "0")}E{String(entry.episode.number).padStart(2, "0")} · {entry.episode.lastError ?? "Preparing download…"}</Text></View>{!selecting ? (<Pressable onPress={() => void act(() => removePendingQuickDownloads([{ jobId: entry.jobId, episodeNumber: entry.episode.number }]), "Removed from preparing downloads.")} hitSlop={8} style={{ width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: CINEMAX.surfaceRaised }}><Icon name="delete-outline" size={16} color={CINEMAX.muted} /></Pressable>) : null}</Pressable>); })}</> : null}
        {groups.length ? <Text style={{ color: CINEMAX.muted, fontSize: 12, fontWeight: "900", letterSpacing: 0.8, marginTop: 24 }}>{filter === "series" ? "SERIES" : filter === "movies" ? "MOVIES" : "DOWNLOADED"}</Text> : null}
        {groups.filter((group) => filter === "all" || (filter === "series" ? group.series : !group.series)).map(renderGroup)}
      </ScrollView>
    </ScreenShell>
  );
}
