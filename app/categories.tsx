import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { ScaledText as Text } from "@/components/scaled-text";

import { AppHeader, CINEMAX, EmptyState, ErrorState, PosterGrid, ScreenShell, SectionHeader, SkeletonGrid } from "@/components/cinemax";
import type { MovieTitle } from "@shared/moviebox";
import { titleToPoster } from "@/lib/moviebox";
import { trpc } from "@/lib/trpc";

const PER_PAGE = 30;

/**
 * Shorts categories catalog. Was a fixed 108dp wrap grid that left uneven
 * gaps on wider phones; now the shared vertical 3-column PosterGrid with
 * skeleton grid while loading and server paging via "Load more".
 * The filter chips stay horizontal — they are navigation, not the catalog.
 */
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
      <PosterGrid
        items={items.map(titleToPoster)}
        onPress={(item) => item.id && router.push({ pathname: "/movie/[id]", params: { id: item.id } })}
        hasMore={Boolean(list.data?.hasMore)}
        loadingMore={list.isFetching && page > 1}
        onLoadMore={() => setPage((current) => current + 1)}
        endLabel={items.length ? `Showing all ${items.length} titles` : undefined}
        ListHeaderComponent={
          <View style={{ marginHorizontal: -16 }}>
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
            <SectionHeader title="All categories" action={items.length ? `${items.length} titles` : ""} />
          </View>
        }
        ListEmptyComponent={
          list.isLoading && page === 1 ? <SkeletonGrid count={9} /> :
          list.isError && page === 1 ? <ErrorState title="Categories unavailable" detail="Check your connection and try again." onRetry={() => void list.refetch()} /> :
          <EmptyState icon="grid-view" title="Categories are not available right now" detail="The category provider does not serve this region yet. Search and the home rails still cover the full catalog." />
        }
      />
    </ScreenShell>
  );
}
