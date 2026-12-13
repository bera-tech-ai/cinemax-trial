import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { ScaledText as Text } from "@/components/scaled-text";

import { AppHeader, Chip, CINEMAX, DESIGN, EmptyState, ErrorState, LiveBadge, ScreenShell, SectionHeader, SkeletonRows } from "@/components/cinemax";
import { ChannelTile, useLiveChannels } from "@/components/live-ui";
import { getActiveProfile, subscribeProfile } from "@/lib/profiles";

export default function LiveTvScreen() {
  const [kids, setKids] = useState(false);
  const [category, setCategory] = useState("All");
  const live = useLiveChannels();
  useEffect(() => {
    let active = true;
    void getActiveProfile().then((profile) => { if (active) setKids(profile.kids); });
    const off = subscribeProfile((profile) => setKids(profile.kids));
    return () => { active = false; off(); };
  }, []);

  const channels = live.channels.filter((channel) => !kids || channel.category === "Kids" || channel.id === "akili-kids" || channel.id === "family-tv");
  const categories = ["All", ...new Set(channels.map((channel) => channel.category))];
  const shown = category === "All" ? channels : channels.filter((channel) => channel.category === category);

  return (
    <ScreenShell>
      <AppHeader title="Live TV" showBack action="search" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 34 }}>
        <View style={{ marginHorizontal: DESIGN.edge, marginTop: 8, borderRadius: DESIGN.radiusHero, padding: 18, backgroundColor: CINEMAX.surface }}>
          <LiveBadge label="LIVE TV" />
          <Text style={{ color: CINEMAX.white, fontSize: 24, fontWeight: "900", marginTop: 12 }}>Live TV, Kenya first.</Text>
          <Text style={{ color: CINEMAX.muted, fontSize: 13, lineHeight: 19, marginTop: 5 }}>
            {live.isLoading ? "Checking which channels are on air…" : `${channels.length} channel${channels.length === 1 ? "" : "s"} on air right now${live.isProbing ? " — still checking more…" : ""}. Channels that stop answering are hidden automatically.`}
          </Text>
        </View>

        {live.isLoading ? <SkeletonRows count={4} /> : live.isError ? (
          <ErrorState title="Live TV is unavailable" detail="Check your connection and try again." onRetry={() => void live.refetch()} />
        ) : !channels.length ? (
          <EmptyState icon="live-tv" title="No channels on air" detail="No live channel is answering right now. Try again in a few minutes." />
        ) : (
          <>
            <SectionHeader title="Channels" action="" />
            {categories.length > 2 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: DESIGN.edge, gap: 8, paddingBottom: 12 }}>
                {categories.map((item) => <Chip key={item} label={item} active={category === item} onPress={() => setCategory(item)} />)}
              </ScrollView>
            ) : null}
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, paddingHorizontal: DESIGN.edge }}>
              {shown.map((channel) => <ChannelTile key={channel.id} channel={channel} width="48%" />)}
            </View>
          </>
        )}
      </ScrollView>
    </ScreenShell>
  );
}
