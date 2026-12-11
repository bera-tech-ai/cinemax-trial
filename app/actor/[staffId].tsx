import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Image, Pressable, ScrollView, View } from "react-native";
import { ScaledText as Text } from "@/components/scaled-text";

import { AppHeader, CINEMAX, Icon, PosterGrid, ScreenShell, SectionHeader, SkeletonGrid, ErrorState, EmptyState } from "@/components/cinemax";
import { useActorPage } from "@/lib/moviebox-client";
import { titleToPoster } from "@/lib/moviebox";
import type { MovieTitle } from "@shared/moviebox";

const PER_PAGE = 30;

/**
 * Actor filmography. Was a fixed 108dp wrap grid; now the shared vertical
 * 3-column PosterGrid with skeleton grid while loading and "Load more"
 * paging. The related-actors strip stays a horizontal rail — it is a
 * preview of people, not the filmography catalog.
 */
export default function ActorScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ staffId?: string; name?: string; detailPath?: string; avatar?: string }>();
  const staffId = String(params.staffId ?? "");
  const [page, setPage] = useState(1);
  const [titles, setTitles] = useState<MovieTitle[]>([]);
  const query = useActorPage(
    { staffId, name: String(params.name ?? ""), page, perPage: PER_PAGE, detailPath: String(params.detailPath ?? ""), avatar: String(params.avatar ?? "") },
    { enabled: Boolean(staffId), staleTime: 5 * 60 * 1000 },
  );
  const data = query.data;

  useEffect(() => { setPage(1); setTitles([]); }, [staffId]);
  useEffect(() => {
    if (!data) return;
    setTitles((current) => {
      const seen = new Set(current.map((title) => title.id));
      return [...current, ...data.titles.filter((title) => !seen.has(title.id))];
    });
  }, [data]);

  const profile = data?.profile;
  const openTitle = (id?: string) => { if (id) router.push({ pathname: "/movie/[id]", params: { id } }); };

  return (
    <ScreenShell>
      <AppHeader title={profile?.name || String(params.name ?? "Actor")} showBack />
      <PosterGrid
        items={titles.map(titleToPoster)}
        onPress={(item) => openTitle(item.id)}
        hasMore={Boolean(data?.hasMoreTitles)}
        loadingMore={query.isFetching && page > 1}
        onLoadMore={() => setPage((current) => current + 1)}
        endLabel={titles.length ? `Showing all ${titles.length} titles` : undefined}
        ListHeaderComponent={
          <View style={{ marginHorizontal: -16, alignItems: "center", paddingHorizontal: 20, marginTop: 14 }}>
            {(profile?.avatar || params.avatar) ? (
              <Image source={{ uri: profile?.avatar || String(params.avatar) }} style={{ width: 118, height: 118, borderRadius: 59, backgroundColor: CINEMAX.surfaceRaised, borderWidth: 2, borderColor: CINEMAX.border }} />
            ) : (
              <View style={{ width: 118, height: 118, borderRadius: 59, backgroundColor: CINEMAX.surfaceRaised, alignItems: "center", justifyContent: "center" }}><Icon name="person" size={52} color={CINEMAX.muted} /></View>
            )}
            <Text style={{ color: CINEMAX.white, fontSize: 24, fontWeight: "900", textAlign: "center", marginTop: 14 }}>{profile?.name || String(params.name ?? "")}</Text>
            {profile?.types.length ? <Text style={{ color: CINEMAX.muted, fontSize: 12, fontWeight: "700", marginTop: 5 }}>{profile.types.join(" · ")}</Text> : null}
            {profile?.birthDate ? <Text style={{ color: CINEMAX.muted, fontSize: 12, marginTop: 5 }}>Born {profile.birthDate}</Text> : null}
            {profile?.description ? <Text style={{ color: CINEMAX.muted, fontSize: 13, lineHeight: 20, textAlign: "center", marginTop: 12 }}>{profile.description}</Text> : null}
            <View style={{ alignSelf: "stretch" }}>
              <SectionHeader title="Filmography" action={data?.titlesTotal ? `${data.titlesTotal} titles` : titles.length ? `${titles.length} titles` : ""} />
            </View>
          </View>
        }
        ListEmptyComponent={
          query.isLoading && page === 1 ? <SkeletonGrid count={9} /> :
          query.isError && page === 1 ? <ErrorState title="Actor unavailable" detail="Check your connection and try again." onRetry={() => void query.refetch()} /> :
          <EmptyState icon="movie" title="No titles yet" detail="No filmography was returned for this person." />
        }
        ListFooterComponent={
          data?.related.length ? (
            <View style={{ marginHorizontal: -16 }}>
              <SectionHeader title="Related actors" action="" />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingHorizontal: 16 }}>
                {data.related.map((person) => (
                  <Pressable key={person.staffId} onPress={() => router.push({ pathname: "/actor/[staffId]", params: { staffId: person.staffId, name: person.name, detailPath: person.detailPath, avatar: person.avatar } })} style={({ pressed }) => [{ width: 76, alignItems: "center" }, pressed && { opacity: 0.72 }]}>
                    {person.avatar ? <Image source={{ uri: person.avatar }} style={{ width: 62, height: 62, borderRadius: 31, backgroundColor: CINEMAX.surfaceRaised }} /> : <View style={{ width: 62, height: 62, borderRadius: 31, backgroundColor: CINEMAX.surfaceRaised, alignItems: "center", justifyContent: "center" }}><Icon name="person" size={26} color={CINEMAX.muted} /></View>}
                    <Text style={{ color: CINEMAX.white, fontSize: 11, fontWeight: "800", textAlign: "center", marginTop: 7 }} numberOfLines={2}>{person.name}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          ) : null
        }
      />
    </ScreenShell>
  );
}
