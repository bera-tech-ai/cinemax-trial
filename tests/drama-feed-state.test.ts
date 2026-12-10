import { describe, expect, it } from "vitest";

import {
  beginDramaTransition,
  createDramaFeedState,
  dramaBack,
  dramaDragStarted,
  dramaEpisodeEnded,
  dramaMomentumEnded,
  dramaQueueChanged,
  dramaResolvePending,
  dramaSkip,
  dramaViewable,
  dramaWatchdog,
  mergeDramaGrowthOrder,
  type DramaFeedItem,
  type DramaFeedState,
} from "../lib/drama-feed-state";

function queueOf(...series: [string, number][]): DramaFeedItem[] {
  return series.flatMap(([seriesId, episodes]) =>
    Array.from({ length: episodes }, (_, index) => ({
      key: `${seriesId}|1|${index + 1}`,
      seriesId,
    })),
  );
}

const queue = queueOf(["a", 3], ["b", 2], ["c", 2]);
// a1 a2 a3 b1 b2 c1 c2  (indices 0..6)

function settledAt(index: number, now = 10_000): DramaFeedState {
  const start = createDramaFeedState();
  const landed = dramaViewable(
    { ...start, lastTransitionAt: 0 },
    queue,
    index,
  ).state;
  return { ...landed, lastTransitionAt: now - 5_000 };
}

