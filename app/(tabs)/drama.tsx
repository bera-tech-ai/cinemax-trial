import { Image as ExpoImage } from "expo-image";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Modal, Platform, Pressable, Share, TextInput, useWindowDimensions, View, type ViewToken } from "react-native";
import { ScaledText as Text } from "@/components/scaled-text";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CINEMAX, EmptyState, Icon, ScreenShell, Wordmark } from "@/components/cinemax";
import { getActiveProfile, subscribeProfile } from "@/lib/profiles";
import { artworkChain } from "@/lib/artwork";
import { mergeDramaSearchResults, searchDramas } from "@/lib/drama-search";
import { buildDramaQueue, dramaShareUrl, extractDramaCatalogue, findDramaIndex, mergeDramaCatalogues, orderDramaCatalogueForSession, type DramaDetail, type DramaQueueItem, type DramaSeries } from "@/lib/drama-queue";
import {
  beginDramaTransition,
  createDramaFeedState,
  currentDramaIndex,
  dramaBack,
  dramaDragStarted,
  dramaEpisodeEnded,
  dramaMomentumEnded,
  dramaQueueChanged,
  dramaResolvePending,
  dramaSkip,
  dramaViewable,
  dramaWatchdog,
  mergeDramaGrowthOrder,
  nextDramaTarget,
  prevDramaTarget,
  type DramaFeedResult,
  type DramaFeedState,
} from "@/lib/drama-feed-state";
import { dramaEpisodeKey, listDramaLikes, listSavedDramaSeries, toggleDramaLike, toggleSavedDramaSeries } from "@/lib/drama-store";
import { useMovieHome, useMoviePlayback } from "@/lib/moviebox-client";
import {
  fetchDramaDetail,
  fetchPhoneDramaBatch,
  initialPhoneCatalogueState,
  loadCachedPhoneCatalogue,
  saveCachedPhoneCatalogue,
  searchPhoneDramas,
  type PhoneSourceState,
} from "@/lib/shorts-direct";

const PLAYER_REFERER = "https://123movienow.cc/";
const PLAYER_USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36";

type Mode = "for-you" | "following";

function contentTypeFor(url: string): "auto" | "hls" | "dash" {
  const clean = url.split("?", 1)[0].toLowerCase();
  if (clean.endsWith(".m3u8") || url.includes("/api/movies/hls") || url.includes("%2Fapi%2Fmovies%2Fhls")) return "hls";
  if (clean.endsWith(".mpd")) return "dash";
  return "auto";
}

