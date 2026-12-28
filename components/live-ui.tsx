import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { ScaledText as Text } from "@/components/scaled-text";

import { CINEMAX, DESIGN, Icon, LiveBadge } from "@/components/cinemax";
import { LIVE_CATALOGUE } from "@/lib/live-catalogue";
import { liveChannels, playableChannels, type PlayableChannel } from "@/lib/live-channels";
import { useQuery } from "@tanstack/react-query";
import { liveTvChannels } from "@/lib/bera-client";

/** Channels that actually answer right now. The bundled catalogue
 *  (Kenya first) merges with any server channels; embedded/YouTube
 *  channels are filtered out so Watch always plays in-app, and dead
 *  playlists are hidden after probing. Confirmed channels appear
 *  progressively, Kenya first. */
export function useLiveChannels() {
  const query = useQuery({ queryKey: ["live-tv"], queryFn: liveTvChannels, staleTime: 10 * 60 * 1000, refetchInterval: 10 * 60 * 1000 });
  const [channels, setChannels] = useState<PlayableChannel[] | null>(null);
  const [probing, setProbing] = useState(true);
  const raw = query.data?.channels;
  useEffect(() => {
    if (query.isLoading) return;
    let active = true;
    setChannels(null);
    setProbing(true);
    void liveChannels([...LIVE_CATALOGUE, ...(raw ?? [])], (confirmed) => { if (active) setChannels(confirmed); })
      .then((result) => { if (active) { setChannels(result); setProbing(false); } });
    return () => { active = false; };
  }, [raw, query.isLoading]);
  return {
    channels: channels ?? [],
    playableCount: playableChannels([...LIVE_CATALOGUE, ...(raw ?? [])]).length,
    isLoading: channels === null,
    isProbing: probing,
    isError: false,
    refetch: query.refetch,
  };
}

export function channelInitials(name: string): string {
  const words = name.replace(/[^A-Za-z0-9 ]/g, "").split(/\s+/).filter(Boolean);
  if (!words.length) return "TV";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function ChannelTile({ channel, width }: { channel: PlayableChannel; width?: number | string }) {
  const router = useRouter();
  return (
    <Pressable
      onPress={() => router.push({ pathname: "/player", params: { url: channel.url, title: channel.name, live: "1" } })}
      style={({ pressed }) => [{ width: width as never, backgroundColor: CINEMAX.surface, borderRadius: DESIGN.radiusCard, padding: 14 }, pressed && { opacity: 0.72 }]}
      accessibilityLabel={`Watch ${channel.name} live`}
    >
      <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" }}>
        <View style={{ width: 52, height: 52, borderRadius: 14, backgroundColor: CINEMAX.surfaceRaised, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: CINEMAX.white, fontSize: 17, fontWeight: "900" }}>{channelInitials(channel.name)}</Text>
        </View>
        <LiveBadge />
      </View>
      <Text style={{ color: CINEMAX.white, fontSize: 14, fontWeight: "800", marginTop: 12 }} numberOfLines={1}>{channel.name}</Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 5, marginTop: 5 }}>
        <Icon name="play-circle-filled" size={15} color={CINEMAX.white} />
        <Text style={{ color: CINEMAX.muted, fontSize: 11 }}>{channel.category} · Live stream</Text>
      </View>
    </Pressable>
  );
}
