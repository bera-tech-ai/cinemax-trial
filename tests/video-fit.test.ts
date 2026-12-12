import { describe, expect, it } from "vitest";
import { expoContentFit, isVideoFit, nextVideoFit, videoFitLabel } from "../lib/video-fit";

describe("video fit modes", () => {
  it("cycles Fit -> Fill -> Stretch -> Fit", () => {
    expect(nextVideoFit("fit")).toBe("fill");
    expect(nextVideoFit("fill")).toBe("stretch");
    expect(nextVideoFit("stretch")).toBe("fit");
  });
  it("labels and maps to expo-video contentFit", () => {
    expect(videoFitLabel("fill")).toBe("Fill");
    expect(expoContentFit("fit")).toBe("contain");
    expect(expoContentFit("fill")).toBe("cover");
    expect(expoContentFit("stretch")).toBe("fill");
  });
  it("validates stored values", () => {
    expect(isVideoFit("fill")).toBe(true);
    expect(isVideoFit("zoom")).toBe(false);
    expect(isVideoFit(undefined)).toBe(false);
  });
});