function RailButton({ icon, label, active = false, red = false, onPress }: { icon: "favorite" | "favorite-border" | "bookmark" | "bookmark-border" | "share" | "fast-forward" | "fast-rewind"; label: string; active?: boolean; red?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} style={({ pressed }) => [{ alignItems: "center", gap: 3 }, pressed && { opacity: 0.7 }]}>
      <View style={{ width: red ? 54 : 48, height: red ? 54 : 48, borderRadius: 27, backgroundColor: red ? CINEMAX.red : "rgba(10,10,10,0.55)", borderWidth: red ? 0 : 1, borderColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center" }}>
        <Icon name={icon} size={red ? 27 : 24} color={active && !red ? CINEMAX.red : "#FFFFFF"} />
      </View>
      <Text style={{ color: "#FFFFFF", fontSize: 10, fontWeight: "800", textShadowColor: "rgba(0,0,0,0.9)", textShadowRadius: 4 }}>{label}</Text>
    </Pressable>
  );
}

function EpisodePageBase({ item, height, active, near, focused, liked, saved, onEnded, onToggleLike, onToggleSave, onShare, onNextDrama, onPrevDrama, onOpenSeries }: {
  item: DramaQueueItem;
  height: number;
  active: boolean;
  near: boolean;
  focused: boolean;
  liked: boolean;
  saved: boolean;
  onEnded: (key: string) => void;
  onToggleLike: (item: DramaQueueItem) => void;
  onToggleSave: (item: DramaQueueItem) => void;
  onShare: (item: DramaQueueItem) => void;
  onNextDrama: () => void;
  onPrevDrama: () => void;
  onOpenSeries: (item: DramaQueueItem) => void;
}) {
  const playback = useMoviePlayback(
    { subjectId: item.series.id, detailPath: item.detail.detailPath, season: item.season, episode: item.episode },
    { enabled: near && !item.directVideoUrl, retry: 1, staleTime: 5 * 60 * 1000 },
  );
  const stream = useMemo(() => {
    const streams = playback.data?.streams ?? [];
    return [...streams].sort((a, b) => {
      const da = a.resolution > 0 ? Math.abs(a.resolution - 720) : 10000;
      const db = b.resolution > 0 ? Math.abs(b.resolution - 720) : 10000;
      return da - db;
    })[0];
  }, [playback.data?.streams]);
  const rawUrl = item.directVideoUrl || stream?.url || "";
  const streamUrl = rawUrl.split("|")[0].trim();
  const source = streamUrl
    ? {
        uri: streamUrl,
        headers: Platform.OS === "web" ? undefined : (/cinemax\.beratech\.loc\.cc|seg\.beratech\.loc\.cc/.test(streamUrl) ? { "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36" } : { Referer: PLAYER_REFERER, Origin: PLAYER_REFERER.replace(/\/$/, ""), "User-Agent": PLAYER_USER_AGENT }),
        contentType: contentTypeFor(streamUrl),
        useCaching: false,
        metadata: { title: `${item.series.title} · Ep ${item.episode}`, artist: "Cinemax" },
      }
    : null;
  const player = useVideoPlayer(source, (instance) => { instance.timeUpdateEventInterval = 0.25; instance.loop = false; });
  const [pausedByUser, setPausedByUser] = useState(false);
  const [progress, setProgress] = useState(0);
  const [playerError, setPlayerError] = useState(false);
  // The poster stays over the video surface until playback actually starts.
  // Hiding it as soon as a stream URL exists (the old behaviour) flashed a
  // black surface on every transition while the first frame buffered.
  const [startedForUrl, setStartedForUrl] = useState("");
  const hasStarted = Boolean(streamUrl) && startedForUrl === streamUrl;
  const endedRef = useRef(false);
  // Re-activating a page (swipe back, Back button) must let it end again:
  // a stale ended flag would swallow the next genuine end event.
  useEffect(() => { if (active) endedRef.current = false; }, [active]);
  const onEndedRef = useRef(onEnded);
  useEffect(() => { onEndedRef.current = onEnded; }, [onEnded]);

  useEffect(() => {
    if (active && focused && !pausedByUser && streamUrl) {
      try { player.play(); } catch { /* player not ready yet; statusChange retries below */ }
    } else {
      try { player.pause(); } catch { /* not ready */ }
    }
  }, [active, focused, pausedByUser, player, streamUrl]);

  useEffect(() => {
    const endSub = player.addListener("playToEnd", () => {
      if (endedRef.current) return;
      endedRef.current = true;
      // Report WHICH episode ended: the parent ignores end events from
      // pre-buffered or just-left pages so they cannot advance the feed.
      onEndedRef.current(item.key);
    });
    const timeSub = player.addListener("timeUpdate", ({ currentTime }) => {
      if (currentTime > 0.05) setStartedForUrl(streamUrl);
      const duration = player.duration || 0;
      if (duration > 0) setProgress(Math.min(1, Math.max(0, currentTime / duration)));
    });
    const playingSub = player.addListener("playingChange", ({ isPlaying }) => {
      if (isPlaying) setStartedForUrl(streamUrl);
    });
    const statusSub = player.addListener("statusChange", ({ status }) => {
      if (status === "error") setPlayerError(true);
      if (status === "readyToPlay") {
        setPlayerError(false);
        if (active && focused && !pausedByUser) { try { player.play(); } catch { /* ignore */ } }
      }
    });
    return () => { endSub.remove(); timeSub.remove(); playingSub.remove(); statusSub.remove(); };
  }, [player, active, focused, pausedByUser, item.key, streamUrl]);

  const episodeCover = (item.detail.episodes[String(item.season)] ?? []).find((entry) => entry.number === item.episode)?.image;
  const poster = episodeCover || item.detail.cover || item.series.cover || item.detail.backdrop || item.series.backdrop;
  const showLoading = near && !streamUrl && (playback.isLoading || playback.isFetching);
  const showError = near && !showLoading && (playerError || (!item.directVideoUrl && (playback.isError || (playback.data && !streamUrl))));

  return (
    <View style={{ height, backgroundColor: "#000000", overflow: "hidden" }}>
      {streamUrl ? (
        // textureView: neighbouring pages overlap during a swipe, where
        // Android SurfaceView flashes black; TextureView composites with
        // the list and keeps its last frame.
        <VideoView player={player} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} nativeControls={false} contentFit="cover" allowsPictureInPicture={false} surfaceType="textureView" />
      ) : null}
      {poster && !hasStarted ? (
        <ExpoImage pointerEvents="none" source={{ uri: poster }} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, opacity: streamUrl ? 1 : 0.75 }} contentFit="cover" cachePolicy="memory-disk" />
      ) : null}
      <Pressable
        onPress={() => setPausedByUser((value) => !value)}
        style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}
        accessibilityLabel={pausedByUser ? "Play episode" : "Pause episode"}
      />
      {pausedByUser && active ? (
        <View pointerEvents="none" style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }}>
          <View style={{ width: 74, height: 74, borderRadius: 37, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center" }}>
            <Icon name="play-arrow" size={42} color="#FFFFFF" />
          </View>
        </View>
      ) : null}
      {showLoading ? (
        <View pointerEvents="none" style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center", gap: 10 }}>
          <ActivityIndicator color={CINEMAX.red} size="large" />
          <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "800" }}>Loading episode…</Text>
        </View>
      ) : null}
      {showError && active ? (
        <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center", paddingHorizontal: 36 }}>
          <Text style={{ color: "#FFFFFF", fontSize: 17, fontWeight: "900", textAlign: "center" }}>This episode could not load.</Text>
          <Pressable onPress={() => { setPlayerError(false); endedRef.current = false; if (item.directVideoUrl) { try { player.replay(); } catch { /* player will retry on status change */ } } else void playback.refetch(); }} style={{ marginTop: 14, paddingHorizontal: 20, paddingVertical: 11, borderRadius: 22, backgroundColor: "#FFFFFF" }}>
            <Text style={{ color: "#FFFFFF", fontWeight: "900" }}>Try again</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={{ position: "absolute", right: 12, bottom: 104, alignItems: "center", gap: 17 }}>
        <RailButton icon={liked ? "favorite" : "favorite-border"} label="Like" active={liked} onPress={() => onToggleLike(item)} />
        <RailButton icon={saved ? "bookmark" : "bookmark-border"} label="Save" active={saved} onPress={() => onToggleSave(item)} />
        <RailButton icon="share" label="Share" onPress={() => onShare(item)} />
        <RailButton icon="fast-rewind" label="Back" onPress={onPrevDrama} />
        <RailButton icon="fast-forward" label="Next drama" red onPress={onNextDrama} />
      </View>

      <View style={{ position: "absolute", left: 16, right: 92, bottom: 24 }}>
        <Pressable onPress={() => onOpenSeries(item)} hitSlop={6}>
          <Text style={{ color: "#FFFFFF", fontSize: 19, fontWeight: "900", textShadowColor: "rgba(0,0,0,0.9)", textShadowRadius: 6 }} numberOfLines={2}>{item.series.title}</Text>
        </Pressable>
        <Text style={{ color: CINEMAX.red, fontSize: 13, fontWeight: "900", marginTop: 5, textShadowColor: "rgba(0,0,0,0.9)", textShadowRadius: 5 }}>
          Ep {item.episode}{item.episodeTitle && item.episodeTitle !== `Episode ${item.episode}` ? ` · ${item.episodeTitle}` : ""}{item.season > 1 ? ` · Season ${item.season}` : ""}
        </Text>
        {item.detail.description ? (
          <Text style={{ color: "#F2F2F2", fontSize: 12, lineHeight: 17, marginTop: 6, textShadowColor: "rgba(0,0,0,0.9)", textShadowRadius: 5 }} numberOfLines={2}>{item.detail.description}</Text>
        ) : null}
        <View style={{ height: 3, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.28)", marginTop: 12, overflow: "hidden" }}>
          <View style={{ width: `${Math.round(progress * 100)}%`, height: "100%", backgroundColor: CINEMAX.red }} />
        </View>
      </View>
    </View>
  );
}

export const EpisodePage = memo(EpisodePageBase, (prev, next) => (
  prev.item.key === next.item.key
  && prev.height === next.height
  && prev.active === next.active
  && prev.near === next.near
  && prev.focused === next.focused
  && prev.liked === next.liked
  && prev.saved === next.saved
));

function DramaSearchCard({ item, width, liked, saved, onPress }: {
  item: DramaSeries;
  width: number;
  liked: boolean;
  saved: boolean;
  onPress: () => void;
}) {
  const candidates = artworkChain(360, item.cover, item.backdrop);
  const [attemptState, setAttemptState] = useState({ id: item.id, attempt: 0 });
  const attempt = attemptState.id === item.id ? attemptState.attempt : 0;
  const uri = candidates[attempt] ?? "";
  const meta = item.episodesTotal
    ? `${item.episodesTotal} episodes`
    : [item.genre, item.year].filter(Boolean).join(" · ") || "Short Drama";
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [{ width }, pressed && { opacity: 0.75 }]} accessibilityLabel={`Open ${item.title}`}>
      <View style={{ width, height: width * 1.42, borderRadius: 12, backgroundColor: CINEMAX.surface, overflow: "hidden", alignItems: "center", justifyContent: "center" }}>
        {uri ? (
          <ExpoImage
            source={{ uri }}
            style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}
            contentFit="cover"
            cachePolicy="memory-disk"
            transition={150}
            recyclingKey={uri}
            onError={() => setAttemptState({ id: item.id, attempt: attempt + 1 })}
          />
        ) : (
          <Icon name="movie" size={30} color={CINEMAX.muted} />
        )}
        {liked || saved ? (
          <View style={{ position: "absolute", top: 6, left: 6, flexDirection: "row", gap: 4 }}>
            {liked ? (
              <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: "rgba(5,5,5,0.72)", alignItems: "center", justifyContent: "center" }}>
                <Icon name="favorite" size={14} color={CINEMAX.red} />
              </View>
            ) : null}
            {saved ? (
              <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: "rgba(5,5,5,0.72)", alignItems: "center", justifyContent: "center" }}>
                <Icon name="bookmark" size={14} color={CINEMAX.red} />
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
      <Text style={{ color: CINEMAX.white, fontSize: 12, fontWeight: "800", marginTop: 7 }} numberOfLines={2}>{item.title}</Text>
      <Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 2 }} numberOfLines={1}>{meta}</Text>
    </Pressable>
  );
}

