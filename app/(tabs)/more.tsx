import { Href, useRouter } from "expo-router";
import { ScrollView, Text, View } from "react-native";

import { AppHeader, CINEMAX, ListRow, ScreenShell } from "@/components/cinemax";

export default function MoreScreen() {
  const router = useRouter();
  return (
    <ScreenShell>
      <AppHeader title="More" action="settings" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }}>
        <View style={{ margin: 16, padding: 18, borderRadius: 22, backgroundColor: CINEMAX.surface, flexDirection: "row", alignItems: "center", gap: 14 }}>
          <View style={{ width: 58, height: 58, borderRadius: 18, backgroundColor: CINEMAX.red, alignItems: "center", justifyContent: "center" }}><Text style={{ color: CINEMAX.onAccent, fontSize: 23, fontWeight: "900" }}>C</Text></View>
          <View><Text style={{ color: CINEMAX.white, fontSize: 18, fontWeight: "900" }}>CINEMAX</Text><Text style={{ color: CINEMAX.muted, fontSize: 12, marginTop: 3 }}>Watch · Read · Listen</Text></View>
        </View>
        <Text style={{ color: CINEMAX.muted, fontSize: 11, fontWeight: "800", letterSpacing: 1.2, marginHorizontal: 16, marginBottom: 10 }}>APP</Text>
        <ListRow title="Settings" subtitle="Customize your app" icon="settings" onPress={() => router.push("/settings" as Href)} />
        <ListRow title="Appearance Mode" subtitle="Dark theme" icon="dark-mode" onPress={() => router.push("/appearance" as Href)} />
        <ListRow title="Notifications" subtitle="Releases and alerts" icon="notifications" onPress={() => router.push("/notifications" as Href)} />
        <ListRow title="App Update" subtitle="Check for the latest version" icon="system-update" onPress={() => router.push("/app-update" as Href)} />
        <Text style={{ color: CINEMAX.muted, fontSize: 11, fontWeight: "800", letterSpacing: 1.2, marginHorizontal: 16, marginTop: 18, marginBottom: 10 }}>DISCOVER</Text>
        <ListRow title="News" subtitle="Latest stories and updates" icon="public" onPress={() => router.push("/news" as Href)} />
        <ListRow title="Novels" subtitle="Read your favorite novels" icon="auto-stories" onPress={() => router.push("/novels" as Href)} />
        <ListRow title="Football & Sports" subtitle="Live matches and leagues" icon="sports-soccer" onPress={() => router.push("/sports" as Href)} />
        <Text style={{ color: CINEMAX.muted, fontSize: 11, fontWeight: "800", letterSpacing: 1.2, marginHorizontal: 16, marginTop: 18, marginBottom: 10 }}>TEST</Text>
        <ListRow title="Shorts probe (test)" subtitle="Check phone-direct drama catalogue" icon="smart-display" onPress={() => router.push("/shorts-probe" as Href)} />
      </ScrollView>
    </ScreenShell>
  );
}
