import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, TextInput, View } from "react-native";
import { ScaledText as Text } from "@/components/scaled-text";

import { AppHeader, Chip, CINEMAX, EmptyState, Icon, ScreenShell , SkeletonRows, ErrorState } from "@/components/cinemax";
import type { SportEvent } from "@shared/live";
import { trpc } from "@/lib/trpc";

type StatusFilter = "all" | "live" | "upcoming" | "finished";

function eventTitle(event: SportEvent): string {
  return event.teamA && event.teamB ? `${event.teamA} v ${event.teamB}` : event.name || event.category;
}

export default function SportStreamScreen() {
  const router = useRouter();
  const query = trpc.sports.events.useQuery(undefined, { staleTime: 60_000, refetchInterval: 60_000 });
  const events = query.data ?? [];
  const [category, setCategory] = useState("All");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [search, setSearch] = useState("");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(timer);
  }, []);
  const elapsed = (event: SportEvent) => {
    if (!event.startMs) return "";
    const totalSec = Math.max(0, Math.floor((now - event.startMs) / 1000));
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const categories = useMemo(() => ["All", ...new Set(events.map((event) => event.category).filter(Boolean))], [events]);
  const counts = useMemo(() => ({
    all: events.length,
    live: events.filter((event) => event.live).length,
    upcoming: events.filter((event) => !event.live && !event.ended).length,
    finished: events.filter((event) => event.ended).length,
  }), [events]);

  const filtered = useMemo(() => events.filter((event) => {
    if (category !== "All" && event.category !== category) return false;
    if (status === "live" && !event.live) return false;
    if (status === "upcoming" && (event.live || event.ended)) return false;
    if (status === "finished" && !event.ended) return false;
    if (search.trim()) {
      const haystack = `${eventTitle(event)} ${event.category}`.toLowerCase();
      if (!haystack.includes(search.trim().toLowerCase())) return false;
    }
    return true;
  }), [events, category, status, search]);

  const openEvent = (event: SportEvent) => {
    if (!event.links) return;
    router.push({ pathname: "/sports-event", params: { link: event.links, title: eventTitle(event) } });
  };

  return (
    <ScreenShell>
      <AppHeader title="Sport Stream" showBack />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }}>
        <Text style={{ color: CINEMAX.muted, fontSize: 12, paddingHorizontal: 16, marginTop: 8 }}>{events.length} events · live streams from the sports feed</Text>
        <View style={{ marginHorizontal: 16, marginTop: 12, paddingHorizontal: 13, borderRadius: 16, backgroundColor: CINEMAX.surface, flexDirection: "row", alignItems: "center", gap: 9 }}>
          <Icon name="search" size={19} color={CINEMAX.muted} />
          <TextInput value={search} onChangeText={setSearch} placeholder="Search events, teams or leagues" placeholderTextColor={CINEMAX.muted} style={{ flex: 1, color: CINEMAX.white, fontSize: 13, paddingVertical: 12 }} />
          {search ? <Pressable onPress={() => setSearch("")} hitSlop={8}><Icon name="close" size={18} color={CINEMAX.muted} /></Pressable> : null}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingTop: 14 }}>
          {categories.map((item) => (
            <Chip key={item} label={item} active={category === item} onPress={() => setCategory(item)} />
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingTop: 10 }}>
          {([["all", `All (${counts.all})`], ["live", `Live (${counts.live})`], ["upcoming", `Upcoming (${counts.upcoming})`], ["finished", `Finished (${counts.finished})`]] as [StatusFilter, string][]).map(([key, label]) => (
            <Chip key={key} label={label} active={status === key} onPress={() => setStatus(key)} />
          ))}
        </ScrollView>
        {query.isLoading ? <SkeletonRows count={3} /> : null}
        {query.isError ? <ErrorState title="Streams unavailable" detail="Check your connection and try again." onRetry={() => void query.refetch()} /> : null}
        <View style={{ marginTop: 16 }}>
          {filtered.map((event) => (
            <Pressable key={event.id} onPress={() => openEvent(event)} style={({ pressed }) => [{ marginHorizontal: 16, marginBottom: 12, borderRadius: 16, overflow: "hidden", backgroundColor: CINEMAX.surface, borderWidth: event.live ? 1 : 0, borderColor: CINEMAX.red }, pressed && { opacity: 0.75 }]}>
              <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: "rgba(0,0,0,0.35)", paddingHorizontal: 14, paddingVertical: 8 }}>
                <Text style={{ color: CINEMAX.white, fontSize: 10, fontWeight: "900", letterSpacing: 1, flex: 1 }}>{event.category.toUpperCase()}</Text>
                <Icon name="sensors" size={17} color={event.live ? CINEMAX.red : CINEMAX.muted} />
              </View>
              <View style={{ padding: 14 }}>
                <Text style={{ color: event.live ? CINEMAX.red : CINEMAX.muted, fontSize: 11, fontWeight: "900", textAlign: "center" }}>
                  {event.live ? "● Live" : event.ended ? "Finished" : "Upcoming"}
                </Text>
                <Text style={{ color: CINEMAX.muted, fontSize: 11, textAlign: "center", marginTop: 3 }}>
                  {event.live && event.startMs ? elapsed(event) : event.date ? `${event.date}${event.time ? ` · ${event.time}` : ""}` : ""}
                </Text>
                <View style={{ flexDirection: "row", alignItems: "center", marginTop: 10, gap: 8 }}>
                  <Text style={{ color: CINEMAX.white, fontSize: 14, fontWeight: "800", flex: 1, textAlign: "right" }} numberOfLines={2}>{event.teamA || event.name || event.category}</Text>
                  <Text style={{ color: CINEMAX.muted, fontSize: 11, fontWeight: "900" }}>v</Text>
                  <Text style={{ color: CINEMAX.white, fontSize: 14, fontWeight: "800", flex: 1 }} numberOfLines={2}>{event.teamB || ""}</Text>
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", marginTop: 12 }}>
                  <Text style={{ color: CINEMAX.muted, fontSize: 11, flex: 1 }}>{event.streamCount > 0 ? `${event.streamCount} stream${event.streamCount === 1 ? "" : "s"}` : "Choose stream"}</Text>
                  <Text style={{ color: CINEMAX.white, fontSize: 12, fontWeight: "800" }}>Watch ›</Text>
                </View>
              </View>
            </Pressable>
          ))}
        </View>
        {!query.isLoading && !query.isError && !filtered.length ? <EmptyState icon="sports-soccer" title="No events found" detail="No streams match this filter right now. Try another category or check back closer to kick-off." /> : null}
      </ScrollView>
    </ScreenShell>
  );
}
