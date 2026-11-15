import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import type { DownloadRecord } from "@/lib/downloads";
import { getSettings } from "@/lib/library";

let configured = false;

export async function configureNotifications(): Promise<void> {
  if (configured || Platform.OS === "web") return;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("cinemax-downloads", {
      name: "Downloads",
      description: "Cinemax offline download status",
      importance: Notifications.AndroidImportance.DEFAULT,
      vibrationPattern: [0, 150],
      lightColor: "#FF151B",
    });
    await Notifications.setNotificationChannelAsync("cinemax-movie-picks", {
      name: "Movie picks",
      description: "Cinemax movie recommendations",
      importance: Notifications.AndroidImportance.DEFAULT,
      lightColor: "#FF151B",
    });
  }
  configured = true;
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (Platform.OS === "web") return false;
  await configureNotifications();
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (current.canAskAgain === false) return false;
  const requested = await Notifications.requestPermissionsAsync();
  return requested.granted;
}

export async function notifyDownloadComplete(record: Pick<DownloadRecord, "title" | "quality" | "season" | "episode">): Promise<void> {
  if (Platform.OS === "web") return;
  const settings = await getSettings();
  if (!settings.notifications) return;
  await configureNotifications();
  const permission = await Notifications.getPermissionsAsync();
  if (!permission.granted) return;
  const episode = record.season > 0 ? ` S${record.season}E${record.episode}` : "";
  await Notifications.scheduleNotificationAsync({
    content: {
      title: "Download complete",
      body: `${record.title}${episode} · ${record.quality} is ready offline.`,
      data: { type: "cinemax-download-complete" },
      sound: undefined,
    },
    trigger: null,
  });
}
