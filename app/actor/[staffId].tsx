import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from "react-native";

import { AppHeader, CINEMAX, Icon, PosterCard, ScreenShell, SectionHeader } from "@/components/cinemax";
import { useActorPage } from "@/lib/moviebox-client";
import type { MovieTitle } from "@shared/moviebox";

const PER_PAGE = 30;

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
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }}>
        <View style={{ alignItems: "center", paddingHorizontal: 20, marginTop: 14 }}>
          {(profile?.avatar || params.avatar) ? (
            <Image source={{ uri: profile?.avatar || String(params.avatar) }} style={{ width: 118, height: 118, borderRadius: 59, backgroundColor: CINEMAX.surfaceRaised, borderWidth: 2, borderColor: CINEMAX.red }} />
          ) : (
            <View style={{ width: 118, height: 118, borderRadius: 59, backgroundColor: CINEMAX.surfaceRaised, alignItems: "center", justifyContent: "center" }}><Icon name="person" size={52} color={CINEMAX.muted} /></View>
          )}
          <Text style={{ color: CINEMAX.white, fontSize: 24, fontWeight: "900", textAlign: "center", marginTop: 14 }}>{profile?.name || String(params.name ?? "")}</Text>
          {profile?.types.length ? <Text style={{ color: CINEMAX.red, fontSize: 12, fontWeight: "800", marginTop: 5 }}>{profile.types.join(" · ")}</Text> : null}
          {profile?.birthDate ? <Text style={{ color: CINEMAX.muted, fontSize: 12, marginTop: 5 }}>Born {profile.birthDate}</Text> : null}
          {profile?.description ? <Text style={{ color: CINEMAX.muted, fontSize: 13, lineHeight: 20, textAlign: "center", marginTop: 12 }}>{profile.description}</Text> : null}
          {query.isLoading && page === 1 ? <ActivityIndicator color={CINEMAX.red} style={{ marginTop: 18 }} /> : null}
          {query.isError && page === 1 ? <Text style={{ color: "#FFB8BA", marginTop: 16, textAlign: "center" }}>This actor page could not be loaded right now.</Text> : null}
        </View>

        {titles.length ? (
          <>
            <SectionHeader title="Filmography" action={data?.titlesTotal ? `${data.titlesTotal} titles` : `${titles.length} titles`} />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, paddingHorizontal: 16 }}>
              {titles.map((title) => (
                <PosterCard key={title.id} title={title.title} meta={[title.year, title.rating ? `★ ${title.rating}` : ""].filter(Boolean).join(" · ")} image={title.cover} width={108} onPress={() => openTitle(title.id)} />
              ))}
            </View>
            {data?.hasMoreTitles ? (
              <Pressable disabled={query.isFetching} onPress={() => setPage((current) => current + 1)} style={{ marginHorizontal: 16, marginTop: 18, paddingVertical: 13, borderRadius: 20, alignItems: "center", backgroundColor: CINEMAX.surfaceRaised }}>
                <Text style={{ color: CINEMAX.white, fontWeight: "900" }}>{query.isFetching ? "Loading…" : "Load more titles"}</Text>
              </Pressable>
            ) : null}
          </>
        ) : null}

        {data?.related.length ? (
          <>
            <SectionHeader title="Related actors" action="" />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingHorizontal: 16 }}>
              {data.related.map((person) => (
                <Pressable key={person.staffId} onPress={() => router.push({ pathname: "/actor/[staffId]", params: { staffId: person.staffId, name: person.name, detailPath: person.detailPath, avatar: person.avatar } })} style={({ pressed }) => [{ width: 76, alignItems: "center" }, pressed && { opacity: 0.72 }]}>
                  {person.avatar ? <Image source={{ uri: person.avatar }} style={{ width: 62, height: 62, borderRadius: 31, backgroundColor: CINEMAX.surfaceRaised }} /> : <View style={{ width: 62, height: 62, borderRadius: 31, backgroundColor: CINEMAX.surfaceRaised, alignItems: "center", justifyContent: "center" }}><Icon name="person" size={26} color={CINEMAX.muted} /></View>}
                  <Text style={{ color: CINEMAX.white, fontSize: 11, fontWeight: "800", textAlign: "center", marginTop: 7 }} numberOfLines={2}>{person.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </>
        ) : null}
      </ScrollView>
    </ScreenShell>
  );
}
