import { useEffect, useState } from "react";
import { Pressable, ScrollView, TextInput, View } from "react-native";
import { ScaledText as Text } from "@/components/scaled-text";
import { Image as ExpoImage } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";

import { AppHeader, Chip, CINEMAX, DESIGN, EmptyState, ErrorState, Icon, LiveBadge, ScreenShell, SectionHeader, SkeletonRows } from "@/components/cinemax";
import { ChannelTile, channelInitials, useLiveChannels } from "@/components/live-ui";
import { getActiveProfile, subscribeProfile } from "@/lib/profiles";
import { useQuery } from "@tanstack/react-query";
import { tvCatalogue, tvCategories, tvCountries, tvFeatured, tvStream } from "@/lib/bera-client";

type CatalogueChannel = { id: string; name: string; logo: string; country: string; category: string; streamUrl: string };

function StickyPlayer({ channel, url }: { channel: CatalogueChannel; url: string }) {
  const player = useVideoPlayer(url ? { uri: url } : null, (instance) => { if (url) instance.play(); });
  return (
    <View style={{ backgroundColor: "#000000" }}>
      {url ? <VideoView player={player} style={{ width: "100%", aspectRatio: 16 / 9 }} nativeControls contentFit="contain" /> : null}
      <View style={{ paddingHorizontal: DESIGN.edge, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 8 }}>
        <LiveBadge />
        <Text style={{ color: CINEMAX.white, fontSize: 14, fontWeight: "800", flex: 1 }} numberOfLines={1}>{channel.name}</Text>
        <Text style={{ color: CINEMAX.muted, fontSize: 11 }}>{channel.country} · {channel.category}</Text>
      </View>
    </View>
  );
}

