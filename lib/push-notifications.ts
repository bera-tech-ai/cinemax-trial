import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { getSettings } from "./library";

/** OneSignal app "Cinemax" — public client identifier, safe to ship in the APK. */
export const ONESIGNAL_APP_ID = "70d22a9c-d86f-4f94-9f64-00ab40c5916d";

const PERMISSION_ASKED_KEY = "cinemax.pushPermissionAsked.v1";
/** Let the home screen settle before the system permission prompt appears. */
const PERMISSION_PROMPT_DELAY_MS = 5000;

type NotificationLike = {
  launchURL?: string | null;
  additionalData?: object | null;
};

/**
 * Pull a Cinemax deep link out of a push payload. Senders can set it as the
 * notification's Launch URL in the OneSignal dashboard, or as additional data
 * under url / deepLink / link. Only our own scheme is honoured.
 */
export function notificationDeepLink(notification: NotificationLike | null | undefined): string | null {
  if (!notification) return null;
  const data = (notification.additionalData ?? {}) as Record<string, unknown>;
  const candidates = [notification.launchURL, data.url, data.deepLink, data.link];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim().toLowerCase().startsWith("cinemax://")) {
      return candidate.trim();
    }
  }
  return null;
}

/** cinemax://drama/<id>/<episode>?season=2 -> /drama/<id>/<episode>?season=2 */
export function notificationRoute(deepLink: string): string | null {
  const match = /^cinemax:\/\/(.+)$/i.exec(deepLink.trim());
  if (!match) return null;
  const path = match[1].replace(/^\/+/, "");
  return path ? `/${path}` : null;
}

let initialised = false;

/**
 * Register this device with OneSignal (guest — no account or sign-in), ask
 * for the Android 13+ notification permission once at a calm moment, and
 * route notification taps that carry a cinemax:// deep link.
 * Safe to call repeatedly; failures never break the app.
 */
export async function initPushNotifications(onDeepLink: (route: string) => void): Promise<void> {
  if (initialised || Platform.OS === "web") return;
  initialised = true;
  try {
    const { OneSignal } = await import("react-native-onesignal");
    OneSignal.initialize(ONESIGNAL_APP_ID);
    OneSignal.Notifications.addEventListener("click", (event: { notification: NotificationLike }) => {
      const deepLink = notificationDeepLink(event.notification);
      const route = deepLink ? notificationRoute(deepLink) : null;
      if (route) onDeepLink(route);
    });

    // Permission: only if not already granted, only once ever from this
    // automatic prompt (the Notifications settings screen can re-ask), and
    // not if the user has turned app notifications off in settings.
    const current = await Notifications.getPermissionsAsync().catch(() => null);
    if (current?.granted || current?.canAskAgain === false) return;
    const settings = await getSettings().catch(() => null);
    if (settings && !settings.notifications) return;
    const asked = await AsyncStorage.getItem(PERMISSION_ASKED_KEY).catch(() => null);
    if (asked) return;
    await new Promise((resolve) => setTimeout(resolve, PERMISSION_PROMPT_DELAY_MS));
    await AsyncStorage.setItem(PERMISSION_ASKED_KEY, "1").catch(() => undefined);
    await OneSignal.Notifications.requestPermission(false).catch(() => false);
  } catch {
    // Native module unavailable (e.g. Expo Go) — app continues without push.
  }
}
