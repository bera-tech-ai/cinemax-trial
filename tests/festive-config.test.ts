import { describe, expect, it } from "vitest";

import {
  FESTIVE_OFF,
  SNOWFLAKE_COUNT,
  parseCachedFestive,
  parseFestiveConfig,
} from "../lib/festive-config";

describe("parseFestiveConfig", () => {
  it("turns on with each valid intensity", () => {
    for (const intensity of ["light", "medium", "full"] as const) {
      expect(parseFestiveConfig({ festiveTheme: { enabled: true, intensity } })).toEqual({
        enabled: true,
        intensity,
      });
    }
  });

  it("stays off when the admin disables it", () => {
    expect(parseFestiveConfig({ festiveTheme: { enabled: false, intensity: "full" } }).enabled).toBe(false);
  });

  it("stays off when festiveTheme is missing (older admin payload)", () => {
    // Shape the live admin endpoint returned before the festive key existed.
    const payload = {
      updatePopup: { enabled: false, version: "", message: "", forceUpdate: false },
      maintenance: { enabled: false, message: "" },
      featured: [],
      collections: [],
      featureFlags: {},
      changelog: [],
      faq: [],
    };
    expect(parseFestiveConfig(payload)).toEqual(FESTIVE_OFF);
  });

  it("fails safe to off on garbage payloads", () => {
    for (const payload of [null, undefined, "festive", 42, [], { festiveTheme: null }, { festiveTheme: "on" }, { festiveTheme: [] }]) {
      expect(parseFestiveConfig(payload)).toEqual(FESTIVE_OFF);
    }
  });

  it("only a real boolean true enables it", () => {
    for (const enabled of ["true", 1, "yes", {}, []]) {
      expect(parseFestiveConfig({ festiveTheme: { enabled, intensity: "full" } }).enabled).toBe(false);
    }
  });

  it("falls back to medium intensity instead of killing an enabled theme", () => {
    expect(parseFestiveConfig({ festiveTheme: { enabled: true, intensity: "extreme" } })).toEqual({
      enabled: true,
      intensity: "medium",
    });
    expect(parseFestiveConfig({ festiveTheme: { enabled: true } })).toEqual({
      enabled: true,
      intensity: "medium",
    });
  });

  it("ignores unrelated config keys", () => {
    const payload = {
      festiveTheme: { enabled: true, intensity: "light" },
      collections: [{ id: "xmas" }],
      featureFlags: { beta: true },
    };
    expect(parseFestiveConfig(payload)).toEqual({ enabled: true, intensity: "light" });
  });
});

describe("parseCachedFestive", () => {
  it("round-trips a cached enabled theme", () => {
    expect(parseCachedFestive(JSON.stringify({ enabled: true, intensity: "full" }))).toEqual({
      enabled: true,
      intensity: "full",
    });
  });

  it("fails safe on missing or corrupt cache", () => {
    expect(parseCachedFestive(null)).toEqual(FESTIVE_OFF);
    expect(parseCachedFestive("not json")).toEqual(FESTIVE_OFF);
    expect(parseCachedFestive(JSON.stringify({ enabled: "true" })).enabled).toBe(false);
  });
});

describe("SNOWFLAKE_COUNT", () => {
  it("caps particles per intensity for low-end phones", () => {
    expect(SNOWFLAKE_COUNT).toEqual({ light: 25, medium: 50, full: 90 });
  });
});
