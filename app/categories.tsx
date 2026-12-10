import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { ScaledText as Text } from "@/components/scaled-text";

import { AppHeader, CINEMAX, EmptyState, ErrorState, PosterCard, ScreenShell, SkeletonRows } from "@/components/cinemax";
import type { MovieTitle } from "@shared/moviebox";
import { trpc } from "@/lib/trpc";

const PER_PAGE = 12;

export default function CategoriesScreen() {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<MovieTitle[]>([]);
  const filters = trpc.shorts.categoryFilters.useQuery({ tabId: 0 }, { staleTime: 10 * 60 * 1000 });
  const list = trpc.shorts.categoryList.useQuery({ tabId: 0, page, perPage: PER_PAGE }, { staleTime: 5 * 60 * 1000 });

  useEffect(() => {
    if (!list.data) return;
    setItems((current) => {
      const seen = new Set(current.map((title) => title.id));
      return [...current, ...list.data.items.filter((title) => !seen.has(title.id))];
    });
  }, [list.data]);

  return (
    <ScreenShell>
      <AppHeader title="Categories" showBack />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }}>
        <Text style={{ color: CINEMAX.white, fontSize: 24, fontWeight: "900", paddingHorizontal: 16, marginTop: 10 }}>Browse the catalog</Text>
        {(filters.data?.items.length ?? 0) > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingTop: 14 }}>
            {filters.data?.items.map((item) => (
              <View key={`${item.id}-${item.name}`} style={{ paddingHorizontal: 13, paddingVertical: 9, borderRadius: 16, backgroundColor: CINEMAX.surface }}>
                <Text style={{ color: CINEMAX.white, fontSize: 12, fontWeight: "800" }}>{item.name}</Text>
              </View>
            ))}
          </ScrollView>
        ) : null}
        {list.isLoading && page === 1 ? <SkeletonRows count={3} /> : null}
        {list.isError && page === 1 ? <ErrorState title="Categories unavailable" detail="Check your connection and try again." onRetry={() => void list.refetch()} /> : null}
        {items.length ? (
          <>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, paddingHorizontal: 16, marginTop: 18 }}>
              {items.map((title) => (
                <PosterCard key={title.id} title={title.title} meta={[title.year, title.rating ? `★ ${title.rating}` : ""].filter(Boolean).join(" · ")} image={title.cover} width={108} onPress={() => router.push({ pathname: "/movie/[id]", params: { id: title.id } })} />
              ))}
            </View>
            {list.data?.hasMore ? (
              <Pressable disabled={list.isFetching} onPress={() => setPage((current) => current + 1)} style={{ marginHorizontal: 16, marginTop: 18, paddingVertical: 13, borderRadius: 20, alignItems: "center", backgroundColor: CINEMAX.surfaceRaised }}>
                <Text style={{ color: CINEMAX.white, fontWeight: "900" }}>{list.isFetching ? "Loading…" : "Load more"}</Text>
              </Pressable>
            ) : null}
          </>
        ) : null}
        {!list.isLoading && !list.isError && !items.length ? (
          <View style={{ marginTop: 10 }}>
            <EmptyState icon="grid-view" title="Categories are not available right now" detail="The category provider does not serve this region yet. Search and the home rails still cover the full catalog." />
          </View>
        ) : null}
      </ScrollView>
    </ScreenShell>
  );
}
