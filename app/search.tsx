import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";

import { AppHeader, CINEMAX, EmptyState, PosterRail, ScreenShell } from "@/components/cinemax";
import { titleToPoster } from "@/lib/moviebox";
import { trpc } from "@/lib/trpc";

export default function SearchScreen() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const result = trpc.moviebox.search.useQuery({ keyword: query.trim(), page: 1, perPage: 30 }, { enabled: query.trim().length >= 2, staleTime: 60_000 });
  const items = result.data?.map(titleToPoster) ?? [];
  return <ScreenShell><AppHeader title="Search" showBack action="search" /><ScrollView contentContainerStyle={{ paddingBottom: 30 }} keyboardShouldPersistTaps="handled"><View style={{ margin: 16, paddingHorizontal: 16, backgroundColor: CINEMAX.surfaceRaised, borderRadius: 18, flexDirection: "row", alignItems: "center" }}><TextInput value={query} onChangeText={setQuery} autoFocus placeholder="Search movies and series" placeholderTextColor={CINEMAX.muted} style={{ flex: 1, color: CINEMAX.white, paddingVertical: 15, fontSize: 14 }} /><Text style={{ color: CINEMAX.muted, fontSize: 12 }}>{query.length >= 2 ? "Live" : ""}</Text></View>{result.isLoading ? <ActivityIndicator color={CINEMAX.red} style={{ marginTop: 20 }} /> : null}{result.isError ? <Text style={{ color: "#FFB8BA", textAlign: "center", margin: 18 }}>Search is temporarily unavailable.</Text> : null}{items.length ? <PosterRail items={items} onPress={(item) => item.id && router.push({ pathname: "/movie/[id]", params: { id: item.id } })} /> : query.trim().length >= 2 && !result.isLoading && !result.isError ? <EmptyState icon="search" title="No results" detail="Try a different title or keyword." /> : <EmptyState icon="search" title="Start exploring" detail="Search the same MovieBox catalog used by Movie Room." />}<Pressable onPress={() => router.push("/movies")} style={{ alignSelf: "center", marginTop: 20 }}><Text style={{ color: CINEMAX.red, fontWeight: "800" }}>Browse trending titles</Text></Pressable></ScrollView></ScreenShell>;
}
