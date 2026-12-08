import { Href, useRouter } from "expo-router";
import { Image as ExpoImage } from "expo-image";
import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";

import {
  AppHeader,
  CategoryTile,
  Chip,
  CINEMAX,
  EmptyState,
  Icon,
  PosterRail,
  ScreenShell,
  SectionHeader,
} from "@/components/cinemax";
import { HeroCarousel } from "@/components/hero-carousel";
import { titleToPoster } from "@/lib/moviebox";
import { useMovieHome } from "@/lib/moviebox-client";
import { trpc } from "@/lib/trpc";
import type { SportMatch } from "@shared/live";

function PopularMatches() {
  const router = useRouter();
  const range = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return { startTime: start.getTime(), endTime: start.getTime() + 2 * 24 * 60 * 60 * 1000 };
  }, []);
  const query = trpc.sports.dayMatches.useQuery(range, { staleTime: 60_000 });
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
      <SectionHeader title="Popular matches" action="See all" onPress={() => router.push("/sports")} />
      {rows.map((row, rowIndex) => (
        <View key={rowIndex} style={{ flexDirection: "row", gap: 12, paddingHorizontal: 16, marginBottom: 12 }}>
          {row.map((match) => (
            <Pressable key={match.id} onPress={() => router.push({ pathname: "/match/[id]", params: { id: match.id, leagueId: match.leagueId, league: match.league } })} style={({ pressed }) => [{ flex: 1, borderRadius: 18, backgroundColor: CINEMAX.surface, padding: 13, borderWidth: match.live ? 1 : 0, borderColor: CINEMAX.red }, pressed && { opacity: 0.75 }]}>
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

export default function HomeScreen() {
  const router = useRouter();
  const homeQuery = useMovieHome({ staleTime: 5 * 60 * 1000 });
  const openMovies = () => router.push("/movies" as Href);
  const openGenre = (genre: string) => router.push({ pathname: "/movies", params: { genre } });
  const openTitle = (item: { id?: string }) => item.id && router.push({ pathname: "/movie/[id]", params: { id: item.id } });
  const sections = homeQuery.data?.sections ?? [];
  const heroTitles = (homeQuery.data?.hero?.length ? homeQuery.data.hero : sections[0]?.items ?? []).slice(0, 10);
  const [heroVisible, setHeroVisible] = useState(true);

  return (
    <ScreenShell>
      <AppHeader />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }} scrollEventThrottle={100} onScroll={(event) => setHeroVisible(event.nativeEvent.contentOffset.y < 320)}>
        <HeroCarousel titles={heroTitles} visible={heroVisible} onPress={(title) => openTitle({ id: title.id })} />
        {homeQuery.isLoading ? <View style={{ paddingTop: 18 }}><ActivityIndicator color={CINEMAX.red} /></View> : null}
        {homeQuery.isError ? <View style={{ margin: 16, padding: 14, borderRadius: 16, backgroundColor: "#2A0A0C" }}><Text style={{ color: CINEMAX.white, fontWeight: "800" }}>Cinemax is temporarily unavailable.</Text><Text style={{ color: "#FFB8BA", fontSize: 12, marginTop: 5 }}>Pull to refresh or try again shortly.</Text></View> : null}
        <SectionHeader title="Browse by genre" action="" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingHorizontal: 16 }}>
          <View style={{ width: 78 }}><CategoryTile label="Action" icon="local-fire-department" onPress={() => openGenre("Action")} /></View>
          <View style={{ width: 78 }}><CategoryTile label="Comedy" icon="sentiment-very-satisfied" color="#8F3DFF" onPress={() => openGenre("Comedy")} /></View>
          <View style={{ width: 78 }}><CategoryTile label="Drama" icon="theater-comedy" color="#1677FF" onPress={() => openGenre("Drama")} /></View>
          <View style={{ width: 78 }}><CategoryTile label="Sci-fi" icon="auto-awesome" color="#00A884" onPress={() => openGenre("Sci-Fi")} /></View>
          <View style={{ width: 78 }}><CategoryTile label="Anime" icon="animation" color="#FF6B35" onPress={() => openGenre("Anime")} /></View>
          <View style={{ width: 78 }}><CategoryTile label="Animation" icon="movie" color="#E91E63" onPress={() => openGenre("Animation")} /></View>
          <View style={{ width: 78 }}><CategoryTile label="Mystery" icon="help-outline" color="#795548" onPress={() => openGenre("Mystery")} /></View>
          <View style={{ width: 78 }}><CategoryTile label="Romance" icon="favorite" color="#EC407A" onPress={() => openGenre("Romance")} /></View>
          <View style={{ width: 78 }}><CategoryTile label="Crime" icon="gavel" color="#607D8B" onPress={() => openGenre("Crime")} /></View>
          <View style={{ width: 78 }}><CategoryTile label="Adventure" icon="explore" color="#4CAF50" onPress={() => openGenre("Adventure")} /></View>
          <View style={{ width: 78 }}><CategoryTile label="Fantasy" icon="auto-awesome" color="#673AB7" onPress={() => openGenre("Fantasy")} /></View>
        </ScrollView>
        <PopularMatches />
        {sections.map((section) => { const items = section.items.map(titleToPoster); return <View key={section.title} style={{ marginTop: 4 }}><SectionHeader title={section.title} action="See all" onPress={openMovies} /><PosterRail items={items} onPress={openTitle} /></View>; })}
        {!homeQuery.isLoading && !homeQuery.data && !homeQuery.isError ? <EmptyState title="No catalog yet" detail="Cinemax did not return any titles." /> : null}
        <View style={{ margin: 16, padding: 18, backgroundColor: CINEMAX.surface, borderRadius: 20 }}>
          <Text style={{ color: CINEMAX.red, fontSize: 11, fontWeight: "800", letterSpacing: 1.2 }}>CINEMAX PICKS</Text>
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
