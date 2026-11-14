export type AppUpdate = { version: string; title: string; notes: string[]; url: string; available: boolean };

const GITHUB_MANIFEST_URL = "https://api.github.com/repos/bera-tech-ai/cinemax-trial/contents/cinemax-update.json?ref=main";
const GITHUB_RELEASES_URL = "https://github.com/bera-tech-ai/cinemax-trial/releases";

function versionParts(value: string): number[] {
  return value.trim().replace(/^v/i, "").split("-")[0].split(".").map((part) => Number.parseInt(part, 10)).map((part) => Number.isFinite(part) ? part : 0);
}

function isNewerVersion(candidate: string, current: string): boolean {
  const next = versionParts(candidate);
  const installed = versionParts(current);
  if (!candidate.trim() || !/^v?\d+(?:\.\d+){0,3}(?:-[0-9A-Za-z.-]+)?$/.test(candidate.trim())) return false;
  for (let index = 0; index < Math.max(next.length, installed.length); index += 1) {
    const difference = (next[index] ?? 0) - (installed[index] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

export async function checkUpdate(currentVersion = "1.0.0"): Promise<AppUpdate> {
  const manifestUrl = process.env.CINEMAX_UPDATE_MANIFEST_URL?.trim() || GITHUB_MANIFEST_URL;
  const token = process.env.CINEMAX_GITHUB_TOKEN?.trim();
  if (!token) return { version: currentVersion, title: "Update source not connected", notes: ["The Cinemax GitHub update token is not configured on the server yet."], url: "", available: false };

  const response = await fetch(manifestUrl, {
    headers: {
      accept: "application/vnd.github.raw+json",
      authorization: `Bearer ${token}`,
      "user-agent": "Cinemax/1.0",
    },
  });
  if (!response.ok) throw new Error(`Update check failed (HTTP ${response.status})`);
  const value = await response.json() as Record<string, unknown>;
  const version = String(value.version ?? value.latestVersion ?? "");
  const notesValue = value.changelog ?? value.notes ?? value.description ?? "";
  const notes = Array.isArray(notesValue) ? notesValue.map(String) : String(notesValue).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  return { version, title: String(value.title ?? "Cinemax update"), notes, url: String(value.url ?? value.downloadUrl ?? GITHUB_RELEASES_URL), available: isNewerVersion(version, currentVersion) };
}
