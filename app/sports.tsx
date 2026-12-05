import { useRouter } from "expo-router";
import { useMemo } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";

import { AppHeader, CINEMAX, EmptyState, Icon, PosterRail, ScreenShell, SectionHeader, posterImages } from "@/components/cinemax";
import type { SportEvent, SportMatch } from "@shared/live";
import { trpc } from "@/lib/trpc";

function matchTime(match: SportMatch): string { if (!match.startTime) return match.live ? "LIVE NOW" : "Time TBA"; return new Date(match.startTime).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" }); }
function eventTime(event: SportEvent): string { return event.live ? "LIVE NOW" : event.date && event.time ? `${event.date} · ${event.time}` : "Upcoming"; }

export default function SportsScreen() {
  const router = useRouter();
  const query = trpc.sports.home.useQuery(undefined, { staleTime: 60_000, refetchInterval: 60_000 });
  const data = query.data;
  const dayRange = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return { startTime: start.getTime(), endTime: start.getTime() + 3 * 86_400_000 };
  }, []);
  const dayMatches = trpc.sports.dayMatches.useQuery(dayRange, { staleTime: 60_000, refetchInterval: 60_000 });
  const leagues = trpc.sports.leagues.useQuery(undefined, { staleTime: 10 * 60 * 1000 });
  const groups = dayMatches.data ?? [];
  const openStream = (url: string, title: string) => url && router.push({ pathname: "/player", params: { url, title, live: "1" } });
  const openMatch = (match: SportMatch) => router.push({ pathname: "/match/[id]", params: { id: match.id, leagueId: match.leagueId, league: match.league } });
  const openStandings = (leagueId: string, league: string) => leagueId && router.push({ pathname: "/standings/[leagueId]", params: { leagueId, league } });
  const matchCard = (match: SportMatch) => (
    <Pressable key={match.id} onPress={() => openMatch(match)} style={({ pressed }) => [{ marginHorizontal: 16, marginBottom: 12, padding: 14, borderRadius: 18, backgroundColor: CINEMAX.surface, borderWidth: match.live ? 1 : 0, borderColor: CINEMAX.red }, pressed && { opacity: 0.72 }]}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Text style={{ color: match.live ? CINEMAX.red : CINEMAX.muted, fontSize: 11, fontWeight: "900", flex: 1 }}>{match.live ? "● LIVE NOW" : match.ended ? "FULL TIME" : matchTime(match)}</Text>
        <Text style={{ color: CINEMAX.muted, fontSize: 11 }}>{match.league}</Text>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", marginTop: 12, gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: CINEMAX.white, fontSize: 14, fontWeight: "800" }}>{match.team1.name || "Home"}</Text>
          <Text style={{ color: CINEMAX.white, fontSize: 14, fontWeight: "800", marginTop: 7 }}>{match.team2.name || "Away"}</Text>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={{ color: CINEMAX.white, fontWeight: "900" }}>{match.team1.score || "–"}</Text>
          <Text style={{ color: CINEMAX.white, fontWeight: "900", marginTop: 7 }}>{match.team2.score || "–"}</Text>
        </View>
        <Icon name="chevron-right" size={24} color={CINEMAX.muted} />
      </View>
    </Pressable>
  );
  return (
    <ScreenShell>
      <AppHeader title="Football & Sports" showBack action="search" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }}>
        <View style={{ marginHorizontal: 16, marginTop: 8, padding: 18, borderRadius: 22, backgroundColor: CINEMAX.surface }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: CINEMAX.red }} />
            <Text style={{ color: CINEMAX.red, fontSize: 11, fontWeight: "900", letterSpacing: 1 }}>GOALNIVO LIVE</Text>
          </View>
          <Text style={{ color: CINEMAX.white, fontSize: 24, fontWeight: "900", marginTop: 8 }}>Every match. One place.</Text>
          <Text style={{ color: CINEMAX.muted, fontSize: 12, lineHeight: 18, marginTop: 5 }}>Fixtures, live scores, match stats, lineups, league tables and live channels — tap any match for its full match centre.</Text>
        </View>
        {query.isLoading && dayMatches.isLoading ? <ActivityIndicator color={CINEMAX.red} style={{ marginTop: 22 }} /> : null}
        {query.isError && dayMatches.isError ? <Text style={{ color: "#FFB8BA", textAlign: "center", margin: 18 }}>Sports data is temporarily unavailable.</Text> : null}
        {(leagues.data ?? []).filter((league) => league.id && league.id !== "0").length ? (
          <>
            <SectionHeader title="League tables" action="" />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
              {(leagues.data ?? []).filter((league) => league.id && league.id !== "0").map((league) => (
                <Pressable key={league.id} onPress={() => openStandings(league.id, league.name)} style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 13, paddingVertical: 9, borderRadius: 16, backgroundColor: CINEMAX.surface }, pressed && { opacity: 0.72 }]}>
                  <Icon name="emoji-events" size={15} color={CINEMAX.red} />
                  <Text style={{ color: CINEMAX.white, fontSize: 12, fontWeight: "800" }}>{league.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </>
        ) : null}
        {groups.length ? groups.map((group) => (
          <View key={`${group.league}-${group.leagueId}`}>
            <SectionHeader title={group.league} action="Table" onPress={() => openStandings(group.leagueId, group.league)} />
            {group.matches.slice(0, 10).map(matchCard)}
          </View>
        )) : data?.matches.length ? (
          <>
            <SectionHeader title="Matches" action={`${data.matches.length} today`} />
            {data.matches.slice(0, 20).map(matchCard)}
          </>
        ) : null}
        {data?.events.length ? (
          <>
            <SectionHeader title="Live stream events" action="See all" onPress={() => router.push("/sport-stream")} />
            {data.events.slice(0, 12).map((event) => (
              <Pressable key={event.id} onPress={() => event.links && router.push({ pathname: "/sports-event" as never, params: { link: event.links, title: event.teamA && event.teamB ? `${event.teamA} v ${event.teamB}` : event.name || event.category } })} style={({ pressed }) => [{ marginHorizontal: 16, marginBottom: 10, padding: 14, borderRadius: 16, backgroundColor: CINEMAX.surfaceRaised, flexDirection: "row", alignItems: "center", gap: 12 }, pressed && { opacity: 0.72 }]}>
                <View style={{ width: 38, height: 38, borderRadius: 13, backgroundColor: event.live ? CINEMAX.red : CINEMAX.surface, alignItems: "center", justifyContent: "center" }}><Icon name="sports-soccer" size={20} color={CINEMAX.onAccent} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: CINEMAX.white, fontWeight: "800" }}>{event.teamA && event.teamB ? `${event.teamA} v ${event.teamB}` : event.name || event.category}</Text>
                  <Text style={{ color: event.live ? CINEMAX.red : CINEMAX.muted, fontSize: 11, marginTop: 4 }}>{eventTime(event)}{event.streamCount > 0 ? ` · ${event.streamCount} stream${event.streamCount === 1 ? "" : "s"}` : ""}</Text>
                </View>
                <Icon name="chevron-right" size={22} color={CINEMAX.muted} />
              </Pressable>
            ))}
          </>
        ) : null}
        {data?.highlights.length ? (
          <>
            <SectionHeader title="Highlights" action="" />
            <PosterRail items={data.highlights.slice(0, 12).map((clip) => ({ id: clip.id, title: clip.title || "Football highlight", meta: clip.source || "GoalNivo", image: clip.cover || posterImages[2] }))} onPress={(item) => item.id && openStream(data.highlights.find((clip) => clip.id === item.id)?.url || "", item.title)} />
          </>
        ) : null}
        {!query.isLoading && !dayMatches.isLoading && !groups.length && !data?.matches.length && !data?.events.length && !data?.highlights.length && !query.isError ? <EmptyState icon="sports-soccer" title="No sports data" detail="The live sports providers did not return any current matches or events." /> : null}
      </ScrollView>
    </ScreenShell>
  );
}
