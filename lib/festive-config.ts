/**
 * Festive (Christmas) theme config — pure parsing, no React Native imports
 * so it stays unit-testable.
 *
 * Contract with the admin panel:
 *   GET https://cinemax-admin-gamma.vercel.app/api/app/config
 *   -> { ..., "festiveTheme": { "enabled": true, "intensity": "medium" } }
 *   intensity: "light" | "medium" | "full"
 *
 * Fail-safe rule: anything missing, malformed or unexpected means the
 * festive theme is OFF and the app shows its normal design. Decoration
 * must never break or block the app.
 */

export type FestiveIntensity = "light" | "medium" | "full";

export type FestiveTheme = {
  enabled: boolean;
  intensity: FestiveIntensity;
};

export const FESTIVE_OFF: FestiveTheme = { enabled: false, intensity: "medium" };

export const FESTIVE_CONFIG_URL = "https://cinemax-admin-gamma.vercel.app/api/app/config";

/** Snowflake particle budget per intensity — capped for low-end phones. */
export const SNOWFLAKE_COUNT: Record<FestiveIntensity, number> = {
  light: 25,
  medium: 50,
  full: 90,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseIntensity(value: unknown): FestiveIntensity {
  return value === "light" || value === "medium" || value === "full" ? value : "medium";
}

/**
 * Parse the admin config payload into a festive theme. Strict about
 * `enabled` (only a real boolean true turns it on); tolerant about
 * `intensity` (unknown values fall back to "medium" rather than killing
 * a theme the admin deliberately enabled).
 */
export function parseFestiveConfig(payload: unknown): FestiveTheme {
  if (!isRecord(payload)) return FESTIVE_OFF;
  const festive = payload.festiveTheme;
  if (!isRecord(festive)) return FESTIVE_OFF;
  if (festive.enabled !== true) return { enabled: false, intensity: parseIntensity(festive.intensity) };
  return { enabled: true, intensity: parseIntensity(festive.intensity) };
}

/** Parse a cached theme (our own stored shape). Same fail-safe rules. */
export function parseCachedFestive(raw: string | null): FestiveTheme {
  if (!raw) return FESTIVE_OFF;
  try {
    return parseFestiveConfig({ festiveTheme: JSON.parse(raw) });
  } catch {
    return FESTIVE_OFF;
  }
}
