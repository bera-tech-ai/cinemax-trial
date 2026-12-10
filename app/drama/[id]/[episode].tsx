import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
import { ScaledText as Text } from "@/components/scaled-text";

import { CINEMAX } from "@/components/cinemax";

/** cinemax://drama/<seriesId>/<episode> — lands in the Drama feed at that episode. */
export default function DramaDeepLinkScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; episode?: string; season?: string }>();
  useEffect(() => {
    router.replace({
      pathname: "/(tabs)/drama",
      params: {
        seriesId: String(params.id ?? ""),
        episode: String(params.episode ?? "1"),
        season: String(params.season ?? "1"),
        nonce: String(Date.now()),
      },
    });
  }, [params.id, params.episode, params.season, router]);
  return (
    <View style={{ flex: 1, backgroundColor: CINEMAX.bg, alignItems: "center", justifyContent: "center", gap: 14 }}>
      <ActivityIndicator color={CINEMAX.red} size="large" />
      <Text style={{ color: CINEMAX.white, fontWeight: "900" }}>Opening drama…</Text>
    </View>
  );
}
