import { describe, expect, it, vi } from "vitest";

import { notificationDeepLink, notificationRoute } from "../lib/push-notifications";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: vi.fn(async () => null), setItem: vi.fn(async () => undefined) },
}));
vi.mock("expo-notifications", () => ({ getPermissionsAsync: vi.fn(async () => ({ granted: false, canAskAgain: true })) }));
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("../lib/library", () => ({ getSettings: vi.fn(async () => ({ notifications: true })) }));


describe("push notification deep links", () => {
  it("reads the Launch URL from the payload", () => {
    expect(notificationDeepLink({ launchURL: "cinemax://drama/123/4" })).toBe("cinemax://drama/123/4");
  });

  it("reads additional data url / deepLink / link", () => {
    expect(notificationDeepLink({ additionalData: { url: "cinemax://drama/9/1" } })).toBe("cinemax://drama/9/1");
    expect(notificationDeepLink({ additionalData: { deepLink: "cinemax://drama/9/2" } })).toBe("cinemax://drama/9/2");
    expect(notificationDeepLink({ additionalData: { link: "cinemax://drama/9/3" } })).toBe("cinemax://drama/9/3");
  });

  it("ignores foreign schemes and empty payloads", () => {
    expect(notificationDeepLink({ launchURL: "https://example.com/drama/1/1" })).toBeNull();
    expect(notificationDeepLink({ additionalData: { url: "javascript:alert(1)" } })).toBeNull();
    expect(notificationDeepLink({})).toBeNull();
    expect(notificationDeepLink(null)).toBeNull();
    expect(notificationDeepLink(undefined)).toBeNull();
  });

  it("converts a deep link to an in-app route", () => {
    expect(notificationRoute("cinemax://drama/123/4")).toBe("/drama/123/4");
    expect(notificationRoute("cinemax://drama/123/4?season=2")).toBe("/drama/123/4?season=2");
    expect(notificationRoute("https://example.com")).toBeNull();
  });
});
