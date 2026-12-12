import { describe, expect, it } from "vitest";

import {
  findSubtitleDownloadRecord,
  isEnglishTrack,
  orderedOfflineSubtitleUris,
  orderSubtitlesEnglishFirst,
  parseSubtitles,
} from "@/lib/subtitles";
import type { MovieSubtitle } from "@shared/moviebox";

describe("parseSubtitles", () => {
  it("parses SRT with comma timestamps", () => {
    const cues = parseSubtitles("1\n00:00:01,000 --> 00:00:03,500\nHello there.\n\n2\n00:00:04,000 --> 00:00:06,000\n<i>General</i> Kenobi.\n");
    expect(cues).toEqual([
      { start: 1, end: 3.5, text: "Hello there." },
      { start: 4, end: 6, text: "General Kenobi." },
    ]);
  });

  it("parses WebVTT with header, cue settings and short timestamps", () => {
    const cues = parseSubtitles("WEBVTT\n\n00:01.000 --> 00:03.000 align:center\nFirst line\n\n01:02:03.500 --> 01:02:05.000\nSecond line\n");
    expect(cues).toEqual([
      { start: 1, end: 3, text: "First line" },
      { start: 3723.5, end: 3725, text: "Second line" },
    ]);
  });

  it("returns no cues for non-subtitle content (e.g. an error page saved as .srt)", () => {
    expect(parseSubtitles("<html><body>403 Forbidden</body></html>")).toEqual([]);
    expect(parseSubtitles("")).toEqual([]);
  });
});

describe("English-first selection", () => {
  const subs: MovieSubtitle[] = [
    { language: "Arabic", code: "ar", url: "https://cdn.example/ar.srt" },
    { language: "English", code: "en", url: "https://cdn.example/en.srt" },
    { language: "French", code: "fr", url: "https://cdn.example/fr.srt" },
  ];

  it("orders the English track first, provider order otherwise", () => {
    expect(orderSubtitlesEnglishFirst(subs).map((s) => s.code)).toEqual(["en", "ar", "fr"]);
    expect(isEnglishTrack({ code: "eng" })).toBe(true);
    expect(isEnglishTrack({ code: "en-US" })).toBe(true);
    expect(isEnglishTrack({ language: "English (US)" })).toBe(true);
    expect(isEnglishTrack({ code: "ar", language: "Arabic" })).toBe(false);
  });

  it("picks the English saved file by track metadata, not blindly index 0", () => {
    const uris = ["file:///downloads/Secret_Level.0-ar.srt", "file:///downloads/Secret_Level.1-en.srt"];
    const tracks = [
      { code: "ar", language: "Arabic" },
      { code: "en", language: "English" },
    ];
    expect(orderedOfflineSubtitleUris(uris, tracks)[0]).toContain("1-en");
  });

  it("picks the English saved file by filename when metadata is absent (old records)", () => {
    const uris = ["file:///downloads/Show.0-ar.srt", "file:///downloads/Show.1-English.srt"];
    expect(orderedOfflineSubtitleUris(uris)[0]).toContain("English");
    // No language anywhere: keep download order (English-first for new downloads).
    expect(orderedOfflineSubtitleUris(["file:///d/a.0.srt", "file:///d/a.1.srt"])).toEqual(["file:///d/a.0.srt", "file:///d/a.1.srt"]);
    expect(orderedOfflineSubtitleUris(undefined)).toEqual([]);
  });
});

describe("findSubtitleDownloadRecord", () => {
  const record = {
    subjectId: "secret-level",
    season: 1,
    episode: 1,
    title: "Secret Level",
    localUri: "file:///downloads/Secret_Level.mp4",
    subtitleUris: ["file:///downloads/Secret_Level.0-en.srt"],
  };

  it("matches subjectId + season + episode", () => {
    expect(findSubtitleDownloadRecord([record], { subjectId: "secret-level", season: 1, episode: 1 })).toBe(record);
  });

  it("falls back to the local file when subjectId drifted", () => {
    expect(
      findSubtitleDownloadRecord([record], { subjectId: "other-id", season: 1, episode: 1, localUri: record.localUri }),
    ).toBe(record);
  });

  it("falls back to title + season + episode", () => {
    expect(findSubtitleDownloadRecord([record], { subjectId: "", season: 1, episode: 1, title: "secret level" })).toBe(record);
  });

  it("ignores records without saved subtitles and wrong episodes", () => {
    const bare = { ...record, subtitleUris: [] };
    expect(findSubtitleDownloadRecord([bare], { subjectId: "secret-level", season: 1, episode: 1 })).toBeUndefined();
    expect(findSubtitleDownloadRecord([record], { subjectId: "secret-level", season: 1, episode: 2 })).toBeUndefined();
  });
});
