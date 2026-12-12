import { Image as ExpoImage } from "expo-image";
import { useFocusEffect } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Platform, Pressable, View, useWindowDimensions, type ViewToken } from "react-native";
import { ScaledText as Text } from "@/components/scaled-text";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { CINEMAX, Icon } from "@/components/cinemax";
import { HeroFestiveOverlay } from "@/components/festive";
import { artworkChain } from "@/lib/artwork";
import { fetchMovieDetail } from "@/lib/moviebox-client";
import type { MovieDetail, MovieTitle } from "@shared/moviebox";

/**
 * MovieBox-style home hero: a swipeable carousel of featured titles.
 * Each slide shows the title's real backdrop first; a few seconds in, the
 * muted trailer auto-plays inside the hero (active slide only, paused when
 * Home loses focus or the hero scrolls off-screen). The slide holds while
 * its trailer plays and advances when it ends; titles without a trailer
 * advance on a long timer. Artwork is never a stock placeholder: backdrop,
 * then cover (blurred fill + sharp poster), then detail artwork, then a
 * plain dark panel carrying the title.
 */

const HERO_HEIGHT = 360;
const TRAILER_DELAY_MS = 4_500;
const NO_TRAILER_ADVANCE_MS = 8_000;
const DETAIL_WAIT_ADVANCE_MS = 12_000;
const TRAILER_ERROR_ADVANCE_MS = 4_000;
const VIEWABILITY_CONFIG = { itemVisiblePercentThreshold: 60 };

function HeroTrailer({ uri, onEnded, onError }: { uri: string; onEnded: () => void; onError: () => void }) {
  const source = useMemo(
    () => ({ uri, contentType: "auto" as const, useCaching: Platform.OS !== "web" }),
    [uri],
  );
  const player = useVideoPlayer(source, (instance) => {
    instance.muted = true;
    instance.loop = false;
    instance.play();
  });
  const callbacks = useRef({ onEnded, onError });
  useEffect(() => {
    callbacks.current = { onEnded, onError };
  }, [onEnded, onError]);

  useEffect(() => {
    const endSub = player.addListener("playToEnd", () => callbacks.current.onEnded());
    const statusSub = player.addListener("statusChange", ({ status }) => {
      if (status === "error") callbacks.current.onError();
      if (status === "readyToPlay") {
        try {
          player.muted = true;
          player.play();
        } catch {
          // Player not ready yet; the next status change retries.
        }
      }
    });
    return () => {
      endSub.remove();
      statusSub.remove();
      try {
        player.pause();
      } catch {
        // Already released.
      }
    };
  }, [player]);

  return (
    <VideoView
      player={player}
      style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}
      nativeControls={false}
      contentFit="cover"
      allowsPictureInPicture={false}
      pointerEvents="none"
    />
  );
}

