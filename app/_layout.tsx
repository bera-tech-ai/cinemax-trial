import "@/global.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useState } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import "react-native-reanimated";
import { Platform, View } from "react-native";
import * as ScreenOrientation from "expo-screen-orientation";
import "@/lib/_core/nativewind-pressable";
import { ThemeProvider } from "@/lib/theme-provider";
import {
  SafeAreaFrameContext,
  SafeAreaInsetsContext,
  SafeAreaProvider,
  initialWindowMetrics,
} from "react-native-safe-area-context";
import type { EdgeInsets, Metrics, Rect } from "react-native-safe-area-context";

import { trpc, createTRPCClient } from "@/lib/trpc";
import { initManusRuntime, subscribeSafeAreaInsets } from "@/lib/_core/manus-runtime";
import { configureNotifications } from "@/lib/notifications";
import { initPushNotifications } from "@/lib/push-notifications";
import { getResolvedTheme, initTheme, subscribeTheme } from "@/lib/theme";
import { UpdatePopup } from "@/components/update-popup";
import { SnowfallOverlay } from "@/components/festive";
import { initFestiveTheme } from "@/lib/festive";
import { IntroAnimation } from "@/components/intro-animation";
import { dataSaverActive, getPrefs } from "@/lib/prefs";
import { getActiveProfile } from "@/lib/profiles";
import { processQuickDownloadQueue } from "@/lib/quick-download";
import { ensureBackgroundDownloads } from "@/modules/cinemax-background-download";

const DEFAULT_WEB_INSETS: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const DEFAULT_WEB_FRAME: Rect = { x: 0, y: 0, width: 0, height: 0 };

export const unstable_settings = {
  anchor: "(tabs)",
};

export default function RootLayout() {
  const segments = useSegments();
  const router = useRouter();
  const initialInsets = initialWindowMetrics?.insets ?? DEFAULT_WEB_INSETS;
  const initialFrame = initialWindowMetrics?.frame ?? DEFAULT_WEB_FRAME;

  const [insets, setInsets] = useState<EdgeInsets>(initialInsets);
  const [frame, setFrame] = useState<Rect>(initialFrame);

  // Initialize Manus runtime for cookie injection from parent container
  useEffect(() => {
    initManusRuntime();
    void getPrefs().then(() => dataSaverActive()).catch(() => undefined);
    initFestiveTheme();
    void getActiveProfile().catch(() => undefined);
    // Resume any Quick Download episodes still preparing from last session,
    // and restart the native engine for queued/orphaned downloads — from
    // app launch, not only when the Downloads tab is opened.
    void processQuickDownloadQueue();
    void ensureBackgroundDownloads();
    // Internet returns (data bought / Wi-Fi back): resume preparing
    // queue and revive native downloads that failed while offline.
    let networkSub: { remove: () => void } | undefined;
    void import("expo-network").then((Network) => {
      networkSub = Network.addNetworkStateListener((state) => {
        if (state.isConnected && state.isInternetReachable !== false) {
          void processQuickDownloadQueue();
          void ensureBackgroundDownloads();
        }
      });
    }).catch(() => undefined);
    void configureNotifications();
    // OneSignal push (guest device registration, no account). Notification
    // taps carrying a cinemax:// deep link route into the app.
    void initPushNotifications((route) => router.push(route as never));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Appearance: load the saved theme, and remount the tree whenever it
  // changes so every screen repaints with the new palette.
  const [themeVersion, setThemeVersion] = useState(0);
  const [resolvedTheme, setResolvedTheme] = useState<"dark" | "light">("dark");
  useEffect(() => {
    void initTheme();
    return subscribeTheme(() => {
      setResolvedTheme(getResolvedTheme());
      setThemeVersion((value) => value + 1);
    });
  }, []);

  useEffect(() => {
    if (Platform.OS === "web") return;
    // Every route except the player opens in portrait. The player manages
    // its own orientation (rotate or its fullscreen button), including
    // staying in landscape across Next-episode jumps — locking portrait
    // here on every navigation used to yank it upright mid-jump.
    if (segments.includes("player")) return;
    void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => undefined);
  }, [segments]);

  const handleSafeAreaUpdate = useCallback((metrics: Metrics) => {
    setInsets(metrics.insets);
    setFrame(metrics.frame);
  }, []);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const unsubscribe = subscribeSafeAreaInsets(handleSafeAreaUpdate);
    return () => unsubscribe();
  }, [handleSafeAreaUpdate]);

  // Create clients once and reuse them
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // Disable automatic refetching on window focus for mobile
            refetchOnWindowFocus: false,
            // Retry failed requests once
            retry: 1,
          },
        },
      }),
  );
  const [trpcClient] = useState(() => createTRPCClient());

  // Ensure minimum 8px padding for top and bottom on mobile
  const providerInitialMetrics = useMemo(() => {
    const metrics = initialWindowMetrics ?? { insets: initialInsets, frame: initialFrame };
    return {
      ...metrics,
      insets: {
        ...metrics.insets,
        top: Math.max(metrics.insets.top, 16),
        bottom: Math.max(metrics.insets.bottom, 12),
      },
    };
  }, [initialInsets, initialFrame]);

  const content = (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <trpc.Provider client={trpcClient} queryClient={queryClient}>
        <QueryClientProvider client={queryClient}>
          {/* Default to hiding native headers so raw route segments don't appear (e.g. "(tabs)", "products/[id]"). */}
          {/* If a screen needs the native header, explicitly enable it and set a human title via Stack.Screen options. */}
          {/* in order for ios apps tab switching to work properly, use presentation: "fullScreenModal" for login page, whenever you decide to use presentation: "modal*/}
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="oauth/callback" />
          </Stack>
          {/* Festive snowfall sits over browse screens only — never over
              the video player, live stream or full-screen drama feed. */}
          <SnowfallOverlay hidden={segments.some((segment) => ["player", "sport-stream", "drama", "short"].includes(segment))} />
          <StatusBar style={resolvedTheme === "light" ? "dark" : "light"} />
          <UpdatePopup />
          <IntroAnimation />
        </QueryClientProvider>
      </trpc.Provider>
    </GestureHandlerRootView>
  );

  const shouldOverrideSafeArea = Platform.OS === "web";

  if (shouldOverrideSafeArea) {
    return (
      <ThemeProvider>
        <SafeAreaProvider initialMetrics={providerInitialMetrics}>
          <SafeAreaFrameContext.Provider value={frame}>
            <SafeAreaInsetsContext.Provider value={insets}>
              <View key={themeVersion} style={{ flex: 1 }}>{content}</View>
            </SafeAreaInsetsContext.Provider>
          </SafeAreaFrameContext.Provider>
        </SafeAreaProvider>
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider>
      <SafeAreaProvider initialMetrics={providerInitialMetrics}>
        <View key={themeVersion} style={{ flex: 1 }}>{content}</View>
      </SafeAreaProvider>
    </ThemeProvider>
  );
}
