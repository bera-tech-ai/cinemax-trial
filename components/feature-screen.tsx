import { Href, useRouter } from "expo-router";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";

import { AppHeader, Chip, CINEMAX, EmptyState, Hero, PosterRail, ScreenShell, SectionHeader, posterImages } from "@/components/cinemax";
import { titleToHero, titleToPoster } from "@/lib/moviebox";
import { trpc } from "@/lib/trpc";

export function FeatureScreen({ title, subtitle, route = "/movies", showHero = true }: { title: string; subtitle: string; route?: Href; showHero?: boolean }) {
  const router = useRouter();
  const query = trpc.moviebox.trending.useQuery({ page: 1, perPage: 30 }, { staleTime: 5 * 60 * 1000 });
  const openTitle = (item: { id?: string }) => item.id && router.push({ pathname: "/movie/[id]", params: { id: item.id } });
  const items = query.data?.map(titleToPoster) ?? [];
  const hero = query.data?.[0] ? titleToHero(query.data[0]) : null;
  return (
    <ScreenShell>
      <AppHeader title={title} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }}>
        <Text style={{ color: CINEMAX.white, fontSize: 27, fontWeight: "900", paddingHorizontal: 16, paddingTop: 12 }}>{title}</Text>
        <Text style={{ color: CINEMAX.muted, fontSize: 13, lineHeight: 19, paddingHorizontal: 16, marginTop: 6 }}>{subtitle}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingTop: 18 }}>
          <Chip label="Popular" active /><Chip label="Trending" /><Chip label="Top rated" /><Chip label="Latest" />
        </ScrollView>
        {showHero ? <View style={{ marginTop: 20 }}><Hero title={hero?.title || "Featured tonight"} subtitle={hero?.subtitle || "Live from MovieBox"} image={hero?.image || posterImages[4]} onPress={() => query.data?.[0] && openTitle({ id: query.data[0].id })} /></View> : null}
        {query.isLoading ? <View style={{ paddingTop: 24 }}><ActivityIndicator color={CINEMAX.red} /></View> : null}
        {query.isError ? <View style={{ margin: 16, padding: 14, borderRadius: 16, backgroundColor: "#2A0A0C" }}><Text style={{ color: CINEMAX.white, fontWeight: "800" }}>The live catalog could not be loaded.</Text><Text style={{ color: "#FFB8BA", fontSize: 12, marginTop: 5 }}>Try again in a moment.</Text></View> : null}
        {items.length ? <><SectionHeader title="Popular right now" action="See all" /><PosterRail items={items} onPress={openTitle} /><SectionHeader title="More to explore" action="See all" /><PosterRail items={items.slice().reverse()} onPress={openTitle} /></> : null}
        {!query.isLoading && !items.length && !query.isError ? <EmptyState title="No titles returned" detail="The provider did not return any titles for this section." /> : null}
        <View style={{ paddingHorizontal: 16, paddingTop: 18 }}><Chip label="Open provider route" onPress={() => router.push(route)} /></View>
      </ScrollView>
    </ScreenShell>
  );
}
