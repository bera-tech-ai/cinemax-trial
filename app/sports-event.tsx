import { useLocalSearchParams, useRouter } from "expo-router";
import { Pressable, ScrollView, View } from "react-native";
import { ScaledText as Text } from "@/components/scaled-text";

import { AppHeader, CINEMAX, EmptyState, Icon, ScreenShell, SkeletonRows , ErrorState } from "@/components/cinemax";
import { useSportChannels } from "@/lib/sport-channels";

export default function SportsEventScreen() {
  const router = useRouter();
  const { link, title } = useLocalSearchParams<{ link?: string; title?: string }>();
  // Phone-direct first (residential IP), server fallback. A failed probe
  // only orders the list — channels are never disabled, the phone tries.
  const query = useSportChannels(String(link ?? ""));
  const allChannels = query.data ?? [];
  // DRM feeds play through the native live player, so every channel is
  // offered; working HLS is listed first, DRM after (see sortSportChannels).
  const channels = allChannels;
  return (
    <ScreenShell>
      <AppHeader title={String(title ?? "Sports event")} showBack />
      <ScrollView contentContainerStyle={{ paddingBottom: 30 }}>
        <View style={{ alignItems: "center", paddingHorizontal: 24, paddingTop: 20 }}>
          <View style={{ width: 74, height: 74, borderRadius: 37, borderWidth: 2, borderColor: CINEMAX.border, alignItems: "center", justifyContent: "center" }}>
            <Icon name="sensors" size={32} color={CINEMAX.white} />
          </View>
          <Text style={{ color: CINEMAX.white, fontSize: 20, fontWeight: "900", textAlign: "center", marginTop: 14 }}>{channels.length > 1 ? "Multiple Streams Available" : String(title ?? "Live stream")}</Text>
          {channels.length > 1 ? <Text style={{ color: CINEMAX.white, fontSize: 14, fontWeight: "800", textAlign: "center", marginTop: 5 }}>{String(title ?? "")}</Text> : null}
          <Text style={{ color: CINEMAX.muted, fontSize: 12, textAlign: "center", marginTop: 5 }}>Choose your preferred stream. Stream stuck or blank? Try another server.</Text>
        </View>
        {query.isLoading ? <SkeletonRows count={3} /> : null}
        {query.isError ? <ErrorState title="Channels unavailable" detail="Check your connection and try again." onRetry={() => void query.refetch()} /> : null}
        {channels.map((channel) => (
          <Pressable key={`${channel.name}-${channel.url}`} onPress={() => router.push({ pathname: "/player", params: { url: channel.url, title: `${title ?? "Sports event"} · ${channel.name}`, live: "1", eventLink: String(link ?? ""), servers: JSON.stringify(channels.map((entry) => ({ name: entry.name, url: entry.url, tag: entry.tag, scheme: entry.scheme, api: entry.api, tokenApi: entry.tokenApi, drm: entry.drm }))) } })} style={({ pressed }) => [{ marginHorizontal: 16, marginTop: 12, padding: 16, borderRadius: 16, backgroundColor: CINEMAX.surface, flexDirection: "row", alignItems: "center", gap: 12 }, pressed && { opacity: 0.72 }]}>
            <Icon name="format-list-bulleted" size={22} color={CINEMAX.white} />
            <Text style={{ color: CINEMAX.white, fontWeight: "800", flex: 1 }}>{channel.name}</Text>
            {channel.tag ? (
              <View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 9, backgroundColor: CINEMAX.surfaceRaised }}>
                <Text style={{ color: CINEMAX.white, fontSize: 10, fontWeight: "900" }}>{channel.tag}</Text>
              </View>
            ) : null}
          </Pressable>
        ))}
        {!query.isLoading && !query.isError && !channels.length ? <EmptyState icon="live-tv" title="No playable channels" detail="This event currently has no playable feeds. Streams usually appear close to the start time." /> : null}
      </ScrollView>
    </ScreenShell>
  );
}
