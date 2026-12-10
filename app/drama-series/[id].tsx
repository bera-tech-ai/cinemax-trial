import { Image as ExpoImage } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Share, View } from "react-native";
import { ScaledText as Text } from "@/components/scaled-text";

import { AppHeader, CINEMAX, Icon, PosterRail, ScreenShell, SectionHeader } from "@/components/cinemax";
import { useQuery } from "@tanstack/react-query";

import { dramaShareUrl, extractDramaCatalogue, mergeDramaCatalogues, type DramaSeries } from "@/lib/drama-queue";
import { listSavedDramaSeries, toggleSavedDramaSeries } from "@/lib/drama-store";
import { titleToPoster } from "@/lib/moviebox";
import { useMovieHome } from "@/lib/moviebox-client";
import { fetchDramaDetail, loadCachedPhoneCatalogue } from "@/lib/shorts-direct";

export default function DramaSeriesScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; season?: string; episode?: string; title?: string; cover?: string; source?: string; episodesTotal?: string }>();
  const seriesId = String(params.id ?? "");
  const currentSeason = Number(params.season ?? 1) || 1;
  const currentEpisode = Number(params.episode ?? 1) || 1;
  const homeQuery = useMovieHome({ staleTime: 5 * 60 * 1000 });
  const [cachedCatalogue, setCachedCatalogue] = useState<DramaSeries[]>([]);
  useEffect(() => { void loadCachedPhoneCatalogue().then(setCachedCatalogue).catch(() => undefined); }, []);
  // Phone-discovered series resolve phone-direct (get-info/mini-list) with
  // the existing Cinemax detail path as fallback; server-row series keep
  // the proven path. See lib/shorts-direct fetchDramaDetail.
  const seriesHint: DramaSeries = {
    id: seriesId,
    title: String(params.title ?? ""),
    cover: String(params.cover ?? ""),
    backdrop: "",
    year: "",
    rating: "",
    description: "",
    genre: "Short Drama",
    isSeries: true,
    hasResource: true,
    episodesTotal: Number(params.episodesTotal ?? 0) || undefined,
    source: params.source === "server" ? "server" : params.source === "cache" ? "cache" : "phone",
  };
  const detailQuery = useQuery({
    queryKey: ["cinemax", "drama-detail", seriesId, seriesHint.source],
    queryFn: () => fetchDramaDetail(seriesHint),
    enabled: Boolean(seriesId),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
  const detail = detailQuery.data;
  const [seasonChoice, setSeasonChoice] = useState<{ seriesId: string; season: number } | null>(null);
  const season = seasonChoice?.seriesId === seriesId ? seasonChoice.season : currentSeason;
  const [saved, setSaved] = useState(false);

  useEffect(() => { void listSavedDramaSeries().then((ids) => setSaved(ids.includes(seriesId))).catch(() => undefined); }, [seriesId]);

  const seasons = useMemo(() => [...(detail?.seasons ?? [])].sort((a, b) => a.season - b.season), [detail?.seasons]);
  const activeSeason = seasons.find((item) => item.season === season) ?? seasons[0];
  const totalEpisodes = seasons.reduce((sum, item) => sum + item.maxEpisode, 0);
  const moreDramas = mergeDramaCatalogues(extractDramaCatalogue(homeQuery.data), cachedCatalogue).filter((item) => item.id !== seriesId);

  const watch = (episode: number, watchSeason = activeSeason?.season ?? 1) => {
    router.replace({ pathname: "/(tabs)/drama", params: { seriesId, season: String(watchSeason), episode: String(episode), nonce: String(Date.now()) } });
  };

  const share = async () => {
    if (!detail) return;
    const url = dramaShareUrl(seriesId, currentEpisode, currentSeason);
    try {
      await Share.share({ title: `${detail.title} · Ep ${currentEpisode}`, message: `${detail.title} · Ep ${currentEpisode} — watch free on Cinemax\n${url}`, url });
    } catch { /* dismissed */ }
  };

  return (
    <ScreenShell>
      <AppHeader title="Short Drama" showBack />
      {detailQuery.isLoading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><ActivityIndicator color={CINEMAX.red} size="large" /></View>
      ) : detailQuery.isError || !detail ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 32 }}>
          <Text style={{ color: CINEMAX.white, fontSize: 19, fontWeight: "900", textAlign: "center" }}>This drama could not be loaded.</Text>
          <Text style={{ color: CINEMAX.muted, fontSize: 13, lineHeight: 19, marginTop: 8, textAlign: "center" }}>Its episodes are not available right now. Other dramas in the feed are unaffected.</Text>
          <Pressable onPress={() => void detailQuery.refetch()} style={{ marginTop: 16, paddingHorizontal: 22, paddingVertical: 12, borderRadius: 24, backgroundColor: "#FFFFFF" }}>
            <Text style={{ color: "#FFFFFF", fontWeight: "900" }}>Try again</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 34 }}>
          <View style={{ height: 430, backgroundColor: CINEMAX.surface }}>
            <ExpoImage source={{ uri: detail.cover || detail.backdrop || seriesHint.cover }} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} contentFit="cover" cachePolicy="memory-disk" />
            <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: 18, backgroundColor: "rgba(5,5,5,0.72)" }}>
              <Text style={{ color: "#FFFFFF", fontSize: 29, fontWeight: "900" }}>{detail.title}</Text>
              <Text style={{ color: "#E8E8E8", fontSize: 13, marginTop: 7 }}>
                {[detail.genre || "Short Drama", totalEpisodes ? `${totalEpisodes} episodes` : "", detail.rating ? `★ ${detail.rating}` : "", detail.year].filter(Boolean).join(" · ")}
              </Text>
              <View style={{ flexDirection: "row", gap: 10, marginTop: 16 }}>
                <Pressable onPress={() => watch(currentEpisode, currentSeason)} style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, paddingVertical: 13, borderRadius: 24, backgroundColor: "#FFFFFF" }}>
                  <Icon name="play-arrow" size={21} color="#000000" />
                  <Text style={{ color: "#FFFFFF", fontWeight: "900" }}>Watch Ep {currentEpisode}</Text>
                </Pressable>
                <Pressable
                  onPress={() => void toggleSavedDramaSeries(seriesId).then((ids) => setSaved(ids.includes(seriesId))).catch(() => undefined)}
                  style={{ width: 50, borderRadius: 24, backgroundColor: CINEMAX.surfaceRaised, alignItems: "center", justifyContent: "center" }}
                  accessibilityLabel={saved ? "Remove from Following" : "Save to Following"}
                >
                  <Icon name={saved ? "bookmark" : "bookmark-border"} size={22} color={saved ? CINEMAX.red : "#FFFFFF"} />
                </Pressable>
                <Pressable onPress={() => void share()} style={{ width: 50, borderRadius: 24, backgroundColor: CINEMAX.surfaceRaised, alignItems: "center", justifyContent: "center" }} accessibilityLabel="Share drama">
                  <Icon name="share" size={21} color="#FFFFFF" />
                </Pressable>
              </View>
            </View>
          </View>

          <View style={{ paddingHorizontal: 18, paddingTop: 18 }}>
            {detail.description ? <Text style={{ color: CINEMAX.white, fontSize: 14, lineHeight: 21 }}>{detail.description}</Text> : null}
            <Text style={{ color: CINEMAX.white, fontSize: 19, fontWeight: "900", marginTop: detail.description ? 24 : 4 }}>Episodes</Text>
            {seasons.length > 1 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginTop: 12 }}>
                {seasons.map((item) => (
                  <Pressable key={item.season} onPress={() => setSeasonChoice({ seriesId, season: item.season })} style={{ paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999, backgroundColor: activeSeason?.season === item.season ? "#FFFFFF" : CINEMAX.surface }}>
                    <Text style={{ color: activeSeason?.season === item.season ? "#000000" : "#FFFFFF", fontSize: 12, fontWeight: "800" }}>Season {item.season}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 14 }}>
              {Array.from({ length: activeSeason?.maxEpisode ?? 0 }, (_, index) => index + 1).map((episode) => {
                const current = activeSeason?.season === currentSeason && episode === currentEpisode;
                return (
                  <Pressable
                    key={episode}
                    onPress={() => watch(episode)}
                    style={{ width: "17.5%", aspectRatio: 1, borderRadius: 14, backgroundColor: current ? "#FFFFFF" : CINEMAX.surfaceRaised, borderWidth: 1, borderColor: current ? "#FFFFFF" : CINEMAX.border, alignItems: "center", justifyContent: "center" }}
                  >
                    <Text style={{ color: current ? "#000000" : "#FFFFFF", fontSize: 16, fontWeight: "800" }}>{episode}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {moreDramas.length ? (
            <View style={{ marginTop: 10 }}>
              <SectionHeader title="More Short Dramas" action="" />
              <PosterRail
                items={moreDramas.map(titleToPoster)}
                onPress={(item) => {
                  if (!item.id) return;
                  const target = moreDramas.find((drama) => drama.id === item.id);
                  router.push({ pathname: "/drama-series/[id]", params: {
                    id: item.id, season: "1", episode: "1",
                    title: target?.title ?? "", cover: target?.cover ?? "", source: target?.source ?? "",
                    episodesTotal: target?.episodesTotal ? String(target.episodesTotal) : "",
                  } });
                }}
              />
            </View>
          ) : null}
        </ScrollView>
      )}
    </ScreenShell>
  );
}