function DramaFeed() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ seriesId?: string; season?: string; episode?: string; nonce?: string }>();
  const homeQuery = useMovieHome({ staleTime: 5 * 60 * 1000 });
  const [mode, setMode] = useState<Mode>("for-you");
  // One random seed per app session: the For You feed order is shuffled from
  // it, so each launch opens on a different drama. Fixed for the life of the
  // screen — never reshuffled mid-session.
  const [sessionSeed] = useState(() => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
  const [extraSeries, setExtraSeries] = useState<DramaSeries | null>(null);
  const [phoneItems, setPhoneItems] = useState<DramaSeries[]>([]);
  const [phoneLoading, setPhoneLoading] = useState(false);
  const [phoneHasMore, setPhoneHasMore] = useState(false);
  const [details, setDetails] = useState<Record<string, DramaDetail>>({});
  const [likedKeys, setLikedKeys] = useState<string[]>([]);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  // Single source of truth for current episode / transition / pending:
  // lib/drama-feed-state. The ref is written synchronously on every event
  // (never lagging behind render), React state mirrors it for rendering.
  const [feed, setFeed] = useState<DramaFeedState>(createDramaFeedState);
  const feedRef = useRef(feed);
  const [pageHeight, setPageHeight] = useState(0);
  const [focused, setFocused] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [remoteMatches, setRemoteMatches] = useState<DramaSeries[]>([]);
  const [remoteStatus, setRemoteStatus] = useState<"idle" | "searching" | "done" | "error">("idle");
  const { width: windowWidth } = useWindowDimensions();
  const [failedIds, setFailedIds] = useState<string[]>([]);
  const listRef = useRef<FlatList<DramaQueueItem>>(null);
  const detailsRef = useRef<Record<string, DramaDetail>>({});
  const loadingRef = useRef<Set<string>>(new Set());
  const failedRef = useRef<Set<string>>(new Set());
  const appliedTargetRef = useRef("");
  const pageHeightRef = useRef(0);
  const currentSeriesIdRef = useRef("");
  const phoneStateRef = useRef<PhoneSourceState[] | null>(null);
  const phoneStartedRef = useRef(false);
  const phoneLoadingRef = useRef(false);
  const phoneItemsRef = useRef<DramaSeries[]>([]);
  const searchAbortRef = useRef<AbortController | null>(null);
  const searchGenerationRef = useRef(0);
  useEffect(() => { phoneItemsRef.current = phoneItems; }, [phoneItems]);

  useFocusEffect(useCallback(() => {
    setFocused(true);
    void listDramaLikes().then(setLikedKeys).catch(() => undefined);
    void listSavedDramaSeries().then(setSavedIds).catch(() => undefined);
    return () => setFocused(false);
  }, []));

  useEffect(() => {
    void listDramaLikes().then(setLikedKeys).catch(() => undefined);
    void listSavedDramaSeries().then(setSavedIds).catch(() => undefined);
  }, []);

  const serverCatalogue = useMemo(() => extractDramaCatalogue(homeQuery.data), [homeQuery.data]);
  const mergedCatalogue = useMemo(
    () => mergeDramaCatalogues(serverCatalogue, phoneItems),
    [serverCatalogue, phoneItems],
  );
  // Stable order: Following list and deep-link lookup.
  const catalogue = useMemo(() => {
    if (extraSeries && !mergedCatalogue.some((item) => item.id === extraSeries.id)) return [extraSeries, ...mergedCatalogue];
    return mergedCatalogue;
  }, [mergedCatalogue, extraSeries]);
  // For You order: shuffled per session (random starting drama), merged
  // statefully so growth batches slot in at random positions but are
  // clamped after the current series — new series ahead of the playing
  // episode would shift its scroll offset and flash another drama.
  const [forYouCatalogue, setForYouCatalogue] = useState<DramaSeries[]>([]);
  useEffect(() => {
    const shuffled = orderDramaCatalogueForSession(mergedCatalogue, sessionSeed);
    const withExtra = extraSeries && !shuffled.some((item) => item.id === extraSeries.id)
      ? [extraSeries, ...shuffled]
      : shuffled;
    setForYouCatalogue((previous) => mergeDramaGrowthOrder(previous, withExtra, currentSeriesIdRef.current));
  }, [mergedCatalogue, extraSeries, sessionSeed]);

  const visibleCatalogue = useMemo(
    () => (mode === "following" ? catalogue.filter((item) => savedIds.includes(item.id)) : forYouCatalogue),
    [catalogue, forYouCatalogue, mode, savedIds],
  );

  const queue = useMemo(() => buildDramaQueue(visibleCatalogue, details), [visibleCatalogue, details]);
  const queueItems = useMemo(
    () => queue.map((item) => ({ key: item.key, seriesId: item.series.id })),
    [queue],
  );
  const queueRef = useRef<DramaQueueItem[]>([]);
  const queueItemsRef = useRef<{ key: string; seriesId: string }[]>([]);
  // Synchronous ref mirrors: event handlers and layout effects must see
  // this render's queue, not last render's.
  queueRef.current = queue;
  queueItemsRef.current = queueItems;
  const currentIndex = queue.length ? currentDramaIndex(feed, queueItems) : 0;
  const pendingAction = feed.pending;
  currentSeriesIdRef.current = queue[currentIndex]?.series.id ?? currentSeriesIdRef.current;

  const doScroll = useCallback((index: number, animated: boolean) => {
    // Bounds-checked exact-offset scroll. Animated only for adjacent
    // pages (decided by the state machine): animating a Next-drama jump
    // rushes flickering through every episode in between.
    if (index < 0 || index >= queueRef.current.length || pageHeightRef.current <= 0) return;
    const offset = index * pageHeightRef.current;
    requestAnimationFrame(() => {
      try { listRef.current?.scrollToOffset({ offset, animated }); } catch { /* list not laid out yet */ }
    });
  }, []);

  const applyFeed = useCallback((result: DramaFeedResult) => {
    feedRef.current = result.state;
    setFeed(result.state);
    if (result.effect?.type === "scroll") doScroll(result.effect.index, result.effect.animated);
  }, [doScroll]);

  const loadDetail = useCallback(async (series: DramaSeries): Promise<DramaDetail | null> => {
    const seriesId = series.id;
    if (detailsRef.current[seriesId]) return detailsRef.current[seriesId];
    if (loadingRef.current.has(seriesId) || failedRef.current.has(seriesId)) return null;
    loadingRef.current.add(seriesId);
    try {
      const detail = await fetchDramaDetail(series);
      detailsRef.current = { ...detailsRef.current, [seriesId]: detail };
      setDetails(detailsRef.current);
      return detail;
    } catch {
      failedRef.current.add(seriesId);
      setFailedIds((current) => (current.includes(seriesId) ? current : [...current, seriesId]));
      return null;
    } finally {
      loadingRef.current.delete(seriesId);
    }
  }, []);

  // Phone-direct catalogue: cached discoveries first (instant depth), then a
  // live batch from the phone. Any failure leaves the server row in place —
  // the tab is never empty because the phone path failed.
  const loadPhoneBatch = useCallback(async (initial: boolean) => {
    if (phoneLoadingRef.current) return;
    phoneLoadingRef.current = true;
    setPhoneLoading(true);
    try {
      if (!phoneStateRef.current) phoneStateRef.current = await initialPhoneCatalogueState();
      const seenIds = new Set<string>([
        ...extractDramaCatalogue(homeQuery.data).map((item) => item.id),
        ...phoneItemsRef.current.map((item) => item.id),
      ]);
      const mergePhoneItems = (live: DramaSeries[]) => {
        setPhoneItems((current) => {
          const ids = new Set(live.map((item) => item.id));
          return [...live, ...current.filter((item) => !ids.has(item.id))];
        });
      };
      const batch = await fetchPhoneDramaBatch({
        state: phoneStateRef.current,
        seenIds,
        targetEnglish: initial ? 48 : 36,
        maxPagesPerSource: initial ? 12 : 10,
        onItems: mergePhoneItems,
      });
      phoneStateRef.current = batch.state;
      setPhoneHasMore(batch.hasMore);
      mergePhoneItems(batch.items);
      void saveCachedPhoneCatalogue([...batch.items, ...phoneItemsRef.current]);
    } catch {
      setPhoneHasMore(false);
    } finally {
      phoneLoadingRef.current = false;
      setPhoneLoading(false);
    }
  }, [homeQuery.data]);

  useEffect(() => {
    if (phoneStartedRef.current) return;
    phoneStartedRef.current = true;
    void (async () => {
      const cached = await loadCachedPhoneCatalogue();
      if (cached.length) setPhoneItems((current) => (current.length ? current : cached));
      await loadPhoneBatch(true);
    })();
  }, [loadPhoneBatch]);

  const goToIndex = useCallback((index: number, animated = true, force = false) => {
    applyFeed(beginDramaTransition(feedRef.current, queueItemsRef.current, index, Date.now(), { animated, force }));
  }, [applyFeed]);

  // Deep-link / series-page target: jump to that exact episode once it is in the queue.
  useEffect(() => {
    const seriesId = String(params.seriesId ?? "");
    if (!seriesId) return;
    const season = Number(params.season ?? 1) || 1;
    const episode = Number(params.episode ?? 1) || 1;
    const targetKey = `${seriesId}|${season}|${episode}|${params.nonce ?? ""}`;
    if (appliedTargetRef.current === targetKey) return;
    if (mode !== "for-you") setMode("for-you");
    if (!catalogue.some((item) => item.id === seriesId) && extraSeries?.id !== seriesId) {
      void loadDetail({
        id: seriesId, title: "", cover: "", backdrop: "", year: "", rating: "", description: "",
        genre: "Short Drama", isSeries: true, hasResource: true, source: "phone",
      }).then((detail) => {
        if (detail) setExtraSeries({ ...detail, source: "phone" });
      });
      return;
    }
    const index = findDramaIndex(queue, seriesId, season, episode);
    if (index >= 0 && pageHeight > 0) {
      appliedTargetRef.current = targetKey;
      goToIndex(index, false, true);
    } else if (!details[seriesId]) {
      const target = catalogue.find((item) => item.id === seriesId);
      if (target) void loadDetail(target);
    }
  }, [params.seriesId, params.season, params.episode, params.nonce, catalogue, extraSeries, queue, pageHeight, details, loadDetail, mode, goToIndex]);

  const allVisibleLoaded = visibleCatalogue.length > 0 &&
    visibleCatalogue.every((item) => details[item.id] || failedIds.includes(item.id)) &&
    (mode === "following" || (!phoneHasMore && !phoneLoading));

  // Load details in a window around the current series (the catalogue can
  // hold 100+ series now; loading every detail up front would stall the
  // feed). Failed series are skipped by the queue, and the window anchor
  // moves past them so the feed always progresses.
  const currentSeriesId = queue[currentIndex]?.series.id;
  useEffect(() => {
    if (!visibleCatalogue.length) return;
    let anchorIndex = currentSeriesId ? visibleCatalogue.findIndex((item) => item.id === currentSeriesId) : -1;
    if (anchorIndex < 0) {
      anchorIndex = visibleCatalogue.findIndex((item) => !detailsRef.current[item.id] && !failedRef.current.has(item.id));
    }
    if (anchorIndex < 0) return;
    const unresolved = (item: DramaSeries) => !detailsRef.current[item.id] && !failedRef.current.has(item.id);
    const windowItems = visibleCatalogue.slice(Math.max(0, anchorIndex - 1), anchorIndex + 6).filter(unresolved);
    // A pending advance/skip whose next series all failed must keep reaching
    // further into the catalogue instead of waiting forever.
    if (pendingAction) {
      for (const item of visibleCatalogue.slice(anchorIndex + 6).filter(unresolved).slice(0, 6)) {
        if (!windowItems.some((entry) => entry.id === item.id)) windowItems.push(item);
      }
    }
    if (!windowItems.length) return;
    let cancelled = false;
    void (async () => {
      if (!currentSeriesId) {
        // Initial load: the shuffled first series may be a slow
        // phone-discovered one, so race a wider batch in parallel — the
        // first few in feed order plus a couple of proven server-row
        // series wherever the shuffle placed them. Whichever resolves
        // first starts the feed (queue order is still the shuffled order,
        // and the current-episode key keeps the viewer put when earlier
        // series land), so a slow or unplayable opener never leaves a
        // stuck first screen.
        const firstFew = windowItems.slice(0, 4);
        const serverPicks = visibleCatalogue
          .filter((item) => item.source === "server" && unresolved(item) && !firstFew.some((entry) => entry.id === item.id))
          .slice(0, 2);
        await Promise.all([...firstFew, ...serverPicks].map((item) => loadDetail(item)));
        return;
      }
      await Promise.all(windowItems.slice(0, 3).map((item) => loadDetail(item)));
      for (const item of windowItems.slice(3)) {
        if (cancelled) return;
        await loadDetail(item);
      }
    })();
    return () => { cancelled = true; };
  }, [visibleCatalogue, currentSeriesId, details, failedIds, pendingAction, loadDetail]);

  // Grow the catalogue as the user approaches its end.
  const currentCatalogueIndex = currentSeriesId ? visibleCatalogue.findIndex((item) => item.id === currentSeriesId) : -1;
  useEffect(() => {
    if (mode !== "for-you" || !phoneHasMore || phoneLoading) return;
    const nearEnd = currentCatalogueIndex >= 0 && currentCatalogueIndex >= visibleCatalogue.length - 8;
    const emptyAndResolved = !queue.length && visibleCatalogue.length > 0 &&
      visibleCatalogue.every((item) => details[item.id] || failedIds.includes(item.id));
    if (nearEnd || emptyAndResolved) void loadPhoneBatch(false);
  }, [mode, phoneHasMore, phoneLoading, currentCatalogueIndex, visibleCatalogue, queue.length, details, failedIds, loadPhoneBatch]);

  // Queue changed under the feed (growth, a detail landing, Following
  // unsave, mode switch): reconcile deterministically by key before paint.
  // Growth is clamped after the current series, so this is the safety net,
  // not the mechanism — it follows the current key if its offset moved and
  // picks the episode that slid into place if current was removed.
  useLayoutEffect(() => {
    applyFeed(dramaQueueChanged(feedRef.current, queueItems, Date.now()));
  }, [queueItems, applyFeed]);

  // Transition watchdog: if landing never reports (stale momentum, list
  // swallowed the scroll), re-scroll to the target — never accept the old
  // page as current.
  useEffect(() => {
    const timer = setInterval(() => {
      if (feedRef.current.transition) {
        applyFeed(dramaWatchdog(feedRef.current, queueItemsRef.current, Date.now()));
      }
    }, 500);
    return () => clearInterval(timer);
  }, [applyFeed]);

  // Page height known/changed (first layout, rotation): land exactly on
  // the current episode at the new height.
  const lastPageHeightRef = useRef(0);
  useEffect(() => {
    if (pageHeight <= 0 || pageHeight === lastPageHeightRef.current) return;
    lastPageHeightRef.current = pageHeight;
    doScroll(currentDramaIndex(feedRef.current, queueItemsRef.current), false);
  }, [pageHeight, doScroll]);

  const advance = useCallback((endedKey: string) => {
    applyFeed(dramaEpisodeEnded(feedRef.current, queueItemsRef.current, endedKey, Date.now(), allVisibleLoaded));
  }, [allVisibleLoaded, applyFeed]);

  const skipDrama = useCallback(() => {
    applyFeed(dramaSkip(feedRef.current, queueItemsRef.current, Date.now(), allVisibleLoaded));
  }, [allVisibleLoaded, applyFeed]);

  const backDrama = useCallback(() => {
    applyFeed(dramaBack(feedRef.current, queueItemsRef.current, Date.now()));
  }, [applyFeed]);

  useEffect(() => {
    if (!feed.pending) return;
    applyFeed(dramaResolvePending(feedRef.current, queueItemsRef.current, Date.now(), allVisibleLoaded));
  }, [feed.pending, queue, allVisibleLoaded, applyFeed]);

  // Pre-buffer the Next/Back target first episodes: those pages sit a
  // whole series away (outside the list window, mounted cold on tap), so
  // warm their playback lookup now and the jump lands on a ready stream
  // behind the poster instead of a loading glitch.
  const nextTargetIndex = nextDramaTarget(feed, queueItems);
  const prevTargetIndex = prevDramaTarget(feed, queueItems);
  const nextTargetItem = nextTargetIndex >= 0 ? queue[nextTargetIndex] : undefined;
  const prevTargetItem = prevTargetIndex >= 0 ? queue[prevTargetIndex] : undefined;
  useMoviePlayback(
    { subjectId: nextTargetItem?.series.id ?? "", detailPath: nextTargetItem?.detail.detailPath ?? "", season: nextTargetItem?.season ?? 1, episode: nextTargetItem?.episode ?? 1 },
    { enabled: Boolean(nextTargetItem && !nextTargetItem.directVideoUrl), retry: 1, staleTime: 5 * 60 * 1000 },
  );
  useMoviePlayback(
    { subjectId: prevTargetItem?.series.id ?? "", detailPath: prevTargetItem?.detail.detailPath ?? "", season: prevTargetItem?.season ?? 1, episode: prevTargetItem?.episode ?? 1 },
    { enabled: Boolean(prevTargetItem && !prevTargetItem.directVideoUrl), retry: 1, staleTime: 5 * 60 * 1000 },
  );

  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const first = viewableItems.find((entry) => entry.isViewable && typeof entry.index === "number");
    if (!first || typeof first.index !== "number") return;
    // The state machine decides: target lands the transition, stale pages
    // are ignored however late, otherwise this is a swipe settling.
    const result = dramaViewable(feedRef.current, queueItemsRef.current, first.index);
    feedRef.current = result.state;
    setFeed(result.state);
  }).current;

  const switchMode = (next: Mode) => {
    if (next === mode) return;
    setMode(next);
    // Deterministic reset: no current key, so queue reconciliation adopts
    // the new mode's first episode and scrolls to the top.
    const reset: DramaFeedState = { ...createDramaFeedState(), lastTransitionAt: Date.now() };
    feedRef.current = reset;
    setFeed(reset);
    requestAnimationFrame(() => { try { listRef.current?.scrollToOffset({ offset: 0, animated: false }); } catch { /* ignore */ } });
  };

  const shareItem = useCallback(async (item: DramaQueueItem) => {
    const url = dramaShareUrl(item.series.id, item.episode, item.season);
    try {
      await Share.share({
        title: `${item.series.title} \u00b7 Ep ${item.episode}`,
        message: `${item.series.title} \u00b7 Ep ${item.episode} \u2014 watch free on Cinemax\n${url}`,
        url,
      });
    } catch { /* user dismissed the share sheet */ }
  }, []);

  const toggleLike = useCallback((item: DramaQueueItem) => {
    void toggleDramaLike(item.series.id, item.season, item.episode).then(setLikedKeys).catch(() => undefined);
  }, []);
  const toggleSave = useCallback((item: DramaQueueItem) => {
    void toggleSavedDramaSeries(item.series.id).then(setSavedIds).catch(() => undefined);
  }, []);
  const openSeries = useCallback((item: DramaQueueItem) => {
    router.push({ pathname: "/drama-series/[id]", params: {
      id: item.series.id, season: String(item.season), episode: String(item.episode),
      title: item.series.title, cover: item.series.cover, source: item.series.source ?? "",
      episodesTotal: item.series.episodesTotal ? String(item.series.episodesTotal) : "",
    } });
  }, [router]);

  /* ---------------------------------------------------------------- */
  /* Drama-only search: instant local matches + phone-direct depth.   */
  /* The provider's normal search does not index short dramas, so     */
  /* depth comes from paging the phone-direct catalogue sources.      */
  /* ---------------------------------------------------------------- */
  const searchPool = useMemo(
    () => catalogue.map((item) => {
      const detail = details[item.id];
      const total = detail ? detail.seasons.reduce((sum, season) => sum + season.maxEpisode, 0) : 0;
      return total > 0 && !item.episodesTotal ? { ...item, episodesTotal: total } : item;
    }),
    [catalogue, details],
  );
  const trimmedQuery = searchQuery.trim();
  const localResults = useMemo(() => searchDramas(searchPool, trimmedQuery), [searchPool, trimmedQuery]);
  const searchResults = useMemo(
    () => mergeDramaSearchResults(localResults, remoteMatches, trimmedQuery),
    [localResults, remoteMatches, trimmedQuery],
  );
  const likedSeriesIds = useMemo(() => new Set(likedKeys.map((key) => key.split("|")[0])), [likedKeys]);
  const savedSeries = useMemo(() => searchPool.filter((item) => savedIds.includes(item.id)), [searchPool, savedIds]);

  const closeSearch = useCallback(() => {
    searchGenerationRef.current += 1;
    searchAbortRef.current?.abort();
    searchAbortRef.current = null;
    setRemoteStatus("idle");
    setSearchOpen(false);
  }, []);

  const openSearch = useCallback(() => {
    void listDramaLikes().then(setLikedKeys).catch(() => undefined);
    void listSavedDramaSeries().then(setSavedIds).catch(() => undefined);
    setSearchOpen(true);
  }, []);

  // Debounced phone-direct depth search. Local results above are instant;
  // this pages the catalogue sources for titles not yet on the phone.
  // Aborted whenever the query changes or search closes, so it can never
  // disturb the feed session underneath.
  useEffect(() => {
    if (!searchOpen || trimmedQuery.length < 2) return;
    const generation = ++searchGenerationRef.current;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      searchAbortRef.current?.abort();
      searchAbortRef.current = controller;
      setRemoteStatus("searching");
      void searchPhoneDramas(trimmedQuery, {
        signal: controller.signal,
        onMatches: (matches) => {
          if (searchGenerationRef.current === generation) setRemoteMatches(matches);
        },
      }).then((result) => {
        if (searchGenerationRef.current !== generation) return;
        setRemoteMatches(result.matches);
        setRemoteStatus("done");
        // Keep discoveries: matches join the catalogue (stable session
        // ranks mean the playing episode is never yanked) and everything
        // seen is cached, so Following and future searches know them.
        if (result.matches.length) {
          setPhoneItems((current) => {
            const ids = new Set(current.map((item) => item.id));
            return [...result.matches.filter((item) => !ids.has(item.id)), ...current];
          });
        }
        void saveCachedPhoneCatalogue([...result.matches, ...result.discovered, ...phoneItemsRef.current]);
      }).catch(() => {
        if (searchGenerationRef.current === generation) setRemoteStatus("error");
      });
    }, 600);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchOpen, trimmedQuery]);

  const openSearchResult = (item: DramaSeries) => {
    closeSearch();
    router.push({ pathname: "/drama-series/[id]", params: {
      id: item.id, season: "1", episode: "1",
      title: item.title, cover: item.cover, source: item.source ?? "",
      episodesTotal: item.episodesTotal ? String(item.episodesTotal) : "",
    } });
  };

  const searchCardWidth = Math.floor((windowWidth - 32 - 16) / 3);
  const showingSaved = trimmedQuery.length === 0;
  const searchData = showingSaved ? savedSeries : searchResults;

  const searchOverlay = (
    <Modal visible={searchOpen} animationType="slide" onRequestClose={closeSearch}>
      <View style={{ flex: 1, backgroundColor: CINEMAX.bg, paddingTop: insets.top + 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14 }}>
          <Pressable onPress={closeSearch} hitSlop={10} accessibilityLabel="Back to drama feed" style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: CINEMAX.surfaceRaised, alignItems: "center", justifyContent: "center" }}>
            <Icon name="arrow-back" size={22} color="#FFFFFF" />
          </Pressable>
          <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, borderRadius: 20, backgroundColor: CINEMAX.surfaceRaised, borderWidth: 1, borderColor: CINEMAX.border }}>
            <Icon name="search" size={20} color={CINEMAX.muted} />
            <TextInput
              value={searchQuery}
              onChangeText={(value) => { setSearchQuery(value); setRemoteMatches([]); setRemoteStatus("idle"); }}
              autoFocus
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              placeholder="Search short dramas"
              placeholderTextColor={CINEMAX.muted}
              style={{ flex: 1, color: CINEMAX.white, paddingVertical: 12, fontSize: 15 }}
            />
            {searchQuery ? (
              <Pressable onPress={() => { setSearchQuery(""); setRemoteMatches([]); setRemoteStatus("idle"); }} hitSlop={8} accessibilityLabel="Clear search">
                <Icon name="close" size={20} color={CINEMAX.muted} />
              </Pressable>
            ) : null}
          </View>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 18, marginTop: 16, marginBottom: 4 }}>
          <Text style={{ color: CINEMAX.white, fontSize: 17, fontWeight: "900" }}>
            {showingSaved ? (savedSeries.length ? "Your saved dramas" : "Search short dramas") : `${searchResults.length} drama${searchResults.length === 1 ? "" : "s"}`}
          </Text>
          {remoteStatus === "searching" ? (
            <>
              <ActivityIndicator color={CINEMAX.red} size="small" />
              <Text style={{ color: CINEMAX.muted, fontSize: 12, fontWeight: "700" }}>Searching more dramas…</Text>
            </>
          ) : null}
        </View>
        {remoteStatus === "error" && !showingSaved ? (
          <Text style={{ color: CINEMAX.muted, fontSize: 12, paddingHorizontal: 18, marginTop: 2 }}>
            Couldn&apos;t search further right now — showing dramas already on this phone.
          </Text>
        ) : null}

        <FlatList
          data={searchData}
          keyExtractor={(item) => item.id}
          numColumns={3}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 34, flexGrow: 1 }}
          columnWrapperStyle={{ gap: 8, marginBottom: 16 }}
          ListEmptyComponent={(
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 32, paddingTop: 60 }}>
              {showingSaved ? (
                <>
                  <Icon name="search" size={42} color={CINEMAX.red} />
                  <Text style={{ color: CINEMAX.white, fontSize: 18, fontWeight: "900", marginTop: 14, textAlign: "center" }}>Find a short drama</Text>
                  <Text style={{ color: CINEMAX.muted, fontSize: 13, lineHeight: 19, marginTop: 8, textAlign: "center" }}>Search by title — try “mafia”, “bride” or “dragon”. Only short dramas are searched here.</Text>
                </>
              ) : trimmedQuery.length < 2 ? (
                <>
                  <Icon name="search" size={42} color={CINEMAX.red} />
                  <Text style={{ color: CINEMAX.white, fontSize: 18, fontWeight: "900", marginTop: 14, textAlign: "center" }}>Keep typing…</Text>
                  <Text style={{ color: CINEMAX.muted, fontSize: 13, lineHeight: 19, marginTop: 8, textAlign: "center" }}>Type at least two letters of the drama title.</Text>
                </>
              ) : remoteStatus === "searching" ? (
                <>
                  <ActivityIndicator color={CINEMAX.red} size="large" />
                  <Text style={{ color: CINEMAX.white, fontSize: 16, fontWeight: "900", marginTop: 14, textAlign: "center" }}>Searching short dramas…</Text>
                </>
              ) : (
                <>
                  <Icon name="search-off" size={42} color={CINEMAX.red} />
                  <Text style={{ color: CINEMAX.white, fontSize: 18, fontWeight: "900", marginTop: 14, textAlign: "center" }}>No dramas found for “{trimmedQuery}”</Text>
                  <Text style={{ color: CINEMAX.muted, fontSize: 13, lineHeight: 19, marginTop: 8, textAlign: "center" }}>Try a shorter title or a different word.</Text>
                </>
              )}
            </View>
          )}
          renderItem={({ item }) => (
            <DramaSearchCard
              item={item}
              width={searchCardWidth}
              liked={likedSeriesIds.has(item.id)}
              saved={savedIds.includes(item.id)}
              onPress={() => openSearchResult(item)}
            />
          )}
        />
      </View>
    </Modal>
  );

  const header = (
    <View style={{ position: "absolute", top: insets.top + 8, left: 14, right: 14, zIndex: 5, flexDirection: "row", alignItems: "center" }}>
      <Wordmark compact />
      <View style={{ flex: 1, flexDirection: "row", justifyContent: "center", gap: 22 }}>
        {(["following", "for-you"] as Mode[]).map((value) => (
          <Pressable key={value} onPress={() => switchMode(value)} hitSlop={8} style={{ paddingBottom: 5, borderBottomWidth: 3, borderBottomColor: mode === value ? CINEMAX.red : "transparent" }}>
            <Text style={{ color: mode === value ? "#FFFFFF" : "rgba(255,255,255,0.72)", fontSize: 15, fontWeight: "900", textShadowColor: "rgba(0,0,0,0.9)", textShadowRadius: 5 }}>
              {value === "following" ? "Following" : "For You"}
            </Text>
          </Pressable>
        ))}
      </View>
      <Pressable onPress={openSearch} hitSlop={10} accessibilityLabel="Search short dramas" style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: "rgba(10,10,10,0.45)", alignItems: "center", justifyContent: "center" }}>
        <Icon name="search" size={22} color="#FFFFFF" />
      </Pressable>
    </View>
  );

  if (!queue.length) {
    const followingEmpty = mode === "following" && catalogue.length > 0 && !visibleCatalogue.length;
    return (
      <View style={{ flex: 1, backgroundColor: CINEMAX.bg }}>
        {header}
        {searchOverlay}
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 36 }}>
          {homeQuery.isLoading || (catalogue.length > 0 && !allVisibleLoaded && !followingEmpty) ? (
            <>
              <ActivityIndicator color={CINEMAX.red} size="large" />
              <Text style={{ color: CINEMAX.white, fontSize: 17, fontWeight: "900", marginTop: 16 }}>Loading short dramas…</Text>
            </>
          ) : followingEmpty ? (
            <>
              <Icon name="bookmark-border" size={44} color={CINEMAX.red} />
              <Text style={{ color: CINEMAX.white, fontSize: 19, fontWeight: "900", marginTop: 14, textAlign: "center" }}>No saved dramas yet</Text>
              <Text style={{ color: CINEMAX.muted, fontSize: 13, lineHeight: 19, marginTop: 8, textAlign: "center" }}>Tap Save on any drama and it will live here in Following.</Text>
              <Pressable onPress={() => switchMode("for-you")} style={{ marginTop: 18, paddingHorizontal: 22, paddingVertical: 12, borderRadius: 24, backgroundColor: "#FFFFFF" }}>
                <Text style={{ color: "#FFFFFF", fontWeight: "900" }}>Watch For You</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={{ color: CINEMAX.white, fontSize: 19, fontWeight: "900", textAlign: "center" }}>Short dramas are unavailable right now.</Text>
              <Text style={{ color: CINEMAX.muted, fontSize: 13, lineHeight: 19, marginTop: 8, textAlign: "center" }}>Check your connection and try again.</Text>
              <Pressable onPress={() => { void homeQuery.refetch(); phoneStateRef.current = null; void loadPhoneBatch(true); }} style={{ marginTop: 18, paddingHorizontal: 22, paddingVertical: 12, borderRadius: 24, backgroundColor: "#FFFFFF" }}>
                <Text style={{ color: "#FFFFFF", fontWeight: "900" }}>Try again</Text>
              </Pressable>
            </>
          )}
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: "#000000" }} onLayout={(event) => { pageHeightRef.current = event.nativeEvent.layout.height; setPageHeight(event.nativeEvent.layout.height); }}>
      {pageHeight > 0 ? (
        <FlatList
          ref={listRef}
          data={queue}
          keyExtractor={(item) => item.key}
          pagingEnabled
          snapToInterval={pageHeight}
          decelerationRate="fast"
          showsVerticalScrollIndicator={false}
          getItemLayout={(_, index) => ({ length: pageHeight, offset: pageHeight * index, index })}
          initialNumToRender={1}
          maxToRenderPerBatch={2}
          windowSize={3}
          removeClippedSubviews={false}
          onViewableItemsChanged={onViewableItemsChanged}
          viewabilityConfig={{ itemVisiblePercentThreshold: 80 }}
          onScrollBeginDrag={() => {
            const dragged = dramaDragStarted(feedRef.current);
            feedRef.current = dragged;
            setFeed(dragged);
          }}
          onMomentumScrollEnd={(event) => {
            // Guarded by the state machine: a stale settle at the old page
            // during a programmatic transition re-scrolls to the target
            // instead of stealing current back (the next/back glitch).
            const index = Math.round(event.nativeEvent.contentOffset.y / pageHeight);
            applyFeed(dramaMomentumEnded(feedRef.current, queueItemsRef.current, index, Date.now()));
          }}
          renderItem={({ item, index }) => (
            <EpisodePage
              item={item}
              height={pageHeight}
              active={index === currentIndex}
              near={Math.abs(index - currentIndex) <= 1 || index === nextTargetIndex || index === prevTargetIndex}
              focused={focused && !searchOpen}
              liked={likedKeys.includes(dramaEpisodeKey(item.series.id, item.season, item.episode))}
              saved={savedIds.includes(item.series.id)}
              onEnded={advance}
              onToggleLike={toggleLike}
              onToggleSave={toggleSave}
              onShare={shareItem}
              onNextDrama={skipDrama}
              onPrevDrama={backDrama}
              onOpenSeries={openSeries}
            />
          )}
        />
      ) : null}
      {header}
      {searchOverlay}
      {pendingAction ? (
        <View pointerEvents="none" style={{ position: "absolute", top: insets.top + 58, alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18, backgroundColor: "rgba(10,10,10,0.72)" }}>
          <ActivityIndicator color={CINEMAX.red} size="small" />
          <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "800" }}>{pendingAction === "skip" ? "Finding the next drama…" : "Loading the next episode…"}</Text>
        </View>
      ) : null}
    </View>
  );
}

export default function DramaScreen() {
  const [kids, setKids] = useState<boolean | null>(null);
  useEffect(() => {
    void getActiveProfile().then((profile) => setKids(profile.kids)).catch(() => setKids(false));
    return subscribeProfile((profile) => setKids(profile.kids));
  }, []);
  if (kids) {
    return (
      <ScreenShell>
        <EmptyState icon="child-care" title="Kids profile" detail="Short dramas are hidden on the Kids profile. Switch profile from the avatar to watch." />
      </ScreenShell>
    );
  }
  return <DramaFeed />;
}
