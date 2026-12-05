import { useLocalSearchParams } from "expo-router";
import { ActivityIndicator, Image, ScrollView, Text, View } from "react-native";

import { AppHeader, CINEMAX, EmptyState, ScreenShell } from "@/components/cinemax";
import { trpc } from "@/lib/trpc";

export default function StandingsScreen() {
  const params = useLocalSearchParams<{ leagueId?: string; league?: string }>();
  const leagueId = String(params.leagueId ?? "");
  const query = trpc.sports.standings.useQuery({ leagueId }, { enabled: Boolean(leagueId), staleTime: 5 * 60 * 1000 });
  const groups = query.data ?? [];

  return (
    <ScreenShell>
      <AppHeader title={String(params.league ?? "League Table")} showBack />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }}>
        {query.isLoading ? <ActivityIndicator color={CINEMAX.red} style={{ marginTop: 24 }} /> : null}
        {query.isError ? <Text style={{ color: "#FFB8BA", textAlign: "center", margin: 18 }}>The league table is temporarily unavailable.</Text> : null}
        {groups.map((group) => (
          <View key={group.group} style={{ marginHorizontal: 16, marginTop: 16, padding: 14, borderRadius: 18, backgroundColor: CINEMAX.surface }}>
            {groups.length > 1 ? <Text style={{ color: CINEMAX.white, fontSize: 14, fontWeight: "900", marginBottom: 8 }}>{group.group}</Text> : null}
            <View style={{ flexDirection: "row", alignItems: "center", paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: CINEMAX.border }}>
              <Text style={{ color: CINEMAX.muted, fontSize: 10, fontWeight: "900", width: 24 }}>#</Text>
              <Text style={{ color: CINEMAX.muted, fontSize: 10, fontWeight: "900", flex: 1 }}>TEAM</Text>
              {["P", "W", "D", "L", "GD"].map((label) => (
                <Text key={label} style={{ color: CINEMAX.muted, fontSize: 10, fontWeight: "900", width: 26, textAlign: "center" }}>{label}</Text>
              ))}
              <Text style={{ color: CINEMAX.muted, fontSize: 10, fontWeight: "900", width: 30, textAlign: "center" }}>PTS</Text>
            </View>
            {group.rows.map((row) => (
              <View key={`${row.rank}-${row.teamName}`} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.04)" }}>
                <Text style={{ color: row.rank <= 4 ? CINEMAX.red : CINEMAX.white, fontSize: 12, fontWeight: "900", width: 24 }}>{row.rank}</Text>
                {row.avatar ? <Image source={{ uri: row.avatar }} style={{ width: 22, height: 22, borderRadius: 11, marginRight: 8, backgroundColor: CINEMAX.surfaceRaised }} /> : null}
                <Text style={{ color: CINEMAX.white, fontSize: 12, fontWeight: "700", flex: 1 }} numberOfLines={1}>{row.teamName}</Text>
                {[row.played, row.won, row.drawn, row.lost, row.goalDifference].map((value, index) => (
                  <Text key={index} style={{ color: CINEMAX.muted, fontSize: 12, width: 26, textAlign: "center" }}>{value}</Text>
                ))}
                <Text style={{ color: CINEMAX.white, fontSize: 12, fontWeight: "900", width: 30, textAlign: "center" }}>{row.points}</Text>
              </View>
            ))}
          </View>
        ))}
        {!query.isLoading && !query.isError && !groups.length ? <EmptyState icon="emoji-events" title="No table available" detail="Standings are not published for this league yet." /> : null}
      </ScrollView>
    </ScreenShell>
  );
}