export default function LiveTvScreen() {
  const [kids, setKids] = useState(false);
  const [category, setCategory] = useState("All");
  const live = useLiveChannels();
  // --- Added: full Bera API TV catalogue (existing channels above unchanged) ---
  const [search, setSearch] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [country, setCountry] = useState("KE");
  const [tvCategory, setTvCategory] = useState("");
  const [playing, setPlaying] = useState<CatalogueChannel | null>(null);
  const [playingUrl, setPlayingUrl] = useState("");
  const featured = useQuery({ queryKey: ["tv-featured"], queryFn: tvFeatured, staleTime: 10 * 60 * 1000 });
  const countries = useQuery({ queryKey: ["tv-countries"], queryFn: tvCountries, staleTime: 60 * 60 * 1000 });
  const categoriesQuery = useQuery({ queryKey: ["tv-categories"], queryFn: tvCategories, staleTime: 60 * 60 * 1000 });
  const catalogue = useQuery({ queryKey: ["tv-catalogue", submitted, country, tvCategory], queryFn: () => tvCatalogue({ q: submitted, country: submitted ? "" : country, category: tvCategory, page: 1 }), staleTime: 5 * 60 * 1000 });
  const streamQuery = useQuery({ queryKey: ["tv-stream", playing?.id], queryFn: () => tvStream(playing!.id), enabled: Boolean(playing && !playing.streamUrl) });
  useEffect(() => { if (streamQuery.data?.url) setPlayingUrl(streamQuery.data.url); }, [streamQuery.data]);
  const playChannel = (channel: CatalogueChannel) => { setPlaying(channel); setPlayingUrl(channel.streamUrl || ""); };
  const catalogueChannels = (catalogue.data ?? []) as CatalogueChannel[];
  const featuredChannels = (featured.data ?? []) as CatalogueChannel[];

  useEffect(() => {
    let active = true;
    void getActiveProfile().then((profile) => { if (active) setKids(profile.kids); });
    const off = subscribeProfile((profile) => setKids(profile.kids));
    return () => { active = false; off(); };
  }, []);

  const channels = live.channels.filter((channel) => !kids || channel.category === "Kids" || channel.id === "akili-kids" || channel.id === "family-tv");
  const categories = ["All", ...new Set(channels.map((channel) => channel.category))];
  const shown = category === "All" ? channels : channels.filter((channel) => channel.category === category);

  const catalogueTile = (channel: CatalogueChannel) => (
    <Pressable key={channel.id} onPress={() => playChannel(channel)} style={({ pressed }) => [{ width: "48%", backgroundColor: playing?.id === channel.id ? CINEMAX.surfaceRaised : CINEMAX.surface, borderRadius: DESIGN.radiusCard, padding: 14, borderWidth: playing?.id === channel.id ? 1 : 0, borderColor: CINEMAX.red }, pressed && { opacity: 0.72 }]} accessibilityLabel={`Watch ${channel.name} live`}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" }}>
        {channel.logo ? <ExpoImage source={{ uri: channel.logo }} style={{ width: 52, height: 52, borderRadius: 14 }} contentFit="contain" cachePolicy="memory-disk" /> : (
          <View style={{ width: 52, height: 52, borderRadius: 14, backgroundColor: CINEMAX.surfaceRaised, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: CINEMAX.white, fontSize: 17, fontWeight: "900" }}>{channelInitials(channel.name)}</Text>
          </View>
        )}
        <LiveBadge />
      </View>
      <Text style={{ color: CINEMAX.white, fontSize: 14, fontWeight: "800", marginTop: 12 }} numberOfLines={1}>{channel.name}</Text>
      <Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 5 }} numberOfLines={1}>{channel.country} · {channel.category}</Text>
    </Pressable>
  );

  return (
    <ScreenShell>
      <AppHeader title="Live TV" showBack action="search" />
      {playing ? <StickyPlayer channel={playing} url={playingUrl} /> : null}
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

        {/* Added: Bera API TV catalogue — tap plays in the sticky player above */}
        <SectionHeader title="All TV channels" action={catalogueChannels.length ? `${catalogueChannels.length}` : ""} />
        <View style={{ marginHorizontal: DESIGN.edge, paddingHorizontal: 14, borderRadius: 16, backgroundColor: CINEMAX.surfaceRaised, flexDirection: "row", alignItems: "center" }}>
          <Icon name="search" size={20} color={CINEMAX.muted} />
          <TextInput value={search} onChangeText={setSearch} onSubmitEditing={() => setSubmitted(search.trim())} placeholder="Search 10,000+ channels" placeholderTextColor={CINEMAX.muted} style={{ flex: 1, color: CINEMAX.white, paddingVertical: 14, paddingHorizontal: 10 }} />
          {submitted ? <Pressable onPress={() => { setSearch(""); setSubmitted(""); }}><Text style={{ color: CINEMAX.red, fontWeight: "900" }}>CLEAR</Text></Pressable> : null}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: DESIGN.edge, gap: 8, paddingVertical: 12 }}>
          <Chip label="Kenya" active={country === "KE" && !submitted} onPress={() => { setCountry("KE"); setSubmitted(""); }} />
          {(countries.data ?? []).filter((c) => c.code !== "KE").slice(0, 40).map((c) => (
            <Chip key={c.code} label={c.name} active={country === c.code && !submitted} onPress={() => { setCountry(c.code); setSubmitted(""); }} />
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: DESIGN.edge, gap: 8, paddingBottom: 12 }}>
          <Chip label="All categories" active={!tvCategory} onPress={() => setTvCategory("")} />
          {(categoriesQuery.data ?? []).slice(0, 30).map((item) => (
            <Chip key={item} label={item} active={tvCategory === item} onPress={() => setTvCategory(item)} />
          ))}
        </ScrollView>
        {featuredChannels.length && !submitted && country === "KE" && !tvCategory ? (
          <>
            <SectionHeader title="Featured" action="" />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, paddingHorizontal: DESIGN.edge }}>
              {featuredChannels.slice(0, 12).map(catalogueTile)}
            </View>
          </>
        ) : null}
        {catalogue.isLoading ? <SkeletonRows count={4} /> : catalogue.isError ? (
          <ErrorState title="Channel catalogue unavailable" detail="Check your connection and try again." onRetry={() => void catalogue.refetch()} />
        ) : !catalogueChannels.length ? (
          <EmptyState icon="live-tv" title="No channels found" detail="Try another country, category or search." />
        ) : (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, paddingHorizontal: DESIGN.edge, marginTop: 4 }}>
            {catalogueChannels.map(catalogueTile)}
          </View>
        )}
      </ScrollView>
    </ScreenShell>
  );
}
