import { Href, useRouter } from "expo-router";
import { Image as ExpoImage } from "expo-image";
import { useCallback, useMemo, useState } from "react";
import { useFocusEffect } from "expo-router";
import { Pressable, ScrollView, View } from "react-native";
import { ScaledText as Text } from "@/components/scaled-text";

import {
  AppHeader,
  CategoryTile,
  Chip,
  CINEMAX,
  EmptyState,
  Icon,
  PosterRail,
  ScreenShell,
  SkeletonRail,
  SectionHeader, ErrorState } from "@/components/cinemax";
import { HeroCarousel } from "@/components/hero-carousel";
import { FestiveBanner, GarlandLights } from "@/components/festive";
import { titleToPoster } from "@/lib/moviebox";
import { useMovieHome } from "@/lib/moviebox-client";
import { useQuery } from "@tanstack/react-query";
import { footballGroups } from "@/lib/bera-client";
import { listHistory, type HistoryItem } from "@/lib/library";
import { getActiveProfile, kidsSafeSection, subscribeProfile, type Profile } from "@/lib/profiles";
import { getPrefs } from "@/lib/prefs";
import { useEffect } from "react";
import { artworkChain } from "@/lib/artwork";
import type { SportMatch } from "@shared/live";

function PopularMatches() {
  const router = useRouter();
  const range = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return { startTime: start.getTime(), endTime: start.getTime() + 2 * 24 * 60 * 60 * 1000 };
  }, []);
  const query = useQuery({ queryKey: ["football-groups"], queryFn: () => footballGroups(), staleTime: 60_000 });
  const matches = useMemo(() => {
    const all = (query.data ?? []).flatMap((group) => group.matches);
    return [...all].sort((a, b) => Number(b.live) - Number(a.live) || a.startTime - b.startTime).slice(0, 6);
  }, [query.data]);
  if (!matches.length) return null;
  const rows: SportMatch[][] = [];
  for (let i = 0; i < matches.length; i += 2) rows.push(matches.slice(i, i + 2));
  const timeLabel = (match: SportMatch) => new Date(match.startTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
  const statusLabel = (match: SportMatch) => match.live ? "● Live" : match.ended ? "Full time" : "Upcoming";
  return (
    <View>
      <SectionHeader title="Popular matches" festive="star" action="See all" onPress={() => router.push("/sports")} />
      {rows.map((row, rowIndex) => (
        <View key={rowIndex} style={{ flexDirection: "row", gap: 12, paddingHorizontal: 16, marginBottom: 12 }}>
          {row.map((match) => (
            <Pressable key={match.id} onPress={() => router.push({ pathname: "/match/[id]", params: { id: match.id, leagueId: match.leagueId, league: match.league, home: match.team1.name, away: match.team2.name } })} style={({ pressed }) => [{ flex: 1, borderRadius: 18, backgroundColor: CINEMAX.surface, padding: 13, borderWidth: match.live ? 1 : 0, borderColor: CINEMAX.red }, pressed && { opacity: 0.75 }]}>
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <Text style={{ color: CINEMAX.muted, fontSize: 9, fontWeight: "900", letterSpacing: 0.8, flex: 1 }} numberOfLines={1}>{match.league.toUpperCase()}</Text>
                <Text style={{ color: CINEMAX.muted, fontSize: 10, fontWeight: "800" }}>{timeLabel(match)}</Text>
              </View>
              {[{ team: match.team1 }, { team: match.team2 }].map(({ team }, index) => (
                <View key={index} style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: index === 0 ? 12 : 8 }}>
                  {team.avatar ? <ExpoImage source={{ uri: team.avatar }} style={{ width: 22, height: 22, borderRadius: 11 }} contentFit="contain" cachePolicy="memory-disk" /> : <Icon name="sports-soccer" size={18} color={CINEMAX.muted} />}
                  <Text style={{ color: CINEMAX.white, fontSize: 12, fontWeight: "700", flex: 1 }} numberOfLines={1}>{team.name}</Text>
                  <Text style={{ color: CINEMAX.white, fontSize: 12, fontWeight: "900" }}>{match.ended || match.live ? team.score || "0" : "–"}</Text>
                </View>
              ))}
              <Text style={{ color: match.live ? CINEMAX.red : CINEMAX.muted, fontSize: 10, fontWeight: "800", marginTop: 12 }}>{statusLabel(match)}</Text>
            </Pressable>
          ))}
          {row.length === 1 ? <View style={{ flex: 1 }} /> : null}
        </View>
      ))}
    </View>
  );
}

