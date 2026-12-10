import { Href, useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, Pressable, ScrollView, View } from "react-native";
import { ScaledText as Text } from "@/components/scaled-text";
import { AppHeader, CINEMAX, Icon, ListRow, PosterRail, ProfileAvatar, ScreenShell, SectionHeader } from "@/components/cinemax";
import { artworkChain } from "@/lib/artwork";
import { clearHistory, listFavorites, listHistory, type HistoryItem, type SavedTitle } from "@/lib/library";
import { getActiveProfile, type Profile } from "@/lib/profiles";

export default function MoreScreen() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [favorites, setFavorites] = useState<SavedTitle[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);

  useFocusEffect(useCallback(() => {
    let active = true;
    void Promise.all([getActiveProfile(), listFavorites(), listHistory()]).then(([p, favs, hist]) => {
      if (!active) return;
      setProfile(p); setFavorites(favs); setHistory(hist.slice(0, 20));
    }).catch(() => undefined);
    return () => { active = false; };
  }, []));

  const openTitle = (id?: string) => id && router.push({ pathname: "/movie/[id]", params: { id } });
  return (
    <ScreenShell>
      <AppHeader title="Profile" action="settings" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 34 }}>
        <Pressable onPress={() => router.push("/profiles" as Href)} style={({ pressed }) => [{ margin: 16, padding: 18, borderRadius: 16, backgroundColor: CINEMAX.surface, flexDirection: "row", alignItems: "center", gap: 14 }, pressed && { opacity: 0.75 }]}>
          {profile ? <ProfileAvatar profile={profile} size={58} /> : <View style={{ width: 58, height: 58, borderRadius: 18, backgroundColor: CINEMAX.surfaceRaised }} />}
          <View style={{ flex: 1 }}>
            <Text style={{ color: CINEMAX.white, fontSize: 19, fontWeight: "900" }}>{profile?.name ?? "Guest"}</Text>
            <Text style={{ color: CINEMAX.muted, fontSize: 12, marginTop: 3 }}>{profile?.kids ? "Kids profile · family-safe rows" : "Tap to switch profile · no account needed"}</Text>
          </View>
          <Icon name="swap-horiz" size={24} color={CINEMAX.muted} />
        </Pressable>

        {favorites.length ? (
          <View>
            <SectionHeader title="My List" action="" />
            <PosterRail items={favorites.map((item) => { const [image = "", fallbackImage] = artworkChain(480, item.cover, item.backdrop); return { id: item.id, title: item.title, meta: item.year, image, fallbackImage }; })} onPress={(item) => openTitle(item.id)} />
          </View>
        ) : null}

        {history.length ? (
          <View>
            <SectionHeader title="Watch history" action="Clear" onPress={() => Alert.alert("Clear history?", "History for this profile will be removed.", [
              { text: "Cancel", style: "cancel" },
              { text: "Clear", style: "destructive", onPress: () => void clearHistory().then(() => setHistory([])) },
            ])} />
            {history.slice(0, 8).map((item) => (
              <Pressable key={`${item.id}|${item.season}|${item.episode}`} onPress={() => openTitle(item.id)} style={({ pressed }) => [{ marginHorizontal: 16, marginBottom: 8, padding: 13, borderRadius: 15, backgroundColor: CINEMAX.surface, flexDirection: "row", alignItems: "center", gap: 12 }, pressed && { opacity: 0.75 }]}>
                <Icon name="play-circle-outline" size={24} color={CINEMAX.muted} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: CINEMAX.white, fontSize: 14, fontWeight: "800" }} numberOfLines={1}>{item.title}</Text>
                  <Text style={{ color: CINEMAX.muted, fontSize: 11, marginTop: 2 }}>{item.season > 0 ? `S${item.season}:E${item.episode} · ` : ""}{item.percent}% watched</Text>
                </View>
              </Pressable>
            ))}
          </View>
        ) : null}

        <Text style={{ color: CINEMAX.muted, fontSize: 11, fontWeight: "800", letterSpacing: 1.2, marginHorizontal: 16, marginTop: 20, marginBottom: 10 }}>APP</Text>
        <ListRow title="Settings" subtitle="Playback, downloads, notifications, data" icon="settings" onPress={() => router.push("/settings" as Href)} />
        <ListRow title="Downloads" subtitle="Offline movies and episodes" icon="download" onPress={() => router.push("/downloads" as Href)} />
        <ListRow title="App Update" subtitle="Check for the latest version" icon="system-update" onPress={() => router.push("/app-update" as Href)} />
        <Text style={{ color: CINEMAX.muted, fontSize: 11, fontWeight: "800", letterSpacing: 1.2, marginHorizontal: 16, marginTop: 18, marginBottom: 10 }}>DISCOVER</Text>
        <ListRow title="News" subtitle="Latest stories and updates" icon="public" onPress={() => router.push("/news" as Href)} />
        <ListRow title="Novels" subtitle="Read your favorite novels" icon="auto-stories" onPress={() => router.push("/novels" as Href)} />
        <ListRow title="Football & Sports" subtitle="Live matches and leagues" icon="sports-soccer" onPress={() => router.push("/sports" as Href)} />
      </ScrollView>
    </ScreenShell>
  );
}
