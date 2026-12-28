import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Linking, Pressable, ScrollView, View } from "react-native";
import { ScaledText as Text } from "@/components/scaled-text";
import { Image as ExpoImage } from "expo-image";

import { AppHeader, Chip, CINEMAX, EmptyState, Icon, ScreenShell, SectionHeader , SkeletonRows, ErrorState } from "@/components/cinemax";
import type { SportClip, SportEvent, SportMatch } from "@shared/live";
import type { NewsArticle } from "@shared/content";
import { useQuery } from "@tanstack/react-query";
import { footballGroups, footballMatchStreams as fetchFootballStreams, footballTodayList } from "@/lib/bera-client";
import { useStreamEvents } from "@/lib/sport-channels";

type Tab = "matches" | "highlights" | "replays" | "news";

function eventTime(event: SportEvent): string { return event.live ? "LIVE NOW" : event.date && event.time ? `${event.date} · ${event.time}` : "Upcoming"; }
function clipDuration(sec: number): string { if (!sec) return ""; const h = Math.floor(sec / 3600); const m = Math.floor((sec % 3600) / 60); const s = sec % 60; return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`; }
function dayLabel(offset: number): string {
  if (offset === 0) return "Today";
  if (offset === 1) return "Tomorrow";
  if (offset === -1) return "Yesterday";
  const day = new Date();
  day.setHours(0, 0, 0, 0);
  day.setDate(day.getDate() + offset);
  return day.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
}

export default function SportsScreen() {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("matches");
  const [dayOffset, setDayOffset] = useState(0);
  const [leagueFilter, setLeagueFilter] = useState("All");
  const query = { data: undefined as { events: SportEvent[]; highlights: SportClip[]; replays: SportClip[] } | undefined, isLoading: false, isError: false, refetch: () => {} };
  const data = query.data;
  // Stream events come from the phone first; server copy is the fallback.
  const streamEvents = useStreamEvents();
  const feedEvents = streamEvents.data?.length ? streamEvents.data : (data?.events ?? []);
  const dayRange = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() + dayOffset);
    return { startTime: start.getTime(), endTime: start.getTime() + 86_400_000 };
  }, [dayOffset]);
  const dayMatches = useQuery({ queryKey: ["football-groups", dayOffset], queryFn: () => footballGroups(new Date(dayRange.startTime).toISOString().slice(0, 10)), staleTime: 60_000 });
  const leagues = { data: [] as { id: string; name: string }[] };
  const newsQuery = { data: [] as NewsArticle[], isLoading: false, isError: false, refetch: () => {} };
  // Added: Football from Bera API (existing sports below unchanged)
  const todayDate = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const football = useQuery({ queryKey: ["football-today", todayDate], queryFn: () => footballTodayList(todayDate), staleTime: 60_000, refetchInterval: 60_000 });
  const [footballPick, setFootballPick] = useState<{ id: string; home: string; away: string } | null>(null);
  const footballStreams = useQuery({ queryKey: ["football-streams", footballPick?.id], queryFn: () => fetchFootballStreams(footballPick!.id, footballPick!.home, footballPick!.away), enabled: Boolean(footballPick) });
  const allGroups = dayMatches.data ?? [];
  const leagueNames = useMemo(() => ["All", ...allGroups.map((group) => group.league)], [allGroups]);
  const groups = leagueFilter === "All" ? allGroups : allGroups.filter((group) => group.league === leagueFilter);
  const openStream = (url: string, title: string) => url && router.push({ pathname: "/player", params: { url, title, live: "1" } });
  const openMatch = (match: SportMatch) => router.push({ pathname: "/match/[id]", params: { id: match.id, leagueId: match.leagueId, league: match.league, home: match.team1.name, away: match.team2.name } });
  const openStandings = (leagueId: string, league: string) => leagueId && router.push({ pathname: "/standings/[leagueId]", params: { leagueId, league } });

  const matchRow = (match: SportMatch) => {
    const time = match.startTime ? new Date(match.startTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }) : "TBA";
    return (
      <Pressable key={match.id} onPress={() => openMatch(match)} style={({ pressed }) => [{ marginHorizontal: 16, marginBottom: 10, padding: 13, borderRadius: 16, backgroundColor: CINEMAX.surface, flexDirection: "row", alignItems: "center", borderWidth: match.live ? 1 : 0, borderColor: CINEMAX.red }, pressed && { opacity: 0.72 }]}>
        <View style={{ width: 54, alignItems: "center" }}>
          <Text style={{ color: match.live ? CINEMAX.red : CINEMAX.white, fontSize: 12, fontWeight: "900" }}>{match.live ? "● LIVE" : match.ended ? "FT" : time}</Text>
          <Text style={{ color: CINEMAX.muted, fontSize: 8, fontWeight: "800", letterSpacing: 0.6, marginTop: 3 }}>{match.live ? "NOW" : match.ended ? new Date(match.startTime).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" }).toUpperCase() : "UPCOMING"}</Text>
        </View>
        <View style={{ width: 1, alignSelf: "stretch", backgroundColor: CINEMAX.border, marginHorizontal: 11 }} />
        <View style={{ flex: 1 }}>
          {[{ team: match.team1 }, { team: match.team2 }].map(({ team }, index) => (
            <View key={index} style={{ flexDirection: "row", alignItems: "center", gap: 9, marginTop: index === 0 ? 0 : 8 }}>
              {team.avatar ? <ExpoImage source={{ uri: team.avatar }} style={{ width: 22, height: 22, borderRadius: 11 }} contentFit="contain" cachePolicy="memory-disk" /> : <Icon name="sports-soccer" size={18} color={CINEMAX.muted} />}
              <Text style={{ color: CINEMAX.white, fontSize: 13, fontWeight: "700", flex: 1 }} numberOfLines={1}>{team.name || (index === 0 ? "Home" : "Away")}</Text>
              <Text style={{ color: CINEMAX.white, fontSize: 13, fontWeight: "900" }}>{match.live || match.ended ? team.score || "0" : "–"}</Text>
            </View>
          ))}
        </View>
      </Pressable>
    );
  };

  const clipCard = (clip: SportClip, kind: string) => (
    <Pressable key={clip.id} onPress={() => openStream(clip.url, clip.title)} style={({ pressed }) => [{ marginHorizontal: 16, marginBottom: 14 }, pressed && { opacity: 0.75 }]}>
      <View style={{ borderRadius: 16, overflow: "hidden", backgroundColor: CINEMAX.surface }}>
        {clip.cover ? <ExpoImage source={{ uri: clip.cover }} style={{ width: "100%", height: 190 }} contentFit="cover" cachePolicy="memory-disk" /> : <View style={{ width: "100%", height: 190, backgroundColor: CINEMAX.surfaceRaised }} />}
        <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }}>
          <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center" }}><Icon name="play-arrow" size={28} color="#FFFFFF" /></View>
        </View>
        {clip.durationSec ? <View style={{ position: "absolute", right: 10, bottom: 10, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, backgroundColor: "rgba(0,0,0,0.75)" }}><Text style={{ color: "#FFFFFF", fontSize: 11, fontWeight: "800" }}>{clipDuration(clip.durationSec)}</Text></View> : null}
      </View>
      <Text style={{ color: CINEMAX.white, fontSize: 14, fontWeight: "800", marginTop: 9 }} numberOfLines={2}>{clip.title || kind}</Text>
      <Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 3 }}>{clip.source || "GoalNivo"}</Text>
    </Pressable>
  );

  const tabs: { key: Tab; label: string }[] = [
    { key: "matches", label: "Matches" },
    { key: "highlights", label: "Highlights" },
    { key: "replays", label: "Replays" },
    { key: "news", label: "News" },
  ];

  return (
    <ScreenShell>
      <AppHeader title="Football & Sports" showBack action="search" />
      <ScrollView showsVerticalScrollIndicator={false} stickyHeaderIndices={[0]} contentContainerStyle={{ paddingBottom: 30 }}>
        <View style={{ flexDirection: "row", marginHorizontal: 16, marginTop: 10, padding: 4, borderRadius: 16, backgroundColor: CINEMAX.surfaceRaised }}>
          {tabs.map((item) => (
            <Pressable key={item.key} onPress={() => setTab(item.key)} style={{ flex: 1, paddingVertical: 9, borderRadius: 14, alignItems: "center", backgroundColor: tab === item.key ? "#FFFFFF" : "transparent" }}>
              <Text style={{ color: tab === item.key ? "#111111" : CINEMAX.muted, fontSize: 12, fontWeight: "900" }}>{item.label}</Text>
            </Pressable>
          ))}
        </View>

        {tab === "matches" ? (
          <>
            {/* Added: Football today via Bera API, chronological, Country \u2022 League */}
            {(football.data ?? []).length ? (
              <>
                <SectionHeader title="Football today" action="" />
                {(football.data ?? []).slice(0, 30).map((m) => (
                  <Pressable key={`fb-${m.id}`} onPress={() => setFootballPick({ id: m.id, home: m.home, away: m.away })} style={({ pressed }) => [{ marginHorizontal: 16, marginBottom: 10, padding: 13, borderRadius: 16, backgroundColor: CINEMAX.surface, borderWidth: m.live ? 1 : 0, borderColor: CINEMAX.red }, pressed && { opacity: 0.72 }]}>
                    <Text style={{ color: CINEMAX.muted, fontSize: 10, fontWeight: "800", letterSpacing: 0.6 }}>{[m.country, m.league].filter(Boolean).join(" \u2022 ").toUpperCase()}</Text>
                    <View style={{ flexDirection: "row", alignItems: "center", marginTop: 7 }}>
                      <Text style={{ color: m.live ? CINEMAX.red : CINEMAX.white, fontSize: 12, fontWeight: "900", width: 54 }}>{m.live ? "\u25cf LIVE" : m.ended ? "FT" : m.startTime ? new Date(m.startTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }) : "TBA"}</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: CINEMAX.white, fontSize: 13, fontWeight: "700" }} numberOfLines={1}>{m.home}</Text>
                        <Text style={{ color: CINEMAX.white, fontSize: 13, fontWeight: "700", marginTop: 5 }} numberOfLines={1}>{m.away}</Text>
                      </View>
                      <View>
                        <Text style={{ color: CINEMAX.white, fontSize: 13, fontWeight: "900" }}>{m.live || m.ended ? m.homeScore || "0" : "\u2013"}</Text>
                        <Text style={{ color: CINEMAX.white, fontSize: 13, fontWeight: "900", marginTop: 5 }}>{m.live || m.ended ? m.awayScore || "0" : "\u2013"}</Text>
                      </View>
                    </View>
                    {footballPick?.id === m.id ? (
                      footballStreams.isLoading ? <Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 9 }}>Checking streams\u2026</Text>
                      : (footballStreams.data?.streams ?? []).length ? (
                        <View style={{ marginTop: 10 }}>
                          {footballStreams.data!.leagueChannelOnly ? <Text style={{ color: CINEMAX.muted, fontSize: 11, marginBottom: 8, lineHeight: 15 }}>League channels — live channel for this league, may be showing a different match.</Text> : null}
                          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                            {(footballStreams.data!.streams).map((stream, i) => (
                              <Chip key={i} label={stream.name || `Channel ${i + 1}`} onPress={() => openStream(stream.url, stream.name)} />
                            ))}
                          </View>
                        </View>
                      ) : (
                        <Pressable onPress={() => router.push("/live-tv")} style={{ marginTop: 10, padding: 10, borderRadius: 12, backgroundColor: CINEMAX.surfaceRaised }}>
                          <Text style={{ color: CINEMAX.white, fontSize: 12, fontWeight: "800" }}>No live feed for this match</Text>
                          <Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 3 }}>Live TV \u2014 not this match. Tap to open Live TV.</Text>
                        </Pressable>
                      )
                    ) : null}
                  </Pressable>
                ))}
              </>
            ) : null}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingTop: 14 }}>
              {leagueNames.map((name) => (
                <Chip key={name} label={name} active={leagueFilter === name} onPress={() => setLeagueFilter(name)} />
              ))}
              {(leagues.data ?? []).filter((league) => league.id && league.id !== "0").slice(0, 4).map((league) => (
                <Chip key={`table-${league.id}`} label={`${league.name} table`} onPress={() => openStandings(league.id, league.name)} />
              ))}
            </ScrollView>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 14, marginTop: 14 }}>
              <Pressable onPress={() => setDayOffset((value) => Math.max(-7, value - 1))} hitSlop={10} style={{ width: 34, height: 34, borderRadius: 16, backgroundColor: CINEMAX.surface, alignItems: "center", justifyContent: "center" }}><Icon name="chevron-left" size={20} color={CINEMAX.white} /></Pressable>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 16, paddingVertical: 9, borderRadius: 16, backgroundColor: "#FFFFFF" }}>
                <Icon name="calendar-month" size={16} color="#111111" />
                <Text style={{ color: "#000000", fontSize: 12, fontWeight: "900" }}>{dayLabel(dayOffset)}</Text>
              </View>
              <Pressable onPress={() => setDayOffset((value) => Math.min(7, value + 1))} hitSlop={10} style={{ width: 34, height: 34, borderRadius: 16, backgroundColor: CINEMAX.surface, alignItems: "center", justifyContent: "center" }}><Icon name="chevron-right" size={20} color={CINEMAX.white} /></Pressable>
            </View>
            {dayMatches.isError ? <ErrorState title="Matches unavailable" detail="Check your connection and try again." onRetry={() => void dayMatches.refetch()} /> : null}
            {dayMatches.isLoading ? <View style={{ paddingHorizontal: 16, gap: 10 }}>{[0,1,2].map((i) => <View key={i} style={{ height: 86, borderRadius: 16, backgroundColor: CINEMAX.surface }} />)}</View> : null}
            {groups.length ? groups.map((group) => (
              <View key={`${group.league}-${group.leagueId}`}>
                <SectionHeader title={group.league} action="Table" onPress={() => openStandings(group.leagueId, group.league)} />
                {group.matches.slice(0, 20).map(matchRow)}
              </View>
            )) : !dayMatches.isLoading && !dayMatches.isError ? <EmptyState icon="sports-soccer" title="No matches this day" detail="Try another date, or check the live stream events below." /> : null}
            {feedEvents.length ? (
              <>
                <SectionHeader title="Live stream events" action="See all" onPress={() => router.push("/sport-stream")} />
                {feedEvents.slice(0, 8).map((event) => (
                  <Pressable key={event.id} onPress={() => event.links && router.push({ pathname: "/sports-event" as never, params: { link: event.links, title: event.teamA && event.teamB ? `${event.teamA} v ${event.teamB}` : event.name || event.category } })} style={({ pressed }) => [{ marginHorizontal: 16, marginBottom: 10, padding: 14, borderRadius: 16, backgroundColor: CINEMAX.surfaceRaised, flexDirection: "row", alignItems: "center", gap: 12 }, pressed && { opacity: 0.72 }]}>
                    <View style={{ width: 38, height: 38, borderRadius: 13, backgroundColor: CINEMAX.surfaceRaised, alignItems: "center", justifyContent: "center" }}><Icon name="sports-soccer" size={20} color={CINEMAX.onAccent} /></View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: CINEMAX.white, fontWeight: "800" }}>{event.teamA && event.teamB ? `${event.teamA} v ${event.teamB}` : event.name || event.category}</Text>
                      <Text style={{ color: event.live ? CINEMAX.red : CINEMAX.muted, fontSize: 11, marginTop: 4 }}>{eventTime(event)}{event.streamCount > 0 ? ` · ${event.streamCount} stream${event.streamCount === 1 ? "" : "s"}` : ""}</Text>
                    </View>
                    <Icon name="chevron-right" size={22} color={CINEMAX.muted} />
                  </Pressable>
                ))}
              </>
            ) : null}
          </>
        ) : null}

        {tab === "highlights" ? (
          <>
            {query.isLoading ? <View style={{ paddingHorizontal: 16, gap: 10 }}>{[0,1,2].map((i) => <View key={i} style={{ height: 72, borderRadius: 16, backgroundColor: CINEMAX.surface }} />)}</View> : null}
            <View style={{ marginTop: 16 }}>{(data?.highlights ?? []).map((clip) => clipCard(clip, "Football highlight"))}</View>
            {query.isError ? <ErrorState title="Highlights unavailable" detail="Check your connection and try again." onRetry={() => void query.refetch()} /> : null}
            {!query.isLoading && !query.isError && !data?.highlights.length ? <EmptyState icon="highlight" title="No highlights yet" detail="Match highlights will appear here after games are played." /> : null}
          </>
        ) : null}

        {tab === "replays" ? (
          <>
            {query.isLoading ? <View style={{ paddingHorizontal: 16, gap: 10 }}>{[0,1,2].map((i) => <View key={i} style={{ height: 72, borderRadius: 16, backgroundColor: CINEMAX.surface }} />)}</View> : null}
            <View style={{ marginTop: 16 }}>{(data?.replays ?? []).map((clip) => clipCard(clip, "Full match replay"))}</View>
            {query.isError ? <ErrorState title="Replays unavailable" detail="Check your connection and try again." onRetry={() => void query.refetch()} /> : null}
            {!query.isLoading && !query.isError && !data?.replays.length ? <EmptyState icon="replay" title="No replays yet" detail="Full match replays will appear here after big games." /> : null}
          </>
        ) : null}

        {tab === "news" ? (
          <>
            {newsQuery.isLoading ? <SkeletonRows count={3} /> : null}
            {newsQuery.isError ? <ErrorState title="News unavailable" detail="Check your connection and try again." onRetry={() => void newsQuery.refetch()} /> : null}
            {(newsQuery.data ?? []).map((article: NewsArticle) => (
              <Pressable key={article.id} onPress={() => void Linking.openURL(article.href)} style={({ pressed }) => [{ marginHorizontal: 16, marginTop: 12, padding: 10, borderRadius: 16, backgroundColor: CINEMAX.surface, flexDirection: "row", gap: 12 }, pressed && { opacity: 0.72 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: CINEMAX.white, fontSize: 15, lineHeight: 20, fontWeight: "900" }} numberOfLines={3}>{article.title}</Text>
                  <Text style={{ color: CINEMAX.muted, fontSize: 12, lineHeight: 17, marginTop: 7 }} numberOfLines={3}>{article.summary}</Text>
                  <Text style={{ color: CINEMAX.muted, fontSize: 11, fontWeight: "700", marginTop: 9 }}>{article.age} · Read on GoalNivo</Text>
                </View>
                {article.image ? <ExpoImage source={{ uri: article.image }} style={{ width: 104, height: 104, borderRadius: 13, backgroundColor: CINEMAX.surfaceRaised }} contentFit="cover" cachePolicy="memory-disk" /> : <Icon name="chevron-right" size={22} color={CINEMAX.muted} />}
              </Pressable>
            ))}
            {!newsQuery.isLoading && !newsQuery.isError && !newsQuery.data?.length ? <EmptyState icon="public" title="No news yet" detail="GoalNivo did not return any current stories." /> : null}
          </>
        ) : null}
      </ScrollView>
    </ScreenShell>
  );
}
