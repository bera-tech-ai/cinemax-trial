import { Href, useRouter } from "expo-router";
import { ScrollView, Text, View } from "react-native";

import { AppHeader, CINEMAX, ListRow, ScreenShell, SectionHeader } from "@/components/cinemax";

export default function LibraryScreen() {
  const router = useRouter();
  return (
    <ScreenShell>
      <AppHeader title="My Library" action="more-vert" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }}>
        <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10 }}>
          <Text style={{ color: CINEMAX.white, fontSize: 27, fontWeight: "900" }}>Your watch space.</Text>
          <Text style={{ color: CINEMAX.muted, fontSize: 13, marginTop: 6 }}>Everything you want to watch, in one place.</Text>
        </View>
        <SectionHeader title="Saved for later" action="" />
        <ListRow title="My List" subtitle="Your saved movies and series" icon="format-list-bulleted" onPress={() => router.push("/movies" as Href)} />
        <ListRow title="Favorites" subtitle="Your favorite content" icon="favorite" onPress={() => router.push("/movies" as Href)} />
        <ListRow title="Downloads" subtitle="Offline content" icon="download" onPress={() => router.push("/downloads" as Href)} />
        <ListRow title="Watch History" subtitle="Recently watched" icon="history" onPress={() => router.push("/movies" as Href)} />
        <SectionHeader title="Your extras" action="" />
        <ListRow title="Saved Novels" subtitle="Your reading list" icon="auto-stories" onPress={() => router.push("/novels" as Href)} />
        <ListRow title="Music Library" subtitle="Your saved tracks" icon="library-music" onPress={() => router.push("/music" as Href)} />
      </ScrollView>
    </ScreenShell>
  );
}