function HeroSlide({
  title,
  detail,
  width,
  trailerPlaying,
  onPress,
  onTrailerEnded,
  onTrailerError,
}: {
  title: MovieTitle;
  detail?: MovieDetail | null;
  width: number;
  trailerPlaying: boolean;
  onPress: () => void;
  onTrailerEnded: () => void;
  onTrailerError: () => void;
}) {
  const backdrops = artworkChain(1280, title.backdrop, detail?.backdrop);
  const covers = artworkChain(720, title.cover, detail?.cover);
  const [backdropAttempt, setBackdropAttempt] = useState(0);
  const [coverAttempt, setCoverAttempt] = useState(0);
  const backdrop = backdrops[backdropAttempt] ?? "";
  const cover = covers[coverAttempt] ?? "";
  const genre = title.genre || detail?.genres?.join(", ") || "";
  const subtitle = [title.year, genre, title.rating ? `★ ${title.rating}` : ""].filter(Boolean).join(" · ");

  return (
    <View style={{ width, height: HERO_HEIGHT, backgroundColor: CINEMAX.surface, overflow: "hidden" }}>
      {backdrop ? (
        <ExpoImage
          source={{ uri: backdrop }}
          style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={200}
          priority="high"
          recyclingKey={backdrop}
          onError={() => setBackdropAttempt((value) => value + 1)}
        />
      ) : cover ? (
        <>
          {/* No backdrop: blurred cover fill behind the sharp poster. */}
          <ExpoImage
            source={{ uri: cover }}
            style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}
            contentFit="cover"
            cachePolicy="memory-disk"
            blurRadius={24}
            recyclingKey={`blur-${cover}`}
          />
          <View pointerEvents="none" style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: "rgba(0,0,0,0.45)" }} />
          <ExpoImage
            source={{ uri: cover }}
            style={{ position: "absolute", top: 0, right: 0, bottom: 0, width: Math.min(190, width * 0.46) }}
            contentFit="cover"
            cachePolicy="memory-disk"
            transition={200}
            priority="high"
            recyclingKey={cover}
            onError={() => setCoverAttempt((value) => value + 1)}
          />
        </>
      ) : (
        <View pointerEvents="none" style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "flex-end", justifyContent: "center", paddingRight: 28 }}>
          <Icon name="movie" size={120} color="rgba(255,21,27,0.35)" />
        </View>
      )}

      {trailerPlaying && detail?.trailerUrl ? (
        <HeroTrailer uri={detail.trailerUrl} onEnded={onTrailerEnded} onError={onTrailerError} />
      ) : null}

      <Svg pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: 0 }} width={width} height={HERO_HEIGHT * 0.68}>
        <Defs>
          <LinearGradient id="heroFade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#000000" stopOpacity="0" />
            <Stop offset="0.55" stopColor="#000000" stopOpacity="0.45" />
            <Stop offset="1" stopColor="#000000" stopOpacity="0.88" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width={width} height={HERO_HEIGHT * 0.68} fill="url(#heroFade)" />
      </Svg>

      <View style={{ position: "absolute", left: 20, right: 20, bottom: 34 }}>
        <Text style={{ color: "#F2F2F2", fontSize: 10, fontWeight: "800", letterSpacing: 1.4, marginBottom: 6, textShadowColor: "rgba(0,0,0,0.85)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 }}>
          FEATURED TONIGHT
        </Text>
        <Pressable onPress={onPress} hitSlop={6}>
          <Text
            style={{ color: "#FFFFFF", fontSize: 32, fontWeight: "900", letterSpacing: -0.8, maxWidth: backdrop ? "100%" : "62%", textShadowColor: "rgba(0,0,0,0.85)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 }}
            numberOfLines={2}
          >
            {title.title}
          </Text>
        </Pressable>
        {subtitle ? (
          <Text style={{ color: "#F2F2F2", fontSize: 13, marginTop: 5, textShadowColor: "rgba(0,0,0,0.85)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 }} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
        <Pressable
          onPress={onPress}
          style={({ pressed }) => [
            { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#FFFFFF", paddingHorizontal: 18, paddingVertical: 11, borderRadius: 22, marginTop: 14 },
            pressed && { opacity: 0.72 },
          ]}
        >
          <Icon name="play-arrow" size={18} color={CINEMAX.onAccent} />
          <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 13 }}>Watch now</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function HeroCarousel({
  titles,
  visible,
  onPress,
}: {
  titles: MovieTitle[];
  /** False once the hero has scrolled off-screen: trailer stops, timers hold. */
  visible: boolean;
  onPress: (title: MovieTitle) => void;
}) {
  const { width: windowWidth } = useWindowDimensions();
  const width = Math.max(280, windowWidth - 24);
  const listRef = useRef<FlatList<MovieTitle>>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [focused, setFocused] = useState(true);
  const [details, setDetails] = useState<Record<string, MovieDetail | null>>({});
  const [trailerPlaying, setTrailerPlaying] = useState(false);
  const [trailerFailed, setTrailerFailed] = useState<Record<string, boolean>>({});
  const loadingRef = useRef<Set<string>>(new Set());
  const detailsRef = useRef(details);
  useEffect(() => {
    detailsRef.current = details;
  }, [details]);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  const activeTitle = titles[Math.min(activeIndex, titles.length - 1)];
  const activeDetail = activeTitle ? details[activeTitle.id] : undefined;
  const canPlay = focused && visible;

  const goTo = useCallback(
    (index: number, animated = true) => {
      if (!titles.length) return;
      const target = ((index % titles.length) + titles.length) % titles.length;
      setTrailerPlaying(false);
      setActiveIndex(target);
      listRef.current?.scrollToIndex({ index: target, animated });
    },
    [titles.length],
  );

  const advance = useCallback(() => {
    // Wrapping from the last slide jumps without rewinding through the rest.
    goTo(activeIndex + 1, activeIndex + 1 < titles.length);
  }, [activeIndex, goTo, titles.length]);

  // Detail (trailer + fallback artwork) for the active slide, then prefetch
  // the next slide's so its trailer is ready when we get there. Home never
  // blocks on this: artwork from the list renders first.
  useEffect(() => {
    if (!activeTitle) return;
    const wanted = [activeTitle, titles[(activeIndex + 1) % titles.length]].filter(
      (title): title is MovieTitle => Boolean(title) && detailsRef.current[title.id] === undefined && !loadingRef.current.has(title.id),
    );
    for (const title of wanted) {
      loadingRef.current.add(title.id);
      fetchMovieDetail(title.id)
        .then((detail) => setDetails((current) => ({ ...current, [title.id]: detail })))
        .catch(() => setDetails((current) => ({ ...current, [title.id]: null })))
        .finally(() => loadingRef.current.delete(title.id));
    }
  }, [activeIndex, activeTitle, titles]);

  // Poster first, muted trailer a few seconds in (MovieBox behaviour).
  useEffect(() => {
    if (!canPlay || trailerPlaying || !activeTitle || !activeDetail?.trailerUrl || trailerFailed[activeTitle.id]) return;
    const timer = setTimeout(() => setTrailerPlaying(true), TRAILER_DELAY_MS);
    return () => clearTimeout(timer);
  }, [activeDetail, activeTitle, canPlay, trailerFailed, trailerPlaying]);

  // Auto-advance when there is no trailer to hold the slide. While a trailer
  // plays, its end advances instead (onTrailerEnded below).
  useEffect(() => {
    if (!canPlay || trailerPlaying || titles.length < 2 || !activeTitle) return;
    if (activeDetail?.trailerUrl && !trailerFailed[activeTitle.id]) return; // trailer will hold, then advance
    const wait =
      activeDetail === undefined
        ? DETAIL_WAIT_ADVANCE_MS
        : trailerFailed[activeTitle.id]
          ? TRAILER_ERROR_ADVANCE_MS
          : NO_TRAILER_ADVANCE_MS;
    const timer = setTimeout(advance, wait);
    return () => clearTimeout(timer);
  }, [activeDetail, activeTitle, advance, canPlay, titles.length, trailerFailed, trailerPlaying]);

  const onViewableItemsChanged = useCallback(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const first = viewableItems.find((item) => item.isViewable && typeof item.index === "number");
    if (first && typeof first.index === "number") {
      setTrailerPlaying(false);
      setActiveIndex(first.index);
    }
  }, []);

  if (!titles.length) {
    return (
      <View style={{ height: HERO_HEIGHT, marginHorizontal: 12, borderRadius: 22, backgroundColor: CINEMAX.surface, justifyContent: "flex-end", padding: 20, gap: 12 }}>
        <View style={{ width: 120, height: 14, borderRadius: 7, backgroundColor: CINEMAX.surfaceRaised }} />
        <View style={{ width: "72%", height: 34, borderRadius: 10, backgroundColor: CINEMAX.surfaceRaised }} />
        <View style={{ width: "46%", height: 14, borderRadius: 7, backgroundColor: CINEMAX.surfaceRaised }} />
        <View style={{ width: 132, height: 42, borderRadius: 999, backgroundColor: CINEMAX.surfaceRaised, marginTop: 4 }} />
      </View>
    );
  }

  return (
    <View style={{ marginHorizontal: 12, borderRadius: 22, overflow: "hidden", backgroundColor: CINEMAX.surface }}>
      <FlatList
        ref={listRef}
        data={titles}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        keyExtractor={(item) => item.id}
        getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={VIEWABILITY_CONFIG}
        initialNumToRender={2}
        maxToRenderPerBatch={2}
        windowSize={3}
        renderItem={({ item, index }) => (
          <HeroSlide
            title={item}
            detail={details[item.id]}
            width={width}
            trailerPlaying={trailerPlaying && canPlay && index === activeIndex}
            onPress={() => onPress(item)}
            onTrailerEnded={() => {
              setTrailerPlaying(false);
              advance();
            }}
            onTrailerError={() => {
              setTrailerPlaying(false);
              setTrailerFailed((current) => ({ ...current, [item.id]: true }));
            }}
          />
        )}
      />

      <HeroFestiveOverlay width={width} height={HERO_HEIGHT} />

      {titles.length > 1 ? (
        <>
          <Pressable
            onPress={() => goTo(activeIndex - 1, activeIndex > 0)}
            hitSlop={10}
            accessibilityLabel="Previous featured title"
            style={({ pressed }) => [
              { position: "absolute", left: 8, top: HERO_HEIGHT / 2 - 20, width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center" },
              pressed && { opacity: 0.7 },
            ]}
          >
            <Icon name="chevron-left" size={26} color="#FFFFFF" />
          </Pressable>
          <Pressable
            onPress={() => goTo(activeIndex + 1, activeIndex + 1 < titles.length)}
            hitSlop={10}
            accessibilityLabel="Next featured title"
            style={({ pressed }) => [
              { position: "absolute", right: 8, top: HERO_HEIGHT / 2 - 20, width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center" },
              pressed && { opacity: 0.7 },
            ]}
          >
            <Icon name="chevron-right" size={26} color="#FFFFFF" />
          </Pressable>
          <View pointerEvents="none" style={{ position: "absolute", right: 16, bottom: 14, flexDirection: "row", gap: 6 }}>
            {titles.map((title, index) => (
              <View
                key={title.id}
                style={{
                  width: index === activeIndex ? 18 : 7,
                  height: 7,
                  borderRadius: 4,
                  backgroundColor: index === activeIndex ? CINEMAX.red : "rgba(255,255,255,0.45)",
                }}
              />
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}
