import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { Tabs, useSegments } from "expo-router";
import { useEffect, useState } from "react";
import { Platform, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { HapticTab } from "@/components/haptic-tab";
import { CINEMAX } from "@/components/cinemax";
import { TabBarFestive } from "@/components/festive";
import { useFestive } from "@/lib/festive";
import { listDownloads } from "@/lib/downloads";
import { pendingQuickDownloadCount, subscribeQuickDownloadQueue } from "@/lib/quick-download";

const tabs = {
  index: { title: "Home", icon: "home" },
  drama: { title: "Drama", icon: "smart-display" },
  explore: { title: "Explore", icon: "explore" },
  live: { title: "Live", icon: "live-tv" },
  novels: { title: "Novels", icon: "auto-stories" },
  downloads: { title: "Downloads", icon: "download" },
  library: { title: "Library", icon: "video-library" },
  more: { title: "Profile", icon: "account-circle" },
} as const;

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const festive = useFestive();
  const segments = useSegments();
  const bottomPadding = Platform.OS === "web" ? 10 : Math.max(insets.bottom, 8);
  const tabBarHeight = 60 + bottomPadding;
  // Festive snow strip straddles the tab bar's top edge on browse tabs;
  // never over the full-screen Drama feed. Pure overlay: tab bar height
  // and taps are unchanged, and it renders nothing when the theme is off.
  const onDrama = segments.includes("drama" as never);
  // Downloads badge: visible count so users find offline content fast.
  const [downloadCount, setDownloadCount] = useState(0);
  useEffect(() => {
    let active = true;
    const refresh = () => { void Promise.all([listDownloads(), pendingQuickDownloadCount()]).then(([items, pending]) => { if (active) setDownloadCount(items.length + pending); }).catch(() => {}); };
    refresh();
    const unsubscribe = subscribeQuickDownloadQueue(refresh);
    const timer = setInterval(refresh, 5000);
    return () => { active = false; unsubscribe(); clearInterval(timer); };
  }, [segments]);
  return (
    <View style={{ flex: 1 }}>
      <Tabs
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarShowLabel: true,
          tabBarActiveTintColor: CINEMAX.white,
          tabBarInactiveTintColor: CINEMAX.muted,
          tabBarButton: HapticTab,
          tabBarLabelStyle: { fontSize: 9, fontWeight: "700", marginTop: 2 },
          tabBarStyle: {
            height: tabBarHeight,
            paddingTop: 7,
            paddingBottom: bottomPadding,
            backgroundColor: "#0D0D0D",
            borderTopColor: festive.enabled ? "#1E3D27" : "#232323",
            borderTopWidth: 1,
          },
          tabBarIcon: ({ color, focused }) => {
            const tab = tabs[route.name as keyof typeof tabs] ?? tabs.index;
            return (
              <>
                <View>
                  <MaterialIcons name={tab.icon as keyof typeof MaterialIcons.glyphMap} size={focused ? 23 : 22} color={color} />
                  {route.name === "downloads" && downloadCount > 0 ? (
                    <View style={{ position: "absolute", top: -5, right: -10, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: CINEMAX.red, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 }}>
                      <Text style={{ color: "#FFFFFF", fontSize: 9, fontWeight: "900" }}>{downloadCount > 99 ? "99+" : downloadCount}</Text>
                    </View>
                  ) : null}
                </View>
                {focused ? <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: CINEMAX.red, marginTop: 2 }} /> : null}
              </>
            );
          },
        })}
      >
        <Tabs.Screen name="index" options={{ title: tabs.index.title }} />
        <Tabs.Screen name="drama" options={{ title: tabs.drama.title }} />
        <Tabs.Screen name="explore" options={{ title: tabs.explore.title }} />
        <Tabs.Screen name="live" options={{ title: tabs.live.title }} />
        <Tabs.Screen name="novels" options={{ title: tabs.novels.title }} />
        <Tabs.Screen name="downloads" options={{ title: tabs.downloads.title }} />
        <Tabs.Screen name="library" options={{ title: tabs.library.title }} />
        <Tabs.Screen name="more" options={{ title: tabs.more.title }} />
      </Tabs>
      {!onDrama ? <TabBarFestive bottom={tabBarHeight - 16} /> : null}
    </View>
  );
}