function ContinueWatching() {
  const router = useRouter();
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [profileTick, setProfileTick] = useState(0);
  useEffect(() => subscribeProfile(() => setProfileTick((v) => v + 1)), []);
  useFocusEffect(useCallback(() => {
    let active = true;
    void listHistory().then((history) => {
      if (!active) return;
      const seen = new Set<string>();
      setItems(history.filter((item) => {
        const key = `${item.id}|${item.season}|${item.episode}`;
        if (seen.has(key) || item.percent <= 0 || item.percent >= 95 || item.position < 10) return false;
        seen.add(key);
        return true;
      }).slice(0, 12));
    }).catch(() => undefined);
    return () => { active = false; };
  }, [profileTick]));
  if (!items.length) return null;
  const left = (item: HistoryItem) => Math.max(1, Math.round((item.duration - item.position) / 60));
  return (
    <View>
      <SectionHeader title="Continue Watching" action="" />
      <PosterRail
        items={items.map((item) => {
          const [image = "", fallbackImage] = artworkChain(480, item.cover, item.backdrop);
          return {
            id: item.id,
            title: item.title,
            meta: item.season > 0 ? `S${item.season}:E${item.episode} · ${left(item)}m left` : `${left(item)}m left`,
            image,
            fallbackImage,
            progress: item.percent,
          };
        })}
        onPress={(poster, index) => {
          const item = items[index];
          if (!item) return;
          router.push({ pathname: "/player", params: { subjectId: item.id, detailPath: item.detailPath ?? "", title: item.title, season: String(item.season), episode: String(item.episode), cover: item.cover } });
        }}
      />
    </View>
  );
}

