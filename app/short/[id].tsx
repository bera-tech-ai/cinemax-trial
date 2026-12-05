import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from "react-native";

import { AppHeader, CINEMAX, EmptyState, Icon, ScreenShell } from "@/components/cinemax";
import { trpc } from "@/lib/trpc";

export default function ShortDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; title?: string; cover?: string }>();
  const subjectId = String(params.id ?? "");
  const info = trpc.shorts.info.useQuery({ subjectId }, { enabled: Boolean(subjectId), staleTime: 5 * 60 * 1000 });
  const episodes = trpc.shorts.episodes.useQuery({ subjectId }, { enabled: Boolean(subjectId), staleTime: 5 * 60 * 1000 });
  const list = episodes.data ?? [];
  const title = info.data?.title || String(params.title ?? "Short");
  const cover = info.data?.cover || String(params.cover ?? "");

  const play = (episode: (typeof list)[number]) => {
    if (episode.videoUrl) {
      router.push({ pathname: "/player", params: { url: episode.videoUrl, title: `${title} — Episode ${episode.number}` } });
    } else {
      router.push({ pathname: "/player", params: { subjectId: episode.subjectId, detailPath: "", title, season: String(episode.season), episode: String(episode.number) } });
    }
  };

  return (
    <ScreenShell>
      <AppHeader title="Short" showBack />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }}>
        {cover ? <Image source={{ uri: cover }} style={{ width: "100%", height: 300, backgroundColor: CINEMAX.surface }} /> : null}
        <View style={{ padding: 16 }}>
          <Text style={{ color: CINEMAX.white, fontSize: 24, fontWeight: "900" }}>{title}</Text>
          {info.data?.tags.length ? <Text style={{ color: CINEMAX.red, fontSize: 12, fontWeight: "800", marginTop: 6 }}>{info.data.tags.join(" · ")}</Text> : null}
          {info.data?.description ? <Text style={{ color: CINEMAX.muted, fontSize: 13, lineHeight: 20, marginTop: 10 }}>{info.data.description}</Text> : null}
          <Text style={{ color: CINEMAX.white, fontSize: 16, fontWeight: "900", marginTop: 20 }}>Episodes {list.length ? `· ${list.length}` : ""}</Text>
          {episodes.isLoading ? <ActivityIndicator color={CINEMAX.red} style={{ marginTop: 18 }} /> : null}
          {list.map((episode) => (
            <Pressable key={episode.id} onPress={() => play(episode)} style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 10, padding: 11, borderRadius: 15, backgroundColor: CINEMAX.surface }, pressed && { opacity: 0.72 }]}>
              {episode.cover ? <Image source={{ uri: episode.cover }} style={{ width: 52, height: 70, borderRadius: 10, backgroundColor: CINEMAX.surfaceRaised }} /> : <View style={{ width: 52, height: 70, borderRadius: 10, backgroundColor: CINEMAX.surfaceRaised, alignItems: "center", justifyContent: "center" }}><Icon name="play-arrow" size={22} color={CINEMAX.muted} /></View>}
              <View style={{ flex: 1 }}>
                <Text style={{ color: CINEMAX.red, fontSize: 10, fontWeight: "900" }}>EPISODE {episode.number}</Text>
                <Text style={{ color: CINEMAX.white, fontSize: 13, fontWeight: "800", marginTop: 3 }} numberOfLines={1}>{episode.title}</Text>
              </View>
              <Icon name="play-circle-filled" size={26} color={CINEMAX.red} />
            </Pressable>
          ))}
          {!episodes.isLoading && !list.length ? <EmptyState icon="smart-display" title="No episodes available" detail="This short has no playable episodes listed right now." /> : null}
        </View>
      </ScrollView>
    </ScreenShell>
  );
}
