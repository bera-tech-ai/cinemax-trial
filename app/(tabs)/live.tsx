import { Href, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { ScaledText as Text } from "@/components/scaled-text";
import { Image as ExpoImage } from "expo-image";

import { AppHeader, Chip, CINEMAX, DESIGN, EmptyState, ErrorState, Icon, ListRow, LiveBadge, PrimaryButton, ScreenShell, SectionHeader, SkeletonRows } from "@/components/cinemax";
import { ChannelTile, useLiveChannels } from "@/components/live-ui";
import { getActiveProfile, subscribeProfile } from "@/lib/profiles";
import { trpc } from "@/lib/trpc";
import type { SportMatch } from "@shared/live";

function kickoff(match: SportMatch): string {
  if (match.live) return "Live now";
  if (match.ended) return "Full time";
  return match.startTime ? new Date(match.startTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }) : "Time to be confirmed";
}

export default function LiveScreen() {
  const router = useRouter();
  const [kids, setKids] = useState(false);
  const [category, setCategory] = useState("All");
  useEffect(() => {
    let active = true;
    void getActiveProfile().then((profile) => { if (active) setKids(profile.kids); });
    const off = subscribeProfile((profile) => setKids(profile.kids));
    return () => { active = false; off(); };
  }, []);

  const range = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return { startTime: start.getTime(), endTime: start.getTime() + 86_400_000 };
  }, []);
  const dayMatches = trpc.sports.dayMatches.useQuery(range, { staleTime: 60_000, refetchInterval: 60_000, enabled: !kids });
  const sportsHome = trpc.sports.home.useQuery(undefined, { staleTime: 60_000, refetchInterval: 60_000, enabled: !kids });
  const news = trpc.news.list.useQuery(undefined, { staleTime: 5 * 60 * 1000, enabled: !kids });
  const music = trpc.music.search.useQuery({ keyword: "Afrobeats", page: 1 }, { staleTime: 5 * 60 * 1000, enabled: !kids });
  const live = useLiveChannels();

  const matches = useMemo(() => {
    const all = (dayMatches.data ?? []).flatMap((group) => group.matches);
    return [...all].sort((a, b) => Number(b.live) - Number(a.live) || Number(a.ended) - Number(b.ended) || a.startTime - b.startTime);
  }, [dayMatches.data]);
  const liveMatches = matches.filter((match) => match.live);
  const heroMatch = liveMatches.find((match) => match.hasLiveVideo) ?? liveMatches[0] ?? matches.find((match) => !match.ended);
  const channels = live.channels.filter((channel) => !kids || channel.category === "Kids" || channel.id === "akili-kids" || channel.id === "family-tv");
  const categories = ["All", ...new Set(channels.map((channel) => channel.category))];
  const shownChannels = category === "All" ? channels : channels.filter((channel) => channel.category === category);
  const heroChannel = channels[0];
  const loading = live.isLoading || (!kids && dayMatches.isLoading);
  const failed = live.isError && (kids || dayMatches.isError);

  const openMatch = (match: SportMatch) => router.push({ pathname: "/match/[id]", params: { id: match.id, leagueId: match.leagueId, league: match.league } });

  return (
    <ScreenShell>
      <AppHeader title="Live" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 34 }}>
        {loading ? (
          <>
            <View style={{ marginHorizontal: DESIGN.edge, marginTop: 8, height: 196, borderRadius: DESIGN.radiusHero, backgroundColor: CINEMAX.surface }} />
            <SkeletonRows count={3} />
          </>
        ) : failed ? (
          <ErrorState title="Live is unavailable" detail="Check your connection and try again." onRetry={() => { void live.refetch(); void dayMatches.refetch(); }} />
        ) : (
          <>
            {/* Live now hero — a real match or channel, never a stock photo. */}
            {!kids && heroMatch ? (
              <View style={{ marginHorizontal: DESIGN.edge, marginTop: 8, borderRadius: DESIGN.radiusHero, backgroundColor: CINEMAX.surface, padding: 18 }}>
                {heroMatch.live ? <LiveBadge label="LIVE NOW" /> : <Text style={{ color: CINEMAX.muted, fontSize: 11, fontWeight: "900", letterSpacing: 1 }}>NEXT UP · {kickoff(heroMatch).toUpperCase()}</Text>}
                <Text style={{ color: CINEMAX.muted, fontSize: 12, fontWeight: "700", marginTop: 14 }}>{heroMatch.league || "Football"}</Text>
                {[heroMatch.team1, heroMatch.team2].map((team, index) => (
                  <View key={index} style={{ flexDirection: "row", alignItems: "center", gap: 11, marginTop: index === 0 ? 10 : 9 }}>
                    {team.avatar ? <ExpoImage source={{ uri: team.avatar }} style={{ width: 30, height: 30, borderRadius: 15 }} contentFit="contain" cachePolicy="memory-disk" /> : <Icon name="sports-soccer" size={26} color={CINEMAX.muted} />}
                    <Text style={{ color: CINEMAX.white, fontSize: 19, fontWeight: "800", flex: 1 }} numberOfLines={1}>{team.name || (index === 0 ? "Home" : "Away")}</Text>
                    {heroMatch.live || heroMatch.ended ? <Text style={{ color: CINEMAX.white, fontSize: 19, fontWeight: "900" }}>{team.score || "0"}</Text> : null}
                  </View>
                ))}
                <View style={{ marginTop: 18, alignSelf: "flex-start" }}>
                  <PrimaryButton label={heroMatch.live ? "Watch live" : "Match centre"} icon="play-arrow" onPress={() => openMatch(heroMatch)} />
                </View>
              </View>
            ) : heroChannel ? (
              <View style={{ marginHorizontal: DESIGN.edge, marginTop: 8, borderRadius: DESIGN.radiusHero, backgroundColor: CINEMAX.surface, padding: 18 }}>
                <LiveBadge label="LIVE NOW" />
                <Text style={{ color: CINEMAX.white, fontSize: 24, fontWeight: "900", marginTop: 14 }}>{heroChannel.name}</Text>
                <Text style={{ color: CINEMAX.muted, fontSize: 13, marginTop: 5 }}>{heroChannel.category} channel, streaming now.</Text>
                <View style={{ marginTop: 18, alignSelf: "flex-start" }}>
                  <PrimaryButton label="Watch live" icon="play-arrow" onPress={() => router.push({ pathname: "/player", params: { url: heroChannel.url, title: heroChannel.name, live: "1" } })} />
                </View>
              </View>
            ) : (
              <EmptyState icon="live-tv" title="Nothing live right now" detail="Live matches and channels will appear here as soon as they start." />
            )}

            {!kids && liveMatches.length ? (
              <>
                <SectionHeader title="Live matches" action="All football" onPress={() => router.push("/sports" as Href)} />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: DESIGN.edge, gap: 12 }}>
                  {liveMatches.map((match) => (
                    <Pressable key={match.id} onPress={() => openMatch(match)} style={({ pressed }) => [{ width: 248, backgroundColor: CINEMAX.surface, borderRadius: DESIGN.radiusCard, padding: 14 }, pressed && { opacity: 0.72 }]}>
                      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                        <LiveBadge />
                        <Text style={{ color: CINEMAX.muted, fontSize: 11, fontWeight: "700" }} numberOfLines={1}>{match.league}</Text>
                      </View>
                      {[match.team1, match.team2].map((team, index) => (
                        <View key={index} style={{ flexDirection: "row", alignItems: "center", gap: 9, marginTop: index === 0 ? 13 : 8 }}>
                          {team.avatar ? <ExpoImage source={{ uri: team.avatar }} style={{ width: 22, height: 22, borderRadius: 11 }} contentFit="contain" cachePolicy="memory-disk" /> : <Icon name="sports-soccer" size={18} color={CINEMAX.muted} />}
                          <Text style={{ color: CINEMAX.white, fontSize: 13, fontWeight: "700", flex: 1 }} numberOfLines={1}>{team.name}</Text>
                          <Text style={{ color: CINEMAX.white, fontSize: 13, fontWeight: "900" }}>{team.score || "0"}</Text>
                        </View>
                      ))}
                    </Pressable>
                  ))}
                </ScrollView>
              </>
            ) : null}

            {!kids && matches.length ? (
              <>
                <SectionHeader title="Today's football" action="See all" onPress={() => router.push("/sports" as Href)} />
                {matches.slice(0, 5).map((match) => (
                  <Pressable key={match.id} onPress={() => openMatch(match)} style={({ pressed }) => [{ marginHorizontal: DESIGN.edge, marginBottom: 10, padding: 13, borderRadius: DESIGN.radiusCard, backgroundColor: CINEMAX.surface, flexDirection: "row", alignItems: "center", gap: 12 }, pressed && { opacity: 0.72 }]}>
                    <View style={{ width: 58, alignItems: "center" }}>
                      {match.live ? <LiveBadge /> : <Text style={{ color: CINEMAX.white, fontSize: 12, fontWeight: "900" }}>{kickoff(match)}</Text>}
                    </View>
                    <View style={{ width: 1, alignSelf: "stretch", backgroundColor: CINEMAX.border }} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: CINEMAX.white, fontSize: 13, fontWeight: "700" }} numberOfLines={1}>{match.team1.name} v {match.team2.name}</Text>
                      <Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 4 }} numberOfLines={1}>{match.league}{match.live || match.ended ? ` · ${match.team1.score || "0"}–${match.team2.score || "0"}` : ""}</Text>
                    </View>
                    <Icon name="chevron-right" size={22} color={CINEMAX.muted} />
                  </Pressable>
                ))}
              </>
            ) : null}

            <SectionHeader title={kids ? "Kids & family channels" : "Live channels"} action={channels.length ? `${channels.length} on air` : ""} />
            {categories.length > 2 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: DESIGN.edge, gap: 8, paddingBottom: 12 }}>
                {categories.map((item) => <Chip key={item} label={item} active={category === item} onPress={() => setCategory(item)} />)}
              </ScrollView>
            ) : null}
            {shownChannels.length ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, paddingHorizontal: DESIGN.edge }}>
                {shownChannels.map((channel) => <ChannelTile key={channel.id} channel={channel} width="48%" />)}
              </View>
            ) : (
              <Text style={{ color: CINEMAX.muted, fontSize: 13, paddingHorizontal: DESIGN.edge }}>No channels are answering right now.</Text>
            )}

            {!kids ? (
              <>
                <SectionHeader title="More live" action="" />
                <ListRow title="Football & Sports" subtitle="Matches, tables, highlights and replays" icon="sports-soccer" onPress={() => router.push("/sports" as Href)} />
                {(music.data?.length ?? 0) > 0 ? <ListRow title="Music" subtitle="Afrobeats, gospel, amapiano and more" icon="headphones" onPress={() => router.push("/music" as Href)} /> : null}
                {(news.data?.length ?? 0) > 0 ? <ListRow title="News" subtitle="The latest football stories" icon="public" onPress={() => router.push("/news" as Href)} /> : null}
                {(sportsHome.data?.events.length ?? 0) > 0 ? <ListRow title="Live stream events" subtitle="Extra live events and streams" icon="live-tv" onPress={() => router.push("/sport-stream" as Href)} /> : null}
              </>
            ) : null}
          </>
        )}
      </ScrollView>
    </ScreenShell>
  );
}