export default function HomeScreen() {
  const router = useRouter();
  const homeQuery = useMovieHome({ staleTime: 5 * 60 * 1000 });
  const openMovies = () => router.push("/movies" as Href);
  const openGenre = (genre: string) => router.push({ pathname: "/movies", params: { genre } });
  const openTitle = (item: { id?: string }) => item.id && router.push({ pathname: "/movie/[id]", params: { id: item.id } });
  const [heroVisible, setHeroVisible] = useState(true);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [autoplay, setAutoplay] = useState(true);
  useFocusEffect(useCallback(() => {
    void getActiveProfile().then(setProfile).catch(() => undefined);
    void getPrefs().then((prefs) => setAutoplay(prefs.autoplayTrailers)).catch(() => undefined);
  }, []));
  useEffect(() => subscribeProfile(setProfile), []);
  const kids = profile?.kids ?? false;
  const sections = useMemo(() => {
    const seenTitles = new Set<string>();
    return (homeQuery.data?.sections ?? []).filter((section) => !kids || kidsSafeSection(section.title)).filter((section) => {
      const key = section.title.trim().toLowerCase();
      if (!key || seenTitles.has(key)) return false;
      seenTitles.add(key);
      return true;
    }).map((section) => {
      const seenItems = new Set<string>();
      return { ...section, items: section.items.filter((item) => {
        const key = item.id || item.title.trim().toLowerCase();
        if (seenItems.has(key)) return false;
        seenItems.add(key);
        return true;
      }) };
    });
  }, [homeQuery.data?.sections, kids]);
  const heroTitles = (kids ? sections[0]?.items ?? [] : homeQuery.data?.hero?.length ? homeQuery.data.hero : sections[0]?.items ?? []).slice(0, 10);
  const newThisWeek = useMemo(() => {
    const seen = new Set<string>();
    const pool = sections.flatMap((section) => section.items);
    return pool.filter((item) => {
      const year = Number.parseInt(String((item as { year?: string }).year ?? ""), 10);
      const key = item.id || item.title;
      if (seen.has(key) || !(year >= new Date().getFullYear() - 1)) return false;
      seen.add(key);
      return true;
    }).slice(0, 12);
  }, [sections]);

  return (
    <ScreenShell>
      <GarlandLights />
      <AppHeader />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }} scrollEventThrottle={100} onScroll={(event) => setHeroVisible(event.nativeEvent.contentOffset.y < 320)}>
        <FestiveBanner />
        <HeroCarousel titles={heroTitles} visible={heroVisible && autoplay} onPress={(title) => openTitle({ id: title.id })} />
        {homeQuery.isLoading ? <><SkeletonRail /><SkeletonRail /></> : null}
        {homeQuery.isError ? <ErrorState title="Cinemax is temporarily unavailable" detail="Check your connection and try again." onRetry={() => void homeQuery.refetch()} /> : null}
        {!kids ? <><SectionHeader title="Browse by genre" festive="holly" action="" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingHorizontal: 16 }}>
          <View style={{ width: 78 }}><CategoryTile label="Action" icon="local-fire-department" onPress={() => openGenre("Action")} /></View>
          <View style={{ width: 78 }}><CategoryTile label="Comedy" icon="sentiment-very-satisfied" onPress={() => openGenre("Comedy")} /></View>
          <View style={{ width: 78 }}><CategoryTile label="Drama" icon="theater-comedy" onPress={() => openGenre("Drama")} /></View>
          <View style={{ width: 78 }}><CategoryTile label="Sci-fi" icon="auto-awesome" onPress={() => openGenre("Sci-Fi")} /></View>
          <View style={{ width: 78 }}><CategoryTile label="Anime" icon="animation" onPress={() => openGenre("Anime")} /></View>
          <View style={{ width: 78 }}><CategoryTile label="Animation" icon="movie" onPress={() => openGenre("Animation")} /></View>
          <View style={{ width: 78 }}><CategoryTile label="Mystery" icon="help-outline" onPress={() => openGenre("Mystery")} /></View>
          <View style={{ width: 78 }}><CategoryTile label="Romance" icon="favorite" onPress={() => openGenre("Romance")} /></View>
          <View style={{ width: 78 }}><CategoryTile label="Crime" icon="gavel" onPress={() => openGenre("Crime")} /></View>
          <View style={{ width: 78 }}><CategoryTile label="Adventure" icon="explore" onPress={() => openGenre("Adventure")} /></View>
          <View style={{ width: 78 }}><CategoryTile label="Fantasy" icon="auto-awesome" onPress={() => openGenre("Fantasy")} /></View>
        </ScrollView></> : null}
        <ContinueWatching />
        {newThisWeek.length ? <View><SectionHeader title="New this week" festive="gift" action="" /><PosterRail items={newThisWeek.map(titleToPoster)} onPress={openTitle} /></View> : null}
        {!kids ? <PopularMatches /> : null}
        {sections.map((section) => { const items = section.items.map(titleToPoster); return <View key={section.title} style={{ marginTop: 4 }}><SectionHeader title={section.title} action="See all" onPress={openMovies} /><PosterRail items={items} onPress={openTitle} /></View>; })}
        {!homeQuery.isLoading && !homeQuery.data && !homeQuery.isError ? <EmptyState title="No catalog yet" detail="Cinemax did not return any titles." /> : null}
        <View style={{ margin: 16, padding: 18, backgroundColor: CINEMAX.surface, borderRadius: 16 }}>
          <Text style={{ color: CINEMAX.muted, fontSize: 11, fontWeight: "800", letterSpacing: 1.2 }}>CINEMAX PICKS</Text>
          <Text style={{ color: CINEMAX.white, fontSize: 20, fontWeight: "900", marginTop: 5 }}>Find your next obsession.</Text>
          <Text style={{ color: CINEMAX.muted, fontSize: 12, marginTop: 6 }}>Live catalog data from the Cinemax library.</Text>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 14 }}>
            <Chip label="Movies" active onPress={openMovies} />
            <Chip label="TV Shows" onPress={() => router.push("/tv-shows" as Href)} />
          </View>
        </View>
      </ScrollView>
    </ScreenShell>
  );
}
