import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from "react-native";

import { AppHeader, Chip, CINEMAX, EmptyState, Icon, PosterRail, ScreenShell, SectionHeader, posterImages } from "@/components/cinemax";
import type { MatchEventItem, SportMatch } from "@shared/live";
import { trpc } from "@/lib/trpc";

type TabKey = "watch" | "events" | "stats" | "lineups" | "h2h" | "commentary";

const TABS: { key: TabKey; label: string }[] = [
  { key: "watch", label: "Watch" },
  { key: "events", label: "Events" },
  { key: "stats", label: "Stats" },
  { key: "lineups", label: "Lineups" },
  { key: "h2h", label: "H2H" },
  { key: "commentary", label: "Commentary" },
];

function kickoff(match?: SportMatch | null): string {
  if (!match?.startTime) return "";
  return new Date(match.startTime).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

function eventIcon(event: MatchEventItem): { bg: string; label: string } {
  if (event.type.includes("GOAL")) return { bg: CINEMAX.red, label: "GOAL" };
  if (event.type.includes("RED_CARD")) return { bg: "#D50000", label: "RED" };
  if (event.type.includes("YELLOW_CARD")) return { bg: "#F9A825", label: "YEL" };
  if (event.type.includes("SUBSTITUTION")) return { bg: "#2E7D32", label: "SUB" };
  if (event.type.includes("PENALTY")) return { bg: "#6A1B9A", label: "PEN" };
  return { bg: CINEMAX.surfaceRaised, label: "•" };
}

function scopeLabel(scope: string, homeName: string, awayName: string): string {
  if (scope === "H2H_SCOPE_HEAD_TO_HEAD") return "Head to head";
  if (scope === "H2H_SCOPE_HOME_TEAM_RECENT") return `${homeName} — recent matches`;
  if (scope === "H2H_SCOPE_AWAY_TEAM_RECENT") return `${awayName} — recent matches`;
  return scope.replace(/^H2H_SCOPE_/, "").replace(/_/g, " ");
}

export default function MatchCentreScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; leagueId?: string; league?: string }>();
  const matchId = String(params.id ?? "");
  const [tab, setTab] = useState<TabKey>("watch");

  const detail = trpc.sports.matchDetail.useQuery({ matchId }, { enabled: Boolean(matchId), staleTime: 30_000, refetchInterval: 60_000 });
  const events = trpc.sports.matchEvents.useQuery({ matchId }, { enabled: Boolean(matchId) && tab === "events", staleTime: 30_000 });
  const stats = trpc.sports.matchStats.useQuery({ matchId }, { enabled: Boolean(matchId) && tab === "stats", staleTime: 60_000 });
  const lineup = trpc.sports.matchLineup.useQuery({ matchId }, { enabled: Boolean(matchId) && tab === "lineups", staleTime: 60_000 });
  const h2h = trpc.sports.matchH2h.useQuery({ matchId }, { enabled: Boolean(matchId) && tab === "h2h", staleTime: 60_000 });
  const flow = trpc.sports.matchFlow.useQuery({ matchId, lastSort: "" }, { enabled: Boolean(matchId) && tab === "commentary", staleTime: 30_000 });
  const streamEvents = trpc.sports.events.useQuery(undefined, { enabled: tab === "watch", staleTime: 60_000 });

  const match = detail.data;
  // The match's own signed stream link is unreliable (it can refuse the
  // phone's connection), so the Watch tab also looks up the same fixture in
  // the stream-events feed — those channels are the open ones that actually
  // play, and they come with server switching in the player.
  // Team names differ between the two provider feeds ("Manchester United"
  // in the match data, "Man Utd" in the stream feed), so matching is
  // token-based: filler words drop out, abbreviations and nicknames
  // expand, and a token also matches when one side prefixes the other
  // ("man" ~ "manchester"). The shorter name must be fully covered, any
  // extra tokens on the longer side must be generic (United, City, …),
  // and at least one token must match exactly — that keeps "Man Utd"
  // from ever matching "Manchester City". Both teams must match.
  const GENERIC_TOKENS = ["united", "city", "town", "rovers", "wanderers", "albion", "county", "athletic", "hotspur", "hove"];
  const teamTokens = (value: string) => value.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean)
    .filter((token) => !["fc", "afc", "sc", "cf"].includes(token))
    .map((token) => (token === "utd" ? "united" : token === "spurs" ? "tottenham" : token === "wolves" ? "wolverhampton" : token));
  const tokenMatch = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 3 && (a.startsWith(b) || b.startsWith(a)));
  const sameTeam = (a: string, b: string) => {
    const x = teamTokens(a);
    const y = teamTokens(b);
    if (!x.length || !y.length) return false;
    const [shorter, longer] = x.length <= y.length ? [x, y] : [y, x];
    const used = new Set<number>();
    let exact = false;
    for (const token of shorter) {
      const index = longer.findIndex((other, i) => !used.has(i) && tokenMatch(token, other));
      if (index < 0) return false;
      used.add(index);
      if (token === longer[index]) exact = true;
    }
    if (!exact) return false;
    return longer.every((token, i) => used.has(i) || GENERIC_TOKENS.includes(token));
  };
  const feedEvent = match ? (streamEvents.data ?? []).find((event) => (sameTeam(event.teamA, match.team1.name) && sameTeam(event.teamB, match.team2.name)) || (sameTeam(event.teamA, match.team2.name) && sameTeam(event.teamB, match.team1.name))) : undefined;
  const feedChannels = trpc.sports.channels.useQuery({ link: feedEvent?.links ?? "" }, { enabled: Boolean(feedEvent?.links), staleTime: 60_000 });
  const leagueId = String(params.leagueId ?? match?.leagueId ?? "");
  const leagueName = String(params.league ?? match?.league ?? "League");
  const matchPlayable = (match?.channels ?? []).filter((channel) => !channel.drm);
  const openStream = (url: string, title: string, withServers = false) => url && router.push({ pathname: "/player", params: { url, title, live: "1", ...(withServers && match && matchPlayable.length > 1 ? { servers: JSON.stringify(matchPlayable.map((channel) => ({ name: channel.name, url: channel.url, tag: channel.tag }))) } : {}) } });
  const openFeedStream = (url: string, title: string) => {
    const list = (feedChannels.data ?? []).filter((channel) => !channel.drm && channel.alive !== false).map((channel) => ({ name: channel.name, url: channel.url, tag: channel.tag }));
    return url && router.push({ pathname: "/player", params: { url, title, live: "1", ...(feedEvent?.links ? { eventLink: feedEvent.links } : {}), ...(list.length > 1 ? { servers: JSON.stringify(list) } : {}) } });
  };
  const feedPlayable = (feedChannels.data ?? []).filter((channel) => !channel.drm);

  const statPeriod = stats.data?.find((period) => period.label === "Full time") ?? stats.data?.[stats.data.length - 1];

  return (
    <ScreenShell>
      <AppHeader title={leagueName || "Match Centre"} showBack />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }}>
        <View style={{ marginHorizontal: 16, marginTop: 8, padding: 18, borderRadius: 22, backgroundColor: CINEMAX.surface }}>
          <Text style={{ color: match?.live ? CINEMAX.red : CINEMAX.muted, fontSize: 11, fontWeight: "900", letterSpacing: 1, textAlign: "center" }}>
            {detail.isLoading ? "LOADING…" : match?.live ? "● LIVE NOW" : match?.ended ? "FULL TIME" : kickoff(match) || "UPCOMING"}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", marginTop: 14, gap: 8 }}>
            <View style={{ flex: 1, alignItems: "center" }}>
              {match?.team1.avatar ? <Image source={{ uri: match.team1.avatar }} style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: CINEMAX.surfaceRaised }} /> : null}
              <Text style={{ color: CINEMAX.white, fontSize: 14, fontWeight: "800", textAlign: "center", marginTop: 8 }}>{match?.team1.name || "Home"}</Text>
            </View>
            <View style={{ alignItems: "center", minWidth: 86 }}>
              <Text style={{ color: CINEMAX.white, fontSize: 30, fontWeight: "900" }}>{match ? `${match.team1.score || "–"} : ${match.team2.score || "–"}` : "– : –"}</Text>
              {match?.round ? <Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 4 }}>{match.round}</Text> : null}
            </View>
            <View style={{ flex: 1, alignItems: "center" }}>
              {match?.team2.avatar ? <Image source={{ uri: match.team2.avatar }} style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: CINEMAX.surfaceRaised }} /> : null}
              <Text style={{ color: CINEMAX.white, fontSize: 14, fontWeight: "800", textAlign: "center", marginTop: 8 }}>{match?.team2.name || "Away"}</Text>
            </View>
          </View>
          {leagueId ? (
            <Pressable onPress={() => router.push({ pathname: "/standings/[leagueId]", params: { leagueId, league: leagueName } })} style={{ marginTop: 14, alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, backgroundColor: CINEMAX.surfaceRaised }}>
              <Icon name="emoji-events" size={16} color={CINEMAX.red} />
              <Text style={{ color: CINEMAX.white, fontSize: 12, fontWeight: "800" }}>League table</Text>
            </Pressable>
          ) : null}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingTop: 16 }}>
          {TABS.map((item) => (
            <Chip key={item.key} label={item.label} active={tab === item.key} onPress={() => setTab(item.key)} />
          ))}
        </ScrollView>

        {tab === "watch" ? (
          <View>
            {detail.isLoading ? <ActivityIndicator color={CINEMAX.red} style={{ marginTop: 24 }} /> : null}
            {detail.isError ? <Text style={{ color: "#FFB8BA", textAlign: "center", margin: 18 }}>Match data is temporarily unavailable.</Text> : null}
            {feedPlayable.length ? (
              <>
                <SectionHeader title="Watch live" action={`${feedPlayable.length} server${feedPlayable.length === 1 ? "" : "s"}`} />
                {feedPlayable.map((channel, index) => (
                  <Pressable key={`${channel.url}-${index}`} disabled={channel.alive === false} onPress={() => openFeedStream(channel.url, `${match?.team1.name} v ${match?.team2.name}`)} style={({ pressed }) => [{ marginHorizontal: 16, marginBottom: 10, padding: 14, borderRadius: 16, backgroundColor: CINEMAX.surfaceRaised, flexDirection: "row", alignItems: "center", gap: 12 }, pressed && { opacity: 0.72 }, channel.alive === false && { opacity: 0.45 }]}>
                    <View style={{ width: 38, height: 38, borderRadius: 13, backgroundColor: channel.alive === false ? CINEMAX.surface : CINEMAX.red, alignItems: "center", justifyContent: "center" }}><Icon name="play-arrow" size={20} color={CINEMAX.onAccent} /></View>
                    <Text style={{ color: CINEMAX.white, fontWeight: "800", flex: 1 }}>{channel.name || `Server ${index + 1}`}</Text>
                    {channel.alive === false ? <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: CINEMAX.surface }}><Text style={{ color: CINEMAX.muted, fontSize: 10, fontWeight: "900" }}>NOT RESPONDING</Text></View> : channel.tag ? <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: CINEMAX.surface }}><Text style={{ color: CINEMAX.white, fontSize: 10, fontWeight: "900" }}>{channel.tag}</Text></View> : null}
                    <Icon name="chevron-right" size={22} color={CINEMAX.muted} />
                  </Pressable>
                ))}
                <Text style={{ color: CINEMAX.muted, fontSize: 11, paddingHorizontal: 16, marginBottom: 6, lineHeight: 16 }}>Stream stuck or blank? Switch servers inside the player — tap the Servers button while watching.</Text>
              </>
            ) : null}
            {match && (matchPlayable.length || match.playPath) && !feedPlayable.length ? (
              <>
                <SectionHeader title="Watch live" action={`${matchPlayable.length || 1} channel${(matchPlayable.length || 1) === 1 ? "" : "s"}`} />
                {(matchPlayable.length ? matchPlayable : [{ name: "Live stream", url: match.playPath, scheme: "", api: "", tokenApi: "", tag: "", colorHex: "", drm: false, alive: null }]).map((channel, index) => (
                  <Pressable key={`${channel.url}-${index}`} onPress={() => openStream(channel.url, `${match.team1.name} v ${match.team2.name}`, true)} style={({ pressed }) => [{ marginHorizontal: 16, marginBottom: 10, padding: 14, borderRadius: 16, backgroundColor: CINEMAX.surfaceRaised, flexDirection: "row", alignItems: "center", gap: 12 }, pressed && { opacity: 0.72 }]}>
                    <View style={{ width: 38, height: 38, borderRadius: 13, backgroundColor: CINEMAX.red, alignItems: "center", justifyContent: "center" }}><Icon name="play-arrow" size={20} color={CINEMAX.onAccent} /></View>
                    <Text style={{ color: CINEMAX.white, fontWeight: "800", flex: 1 }}>{channel.name || `Channel ${index + 1}`}</Text>
                    <Icon name="chevron-right" size={22} color={CINEMAX.muted} />
                  </Pressable>
                ))}
              </>
            ) : null}
            {match && !matchPlayable.length && !match.playPath && !feedPlayable.length && !detail.isLoading ? (
              <Text style={{ color: CINEMAX.muted, fontSize: 12, paddingHorizontal: 16, marginTop: 16, lineHeight: 18 }}>No stream is listed for this match yet. Streams usually appear close to kick-off — check the Sports page's live stream events too.</Text>
            ) : null}
            {match?.highlights.length ? (
              <>
                <SectionHeader title="Highlights" action="" />
                <PosterRail items={match.highlights.map((clip) => ({ id: clip.id, title: clip.title || "Highlight", meta: clip.source || leagueName, image: clip.cover || posterImages[2] }))} onPress={(item) => openStream(match.highlights.find((clip) => clip.id === item.id)?.url || "", item.title)} />
              </>
            ) : null}
            {match?.replays.length ? (
              <>
                <SectionHeader title="Replays" action="" />
                <PosterRail items={match.replays.map((clip) => ({ id: clip.id, title: clip.title || "Replay", meta: clip.source || leagueName, image: clip.cover || posterImages[2] }))} onPress={(item) => openStream(match.replays.find((clip) => clip.id === item.id)?.url || "", item.title)} />
              </>
            ) : null}
          </View>
        ) : null}

        {tab === "events" ? (
          <View style={{ paddingHorizontal: 16, marginTop: 16 }}>
            {events.isLoading ? <ActivityIndicator color={CINEMAX.red} /> : null}
            {events.data?.length ? events.data.map((event) => {
              const badge = eventIcon(event);
              return (
                <View key={event.id} style={{ flexDirection: "row", gap: 12, marginBottom: 12, padding: 12, borderRadius: 14, backgroundColor: CINEMAX.surface }}>
                  <View style={{ alignItems: "center", width: 44 }}>
                    <Text style={{ color: CINEMAX.white, fontWeight: "900", fontSize: 13 }}>{event.minute ? `${event.minute}'` : ""}</Text>
                    <View style={{ marginTop: 5, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: badge.bg }}><Text style={{ color: "#FFFFFF", fontSize: 9, fontWeight: "900" }}>{badge.label}</Text></View>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: CINEMAX.white, fontWeight: "800", fontSize: 13 }}>{event.playerName || event.type.replace(/^MATCH_EVENT_TYPE_/, "").replace(/_/g, " ")}</Text>
                    {event.relatedPlayerName ? <Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 2 }}>{event.type.includes("SUBSTITUTION") ? `for ${event.relatedPlayerName}` : event.relatedPlayerName}</Text> : null}
                    <Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 2 }}>{event.side === "TEAM_SIDE_HOME" ? match?.team1.name : event.side === "TEAM_SIDE_AWAY" ? match?.team2.name : ""}{event.type.includes("GOAL") ? ` · ${event.homeScore}–${event.awayScore}` : ""}</Text>
                  </View>
                </View>
              );
            }) : null}
            {!events.isLoading && !events.data?.length ? <EmptyState icon="sports-soccer" title="No events yet" detail="Goals, cards and substitutions will appear here as they happen." /> : null}
          </View>
        ) : null}

        {tab === "stats" ? (
          <View style={{ paddingHorizontal: 16, marginTop: 16 }}>
            {stats.isLoading ? <ActivityIndicator color={CINEMAX.red} /> : null}
            {statPeriod ? (
              <View style={{ padding: 16, borderRadius: 18, backgroundColor: CINEMAX.surface }}>
                <Text style={{ color: CINEMAX.muted, fontSize: 11, fontWeight: "900", letterSpacing: 1, marginBottom: 10 }}>{statPeriod.label.toUpperCase()}</Text>
                {statPeriod.items.map((item) => {
                  const home = Number.parseFloat(item.home) || 0;
                  const away = Number.parseFloat(item.away) || 0;
                  const total = home + away;
                  const homeShare = total > 0 ? home / total : 0.5;
                  return (
                    <View key={item.code} style={{ marginBottom: 13 }}>
                      <View style={{ flexDirection: "row", alignItems: "center" }}>
                        <Text style={{ color: CINEMAX.white, fontWeight: "900", width: 44 }}>{item.home}</Text>
                        <Text style={{ color: CINEMAX.muted, fontSize: 12, flex: 1, textAlign: "center" }}>{item.label}</Text>
                        <Text style={{ color: CINEMAX.white, fontWeight: "900", width: 44, textAlign: "right" }}>{item.away}</Text>
                      </View>
                      <View style={{ flexDirection: "row", gap: 4, marginTop: 6 }}>
                        <View style={{ flex: homeShare, height: 4, borderRadius: 2, backgroundColor: CINEMAX.red }} />
                        <View style={{ flex: 1 - homeShare, height: 4, borderRadius: 2, backgroundColor: CINEMAX.border }} />
                      </View>
                    </View>
                  );
                })}
              </View>
            ) : null}
            {!stats.isLoading && !statPeriod ? <EmptyState icon="bar-chart" title="No stats yet" detail="Match statistics appear once the match is under way." /> : null}
          </View>
        ) : null}

        {tab === "lineups" ? (
          <View style={{ paddingHorizontal: 16, marginTop: 16 }}>
            {lineup.isLoading ? <ActivityIndicator color={CINEMAX.red} /> : null}
            {lineup.data && (lineup.data.home || lineup.data.away) ? (
              <>
                {[{ label: match?.team1.name || "Home", team: lineup.data.home }, { label: match?.team2.name || "Away", team: lineup.data.away }].map(({ label, team }) => team ? (
                  <View key={label} style={{ marginBottom: 16, padding: 16, borderRadius: 18, backgroundColor: CINEMAX.surface }}>
                    <View style={{ flexDirection: "row", alignItems: "center" }}>
                      <Text style={{ color: CINEMAX.white, fontSize: 15, fontWeight: "900", flex: 1 }}>{label}</Text>
                      {team.formation ? <Text style={{ color: CINEMAX.red, fontWeight: "900" }}>{team.formation}</Text> : null}
                    </View>
                    {team.starters.map((player) => (
                      <View key={`${player.shirtNumber}-${player.name}`} style={{ flexDirection: "row", alignItems: "center", marginTop: 9, gap: 10 }}>
                        <Text style={{ color: CINEMAX.muted, fontWeight: "900", width: 26 }}>{player.shirtNumber || ""}</Text>
                        <Text style={{ color: CINEMAX.white, fontSize: 13, flex: 1 }}>{player.name}{player.captain ? " (C)" : ""}</Text>
                        <Text style={{ color: CINEMAX.muted, fontSize: 11 }}>{player.position}</Text>
                        {player.rating ? <Text style={{ color: CINEMAX.white, fontSize: 11, fontWeight: "800" }}>{player.rating}</Text> : null}
                      </View>
                    ))}
                    {team.substitutes.length ? <Text style={{ color: CINEMAX.muted, fontSize: 11, fontWeight: "900", letterSpacing: 1, marginTop: 14 }}>SUBSTITUTES</Text> : null}
                    {team.substitutes.map((player) => (
                      <View key={`sub-${player.shirtNumber}-${player.name}`} style={{ flexDirection: "row", alignItems: "center", marginTop: 7, gap: 10 }}>
                        <Text style={{ color: CINEMAX.muted, fontWeight: "900", width: 26 }}>{player.shirtNumber || ""}</Text>
                        <Text style={{ color: CINEMAX.muted, fontSize: 13, flex: 1 }}>{player.name}</Text>
                        <Text style={{ color: CINEMAX.muted, fontSize: 11 }}>{player.position}</Text>
                      </View>
                    ))}
                  </View>
                ) : null)}
              </>
            ) : null}
            {!lineup.isLoading && !lineup.data?.home && !lineup.data?.away ? <EmptyState icon="groups" title="Lineups not announced" detail="Team lineups usually appear about an hour before kick-off." /> : null}
          </View>
        ) : null}

        {tab === "h2h" ? (
          <View style={{ paddingHorizontal: 16, marginTop: 16 }}>
            {h2h.isLoading ? <ActivityIndicator color={CINEMAX.red} /> : null}
            {h2h.data?.map((group) => (
              <View key={`${group.scope}-${group.stageName}`} style={{ marginBottom: 16 }}>
                <Text style={{ color: CINEMAX.white, fontSize: 14, fontWeight: "900" }}>{scopeLabel(group.scope, match?.team1.name ?? "Home", match?.team2.name ?? "Away")}</Text>
                <Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 2 }}>{group.stageName}</Text>
                {group.matches.map((item, index) => (
                  <View key={index} style={{ flexDirection: "row", alignItems: "center", marginTop: 10, padding: 11, borderRadius: 13, backgroundColor: CINEMAX.surface, gap: 8 }}>
                    <Text style={{ color: CINEMAX.muted, fontSize: 10, width: 62 }}>{item.startTime ? new Date(item.startTime).toLocaleDateString([], { day: "numeric", month: "short", year: "2-digit" }) : ""}</Text>
                    <Text style={{ color: CINEMAX.white, fontSize: 12, flex: 1 }} numberOfLines={1}>{item.homeName}</Text>
                    <Text style={{ color: CINEMAX.white, fontSize: 12, fontWeight: "900" }}>{item.homeScore || "–"} – {item.awayScore || "–"}</Text>
                    <Text style={{ color: CINEMAX.white, fontSize: 12, flex: 1, textAlign: "right" }} numberOfLines={1}>{item.awayName}</Text>
                  </View>
                ))}
              </View>
            ))}
            {!h2h.isLoading && !h2h.data?.length ? <EmptyState icon="history" title="No history available" detail="Head-to-head and recent-form data is not available for this match." /> : null}
          </View>
        ) : null}

        {tab === "commentary" ? (
          <View style={{ paddingHorizontal: 16, marginTop: 16 }}>
            {flow.isLoading ? <ActivityIndicator color={CINEMAX.red} /> : null}
            {flow.data?.map((item) => (
              <View key={item.id} style={{ flexDirection: "row", gap: 12, marginBottom: 12 }}>
                <Text style={{ color: CINEMAX.red, fontWeight: "900", fontSize: 12, width: 44 }}>{item.time}</Text>
                <Text style={{ color: CINEMAX.white, fontSize: 13, lineHeight: 19, flex: 1 }}>{item.content}</Text>
              </View>
            ))}
            {!flow.isLoading && !flow.data?.length ? <EmptyState icon="forum" title="No commentary yet" detail="Live text commentary will appear here during the match." /> : null}
          </View>
        ) : null}
      </ScrollView>
    </ScreenShell>
  );
}