describe("drama feed state machine", () => {
  it("swipe settle commits the landed page", () => {
    const state = settledAt(0);
    const dragged = dramaDragStarted(state);
    const result = dramaMomentumEnded(dragged, queue, 1, 20_000);
    expect(result.state.currentKey).toBe("a|1|2");
    expect(result.state.currentIndex).toBe(1);
    expect(result.effect).toBeNull();
  });

  it("Next jumps to the next series first episode and locks until landing", () => {
    const state = settledAt(1);
    const result = dramaSkip(state, queue, 20_000, true);
    expect(result.state.currentKey).toBe("b|1|1");
    expect(result.effect).toEqual({ type: "scroll", index: 3, animated: false });
    expect(result.state.transition?.targetKey).toBe("b|1|1");
    const landed = dramaViewable(result.state, queue, 3);
    expect(landed.state.transition).toBeNull();
    expect(landed.state.currentKey).toBe("b|1|1");
  });

  it("Back returns to the previous series and wraps from the first", () => {
    const fromB = dramaBack(settledAt(4), queue, 20_000);
    expect(fromB.state.currentKey).toBe("a|1|1");
    expect(fromB.effect).toEqual({ type: "scroll", index: 0, animated: false });
    const wrapped = dramaBack(settledAt(0), queue, 20_000);
    expect(wrapped.state.currentKey).toBe("c|1|1");
  });

  it("episode end advances exactly once; stale/duplicate ends are ignored", () => {
    const state = settledAt(0);
    const advanced = dramaEpisodeEnded(state, queue, "a|1|1", 20_000, true);
    expect(advanced.state.currentKey).toBe("a|1|2");
    expect(advanced.effect).toEqual({ type: "scroll", index: 1, animated: true });
    // Duplicate end from the just-left page during the transition.
    const dup = dramaEpisodeEnded(advanced.state, queue, "a|1|1", 20_100, true);
    expect(dup.state.currentKey).toBe("a|1|2");
    expect(dup.effect).toBeNull();
    // End from a pre-buffered neighbour.
    const stale = dramaEpisodeEnded(settledAt(0), queue, "a|1|2", 20_000, true);
    expect(stale.state.currentKey).toBe("a|1|1");
    expect(stale.effect).toBeNull();
  });

  it("end after growth advances from the key's real index, not a stale number", () => {
    // Watching b1 (index 3); growth inserts x (2 eps) ahead -> b1 now index 5.
    const grown = queueOf(["x", 2], ["a", 3], ["b", 2], ["c", 2]);
    const state = { ...settledAt(3), currentIndex: 3 };
    const reconciled = dramaQueueChanged(state, grown, 20_000);
    expect(reconciled.state.currentKey).toBe("b|1|1");
    expect(reconciled.state.currentIndex).toBe(5);
    expect(reconciled.effect).toEqual({ type: "scroll", index: 5, animated: false });
    const landed = dramaViewable(reconciled.state, grown, 5).state;
    const advanced = dramaEpisodeEnded(
      { ...landed, lastTransitionAt: 0 },
      grown,
      "b|1|1",
      30_000,
      true,
    );
    expect(advanced.state.currentKey).toBe("b|1|2");
  });

  it("stale momentum-end during a transition re-scrolls, never steals current (next/back glitch)", () => {
    // Back from b to a, then a stale momentum settle reports the old b page.
    const back = dramaBack(settledAt(3), queue, 20_000);
    expect(back.state.currentKey).toBe("a|1|1");
    const stale = dramaMomentumEnded(back.state, queue, 3, 20_400);
    expect(stale.state.currentKey).toBe("a|1|1");
    expect(stale.state.transition?.targetKey).toBe("a|1|1");
    expect(stale.effect).toEqual({ type: "scroll", index: 0, animated: false });
    // Landing at the target unlocks.
    const landed = dramaMomentumEnded(stale.state, queue, 0, 20_800);
    expect(landed.state.transition).toBeNull();
    expect(landed.state.currentKey).toBe("a|1|1");
  });

  it("old-page viewability after 1200ms during a transition is still ignored", () => {
    const skip = dramaSkip(settledAt(0), queue, 20_000, true);
    // 5 seconds later the old page reports viewable — no time expiry.
    const stale = dramaViewable(skip.state, queue, 0);
    expect(stale.state.currentKey).toBe("b|1|1");
    expect(stale.state.transition?.targetKey).toBe("b|1|1");
    const intermediate = dramaViewable(skip.state, queue, 2);
    expect(intermediate.state.currentKey).toBe("b|1|1");
  });

  it("user drag interrupting a transition wins", () => {
    const skip = dramaSkip(settledAt(0), queue, 20_000, true);
    const dragged = dramaDragStarted(skip.state);
    const settled = dramaMomentumEnded(dragged, queue, 1, 20_600);
    expect(settled.state.currentKey).toBe("a|1|2");
    expect(settled.state.transition).toBeNull();
  });

  it("watchdog re-scrolls to target and never accepts the old page", () => {
    const skip = dramaSkip(settledAt(0), queue, 20_000, true);
    const early = dramaWatchdog(skip.state, queue, 20_500);
    expect(early.effect).toBeNull();
    const rescue = dramaWatchdog(skip.state, queue, 22_000);
    expect(rescue.effect).toEqual({ type: "scroll", index: 3, animated: false });
    expect(rescue.state.currentKey).toBe("b|1|1");
    expect(rescue.state.transition?.rescues).toBe(1);
  });

  it("growth ahead of current is clamped after the current series", () => {
    const previous = [{ id: "a" }, { id: "b" }, { id: "c" }];
    // Shuffled growth wants x and y ahead of b (current).
    const shuffled = [{ id: "x" }, { id: "a" }, { id: "y" }, { id: "b" }, { id: "z" }, { id: "c" }];
    const merged = mergeDramaGrowthOrder(previous, shuffled, "b");
    expect(merged.map((item) => item.id)).toEqual(["a", "b", "x", "y", "z", "c"]);
    // Current index unchanged, and a second batch keeps the clamp.
    expect(merged.findIndex((item) => item.id === "b")).toBe(1);
    const again = mergeDramaGrowthOrder(merged, [{ id: "w" }, ...shuffled], "b");
    expect(again.findIndex((item) => item.id === "b")).toBe(1);
    expect(again.map((item) => item.id)).toEqual(["a", "b", "w", "x", "y", "z", "c"]);
  });

  it("Following unsave of the current series lands deterministically on the next", () => {
    const following = queueOf(["a", 2], ["b", 2], ["c", 2]);
    const state = dramaViewable(createDramaFeedState(), following, 2).state; // b1
    const afterUnsave = queueOf(["a", 2], ["c", 2]);
    const result = dramaQueueChanged(state, afterUnsave, 20_000);
    expect(result.state.currentKey).toBe("c|1|1");
    expect(result.effect).toEqual({ type: "scroll", index: 2, animated: false });
    // Unsaving the last series falls back to the new last episode.
    const atC = dramaViewable(createDramaFeedState(), following, 4).state;
    const removedC = dramaQueueChanged(atC, queueOf(["a", 2], ["b", 2]), 20_000);
    expect(removedC.state.currentKey).toBe("b|1|2");
    // Empty Following clears cleanly.
    const empty = dramaQueueChanged(state, [], 20_000);
    expect(empty.state.currentKey).toBe("");
    expect(empty.effect).toBeNull();
  });

  it("mode switch reset adopts the new queue's first episode", () => {
    const reset: DramaFeedState = { ...createDramaFeedState(), lastTransitionAt: 20_000 };
    const following = queueOf(["c", 2], ["a", 2]);
    const result = dramaQueueChanged(reset, following, 20_100);
    expect(result.state.currentKey).toBe("c|1|1");
    expect(result.effect).toEqual({ type: "scroll", index: 0, animated: false });
  });

  it("pending advance resolves exactly once when growth arrives", () => {
    const atEnd = settledAt(6);
    const parked = dramaEpisodeEnded(atEnd, queue, "c|1|2", 20_000, false);
    expect(parked.state.pending).toBe("advance");
    expect(parked.effect).toBeNull();
    // Still nothing new: stays parked.
    const waiting = dramaResolvePending(parked.state, queue, 21_000, false);
    expect(waiting.state.pending).toBe("advance");
    const grown = queueOf(["a", 3], ["b", 2], ["c", 2], ["d", 2]);
    const resolved = dramaResolvePending(parked.state, grown, 22_000, false);
    expect(resolved.state.pending).toBeNull();
    expect(resolved.state.currentKey).toBe("d|1|1");
    const again = dramaResolvePending(resolved.state, grown, 23_000, false);
    expect(again.effect).toBeNull();
    expect(again.state.currentKey).toBe("d|1|1");
  });

  it("pending skip resolves once; wrap when everything is loaded", () => {
    const only = queueOf(["a", 2]);
    const parked = dramaSkip(settledAt(0), only, 20_000, false);
    expect(parked.state.pending).toBe("skip");
    const grown = queueOf(["a", 2], ["b", 2]);
    const resolved = dramaResolvePending(parked.state, grown, 21_000, false);
    expect(resolved.state.currentKey).toBe("b|1|1");
    expect(resolved.state.pending).toBeNull();

    const wrapped = dramaEpisodeEnded(settledAt(6), queue, "c|1|2", 20_000, true);
    expect(wrapped.state.currentKey).toBe("a|1|1");
    expect(wrapped.effect).toEqual({ type: "scroll", index: 0, animated: false });
  });

  it("650ms guard blocks double-tap transitions; bounds are checked", () => {
    const state = settledAt(0);
    const first = dramaSkip(state, queue, 20_000, true);
    const second = dramaBack(first.state, queue, 20_300);
    expect(second.effect).toBeNull();
    expect(second.state.currentKey).toBe("b|1|1");
    const outOfBounds = beginDramaTransition(state, queue, 99, 20_000, { force: true });
    expect(outOfBounds.effect).toBeNull();
    expect(outOfBounds.state.currentKey).toBe("a|1|1");
  });
});
