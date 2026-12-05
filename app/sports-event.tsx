import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";

import { AppHeader, CINEMAX, EmptyState, Icon, ScreenShell } from "@/components/cinemax";
import { trpc } from "@/lib/trpc";

export default function SportsEventScreen() {
  const router = useRouter();
  const { link, title } = useLocalSearchParams<{ link?: string; title?: string }>();
  const query = trpc.sports.channels.useQuery({ link: String(link ?? "") }, { enabled: Boolean(link) });
  const allChannels = query.data ?? [];
  // DRM-locked feeds can never play in the app — don't offer them at all.
  const channels = allChannels.filter((channel) => !channel.drm);
  return (
    <ScreenShell>
      <AppHeader title={String(title ?? "Sports event")} showBack />
      <ScrollView contentContainerStyle={{ paddingBottom: 30 }}>
        <View style={{ alignItems: "center", paddingHorizontal: 24, paddingTop: 20 }}>
          <View style={{ width: 74, height: 74, borderRadius: 37, borderWidth: 2, borderColor: CINEMAX.red, alignItems: "center", justifyContent: "center" }}>
            <Icon name="sensors" size={32} color={CINEMAX.red} />
          </View>
          <Text style={{ color: CINEMAX.white, fontSize: 20, fontWeight: "900", textAlign: "center", marginTop: 14 }}>{channels.length > 1 ? "Multiple Streams Available" : String(title ?? "Live stream")}</Text>
          {channels.length > 1 ? <Text style={{ color: CINEMAX.white, fontSize: 14, fontWeight: "800", textAlign: "center", marginTop: 5 }}>{String(title ?? "")}</Text> : null}
          <Text style={{ color: CINEMAX.muted, fontSize: 12, textAlign: "center", marginTop: 5 }}>Choose your preferred stream. Stream stuck or blank? Try another server.</Text>
        </View>
        {query.isLoading ? <ActivityIndicator color={CINEMAX.red} style={{ marginTop: 25 }} /> : null}
        {query.isError ? <Text style={{ color: "#FFB8BA", textAlign: "center", margin: 20 }}>No live channel list is available for this event.</Text> : null}
        {channels.map((channel) => (
          <Pressable key={`${channel.name}-${channel.url}`} disabled={channel.alive === false} onPress={() => router.push({ pathname: "/player", params: { url: channel.url, title: `${title ?? "Sports event"} · ${channel.name}`, live: "1", eventLink: String(link ?? "") } })} style={({ pressed }) => [{ marginHorizontal: 16, marginTop: 12, padding: 16, borderRadius: 16, backgroundColor: CINEMAX.surface, flexDirection: "row", alignItems: "center", gap: 12 }, pressed && { opacity: 0.72 }, channel.alive === false && { opacity: 0.45 }]}>
            <Icon name="format-list-bulleted" size={22} color={channel.alive === false ? CINEMAX.muted : CINEMAX.red} />
            <Text style={{ color: CINEMAX.white, fontWeight: "800", flex: 1 }}>{channel.name}</Text>
            {channel.alive === false ? (
              <View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 9, backgroundColor: CINEMAX.surfaceRaised }}>
                <Text style={{ color: CINEMAX.muted, fontSize: 10, fontWeight: "900" }}>NOT RESPONDING</Text>
              </View>
            ) : channel.tag ? (
              <View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 9, backgroundColor: "rgba(255,21,27,0.16)" }}>
                <Text style={{ color: "#FF6B6F", fontSize: 10, fontWeight: "900" }}>{channel.tag}</Text>
              </View>
            ) : null}
          </Pressable>
        ))}
        {!query.isLoading && !query.isError && !channels.length ? <EmptyState icon="live-tv" title="No playable channels" detail={allChannels.length ? "This event only has locked (DRM) feeds right now, which the app cannot play yet." : "This event currently has no playable feeds. Streams usually appear close to the start time."} /> : null}
      </ScrollView>
    </ScreenShell>
  );
}
