/**
 * Single source of truth for the Drama paging feed.
 *
 * The old feed had four writers racing over "current episode": scrollTo,
 * onViewableItemsChanged (with a 1200ms time-boxed lock), an unguarded
 * onMomentumScrollEnd, and a growth layout effect reading a lagging
 * currentIndexRef. Pressing Back exercised the race: a stale momentum-end
 * cleared the lock and reset current to the old offset, so the feed went
 * next -> back -> next on its own.
 *
 * Here every event goes through one pure state machine:
 *  - current is committed by KEY (index derived from the queue), so growth
 *    or removals can never point current at the wrong episode;
 *  - a programmatic transition locks until it LANDS (target viewable, or
 *    momentum settled at the target) — no time expiry, and stale reports
 *    for the old page are ignored however late they arrive;
 *  - momentum-end only commits when the user actually dragged, or when no
 *    transition is in flight; otherwise it asks for a re-scroll to target;
 *  - a watchdog re-scrolls to the target if landing never reports, and
 *    never accepts the old page;
 *  - pending advance/skip resolves exactly once.
 *
 * The component mirrors this state in a ref (synchronous) plus React state
 * for rendering, and performs the returned scroll effect.
 */

export type DramaFeedItem = { key: string; seriesId: string };
export type DramaPendingAction = "advance" | "skip";

export type DramaTransition = {
  targetKey: string;
  startedAt: number;
  /** Watchdog re-scrolls issued for this transition. */
  rescues: number;
};

export type DramaFeedState = {
  currentKey: string;
  currentIndex: number;
  transition: DramaTransition | null;
  lastTransitionAt: number;
  pending: DramaPendingAction | null;
  /** True between scroll-begin-drag and the momentum-end that follows. */
  userDragging: boolean;
};

export type DramaFeedEffect =
  | { type: "scroll"; index: number; animated: boolean }
  | null;

export type DramaFeedResult = { state: DramaFeedState; effect: DramaFeedEffect };

/** Programmatic transitions cannot start back-to-back (double-tap / dup end). */
export const DRAMA_TRANSITION_GUARD_MS = 650;
/** A transition that has not landed after this long gets a re-scroll. */
export const DRAMA_TRANSITION_WATCHDOG_MS = 1400;
/** After this many watchdog re-scrolls, commit the target as landed. */
export const DRAMA_TRANSITION_MAX_RESCUES = 3;

export function createDramaFeedState(): DramaFeedState {
  return {
    currentKey: "",
    currentIndex: 0,
    transition: null,
    lastTransitionAt: 0,
    pending: null,
    userDragging: false,
  };
}

function indexOfKey(queue: readonly DramaFeedItem[], key: string): number {
  return key ? queue.findIndex((item) => item.key === key) : -1;
}

/** The current episode's real index in this queue (key wins over the
 *  remembered numeric index, which growth/removal may have invalidated). */
export function currentDramaIndex(state: DramaFeedState, queue: readonly DramaFeedItem[]): number {
  const byKey = indexOfKey(queue, state.currentKey);
  if (byKey >= 0) return byKey;
  return Math.min(Math.max(state.currentIndex, 0), Math.max(queue.length - 1, 0));
}

function commit(state: DramaFeedState, queue: readonly DramaFeedItem[], index: number): DramaFeedState {
  const item = queue[index];
  if (!item) return state;
  return { ...state, currentKey: item.key, currentIndex: index };
}

/**
 * Start a programmatic transition to `targetIndex` (bounds-checked).
 * Current commits to the target immediately, so Next/Back/end targets are
 * always computed from where the feed is going, never from a stale page.
 * `force` bypasses the 650ms guard for corrections (growth, mode switch,
 * deep link) that must not be debounced away.
 */
export function beginDramaTransition(
  state: DramaFeedState,
  queue: readonly DramaFeedItem[],
  targetIndex: number,
  now: number,
  options: { animated?: boolean; force?: boolean } = {},
): DramaFeedResult {
  if (!queue.length || targetIndex < 0 || targetIndex >= queue.length) {
    return { state, effect: null };
  }
  if (!options.force && now - state.lastTransitionAt < DRAMA_TRANSITION_GUARD_MS) {
    return { state, effect: null };
  }
  const fromIndex = currentDramaIndex(state, queue);
  const animated = options.animated ?? Math.abs(targetIndex - fromIndex) === 1;
  const committed = commit(state, queue, targetIndex);
  return {
    state: {
      ...committed,
      transition: { targetKey: queue[targetIndex].key, startedAt: now, rescues: 0 },
      lastTransitionAt: now,
      userDragging: false,
    },
    effect: { type: "scroll", index: targetIndex, animated },
  };
}

/** Next different series after current (wraps); -1 when none exists. */
export function nextDramaTarget(state: DramaFeedState, queue: readonly DramaFeedItem[]): number {
  if (!queue.length) return -1;
  const from = currentDramaIndex(state, queue);
  const seriesId = queue[from]?.seriesId;
  const next = queue.findIndex((item, index) => index > from && item.seriesId !== seriesId);
  if (next >= 0) return next;
  const wrapped = queue.findIndex((item) => item.seriesId !== seriesId);
  return wrapped;
}

/** First episode of the previous different series (wraps); -1 when none. */
export function prevDramaTarget(state: DramaFeedState, queue: readonly DramaFeedItem[]): number {
  if (!queue.length) return -1;
  const from = currentDramaIndex(state, queue);
  const seriesId = queue[from]?.seriesId;
  for (let index = from - 1; index >= 0; index -= 1) {
    if (queue[index].seriesId !== seriesId) {
      const first = queue.findIndex((item) => item.seriesId === queue[index].seriesId);
      return first >= 0 ? first : index;
    }
  }
  for (let index = queue.length - 1; index > from; index -= 1) {
    if (queue[index].seriesId !== seriesId) {
      const first = queue.findIndex((item) => item.seriesId === queue[index].seriesId);
      return first >= 0 ? first : index;
    }
  }
  return -1;
}

/**
 * Episode-end: advance exactly once, only from the episode that is
 * current, never while a transition is in flight (the just-left page
 * finishing late must not advance again). At the queue end, either wrap
 * (everything loaded) or park a pending advance that resolves once.
 */
export function dramaEpisodeEnded(
  state: DramaFeedState,
  queue: readonly DramaFeedItem[],
  endedKey: string,
  now: number,
  allLoaded: boolean,
): DramaFeedResult {
  if (!endedKey || endedKey !== state.currentKey || state.transition) {
    return { state, effect: null };
  }
  const index = currentDramaIndex(state, queue);
  if (index + 1 < queue.length) return beginDramaTransition(state, queue, index + 1, now);
  if (allLoaded && queue.length) return beginDramaTransition(state, queue, 0, now, { animated: false });
  return { state: { ...state, pending: "advance" }, effect: null };
}

/** Next-drama button: jump to the next series, wrap, or park pending. */
export function dramaSkip(
  state: DramaFeedState,
  queue: readonly DramaFeedItem[],
  now: number,
  allLoaded: boolean,
): DramaFeedResult {
  const target = nextDramaTarget(state, queue);
  if (target >= 0 && queue[target].key !== state.currentKey) {
    return beginDramaTransition(state, queue, target, now, { animated: false });
  }
  if (allLoaded && queue.length > 1) return beginDramaTransition(state, queue, 0, now, { animated: false });
  if (!queue.length) return { state, effect: null };
  return { state: { ...state, pending: "skip" }, effect: null };
}

/** Back button: previous series' first episode. No pending state — if
 *  there is nowhere back to, stay put. */
export function dramaBack(
  state: DramaFeedState,
  queue: readonly DramaFeedItem[],
  now: number,
): DramaFeedResult {
  const target = prevDramaTarget(state, queue);
  if (target < 0 || queue[target].key === state.currentKey) return { state, effect: null };
  return beginDramaTransition(state, queue, target, now, { animated: false });
}

/**
 * Viewability report. During a transition only the target may land it —
 * reports for the old/intermediate pages are ignored no matter how late
 * (the old 1200ms expiry is what let a stale page steal current back).
 * With no transition in flight this is a user swipe settling: commit it.
 */
export function dramaViewable(
  state: DramaFeedState,
  queue: readonly DramaFeedItem[],
  index: number,
): DramaFeedResult {
  const item = queue[index];
  if (!item) return { state, effect: null };
  if (state.transition) {
    if (item.key !== state.transition.targetKey) return { state, effect: null };
    return { state: { ...commit(state, queue, index), transition: null }, effect: null };
  }
  return { state: commit(state, queue, index), effect: null };
}

export function dramaDragStarted(state: DramaFeedState): DramaFeedState {
  return { ...state, userDragging: true };
}

/**
 * Momentum settled at `index`.
 *  - No transition: a swipe landed — commit.
 *  - Transition and settled at target: landed — commit, unlock.
 *  - Transition, user dragged (interrupted it): the user's page wins.
 *  - Transition, no drag, settled elsewhere: stale/programmatic settle —
 *    never commit the old page; re-scroll to the target instead.
 */
export function dramaMomentumEnded(
  state: DramaFeedState,
  queue: readonly DramaFeedItem[],
  index: number,
  now: number,
): DramaFeedResult {
  const item = queue[index];
  if (!item) return { state: { ...state, userDragging: false }, effect: null };
  const settled: DramaFeedState = { ...state, userDragging: false };
  if (!state.transition) {
    return { state: commit(settled, queue, index), effect: null };
  }
  if (item.key === state.transition.targetKey) {
    return { state: { ...commit(settled, queue, index), transition: null }, effect: null };
  }
  if (state.userDragging) {
    return { state: { ...commit(settled, queue, index), transition: null, lastTransitionAt: now }, effect: null };
  }
  const targetIndex = indexOfKey(queue, state.transition.targetKey);
  if (targetIndex < 0) return { state: { ...settled, transition: null }, effect: null };
  return {
    state: {
      ...settled,
      transition: { ...state.transition, startedAt: now, rescues: state.transition.rescues + 1 },
    },
    effect: { type: "scroll", index: targetIndex, animated: false },
  };
}

/**
 * Watchdog tick: a transition that never reported landing gets re-scrolled
 * to its target. After MAX_RESCUES the target is committed as landed (the
 * offset was commanded repeatedly; current already points at the target)
 * rather than accepting whatever old page is on screen.
 */
export function dramaWatchdog(
  state: DramaFeedState,
  queue: readonly DramaFeedItem[],
  now: number,
): DramaFeedResult {
  const transition = state.transition;
  if (!transition || now - transition.startedAt < DRAMA_TRANSITION_WATCHDOG_MS) {
    return { state, effect: null };
  }
  const targetIndex = indexOfKey(queue, transition.targetKey);
  if (targetIndex < 0) return { state: { ...state, transition: null }, effect: null };
  if (transition.rescues >= DRAMA_TRANSITION_MAX_RESCUES) {
    return { state: { ...commit(state, queue, targetIndex), transition: null }, effect: null };
  }
  return {
    state: { ...state, transition: { ...transition, startedAt: now, rescues: transition.rescues + 1 } },
    effect: { type: "scroll", index: targetIndex, animated: false },
  };
}

/**
 * Queue changed under the feed (growth, detail landing, Following unsave,
 * mode switch). Deterministic reconciliation:
 *  - current key still present at a new index: follow it, correcting the
 *    scroll offset (growth safety net; growth itself is clamped so this
 *    should be rare);
 *  - current key gone (unsaved in Following): the episode that slid into
 *    its place becomes current — next series, or the new last episode;
 *  - no current yet / empty queue: adopt the first episode / clear.
 * A transition whose target vanished is dropped; one whose target moved
 * follows it.
 */
export function dramaQueueChanged(
  state: DramaFeedState,
  queue: readonly DramaFeedItem[],
  now: number,
): DramaFeedResult {
  if (!queue.length) {
    return {
      state: { ...state, currentKey: "", currentIndex: 0, transition: null },
      effect: null,
    };
  }
  if (!state.currentKey) {
    const committed = commit(state, queue, 0);
    return { state: committed, effect: { type: "scroll", index: 0, animated: false } };
  }
  const index = indexOfKey(queue, state.currentKey);
  if (index >= 0) {
    const transition = state.transition && indexOfKey(queue, state.transition.targetKey) >= 0
      ? state.transition
      : null;
    if (index === state.currentIndex) {
      return { state: { ...state, currentIndex: index, transition }, effect: null };
    }
    // Offset shifted under the playing episode: snap back to it. The
    // correction is itself a transition so stale reports can't steal it.
    return {
      state: {
        ...state,
        currentIndex: index,
        transition: transition ?? { targetKey: state.currentKey, startedAt: now, rescues: 0 },
      },
      effect: { type: "scroll", index, animated: false },
    };
  }
  // Current episode removed (e.g. unsaved while watching in Following).
  const fallback = Math.min(Math.max(state.currentIndex, 0), queue.length - 1);
  const committed = commit(state, queue, fallback);
  return {
    state: {
      ...committed,
      transition: { targetKey: queue[fallback].key, startedAt: now, rescues: 0 },
      lastTransitionAt: now,
    },
    effect: { type: "scroll", index: fallback, animated: false },
  };
}

/**
 * Resolve a parked pending advance/skip against the (grown) queue.
 * Clears pending before transitioning, so it can only ever fire once.
 */
export function dramaResolvePending(
  state: DramaFeedState,
  queue: readonly DramaFeedItem[],
  now: number,
  allLoaded: boolean,
): DramaFeedResult {
  if (!state.pending || !queue.length) return { state, effect: null };
  const cleared: DramaFeedState = { ...state, pending: null };
  if (state.pending === "advance") {
    const index = currentDramaIndex(state, queue);
    if (index + 1 < queue.length) {
      return beginDramaTransition(cleared, queue, index + 1, now, { force: true });
    }
    if (allLoaded) return beginDramaTransition(cleared, queue, 0, now, { animated: false, force: true });
    return { state, effect: null }; // still waiting for growth
  }
  const target = nextDramaTarget(state, queue);
  if (target >= 0 && queue[target].key !== state.currentKey) {
    return beginDramaTransition(cleared, queue, target, now, { animated: false, force: true });
  }
  if (allLoaded && queue.length > 1) {
    return beginDramaTransition(cleared, queue, 0, now, { animated: false, force: true });
  }
  return { state, effect: null };
}

/** Mode switch (For You <-> Following): deterministic reset to the top. */
export function dramaReset(state: DramaFeedState, queue: readonly DramaFeedItem[], now: number): DramaFeedResult {
  const reset: DramaFeedState = {
    ...createDramaFeedState(),
    lastTransitionAt: now,
  };
  if (!queue.length) return { state: reset, effect: null };
  const committed = commit(reset, queue, 0);
  return {
    state: { ...committed, transition: { targetKey: queue[0].key, startedAt: now, rescues: 0 } },
    effect: { type: "scroll", index: 0, animated: false },
  };
}

/**
 * Merge a growth batch into the established For You order. Series already
 * in the feed keep their exact positions (objects refreshed); new series
 * slot in at their shuffled positions EXCEPT they are clamped to after the
 * current series — growth ahead of the playing episode would shift its
 * scroll offset and flash another drama. Because the merged order is the
 * state that persists, a clamped series stays clamped on later batches
 * instead of jumping back ahead once it is no longer "new".
 */
export function mergeDramaGrowthOrder<T extends { id: string }>(
  previous: readonly T[],
  shuffled: readonly T[],
  currentSeriesId: string,
): T[] {
  const shuffledById = new Map(shuffled.map((item) => [item.id, item]));
  const result = previous
    .filter((item) => shuffledById.has(item.id))
    .map((item) => shuffledById.get(item.id) as T);
  if (!result.length) return [...shuffled];
  const known = new Set(result.map((item) => item.id));
  let floor = currentSeriesId ? result.findIndex((item) => item.id === currentSeriesId) + 1 : 0;
  if (floor < 0) floor = 0;
  shuffled.forEach((item, shuffledIndex) => {
    if (known.has(item.id)) return;
    // Shuffled slot: before the next already-placed series after it.
    let insertAt = result.length;
    for (let next = shuffledIndex + 1; next < shuffled.length; next += 1) {
      const placed = result.findIndex((entry) => entry.id === shuffled[next].id);
      if (placed >= 0) {
        insertAt = placed;
        break;
      }
    }
    if (insertAt < floor) insertAt = floor;
    result.splice(insertAt, 0, item);
    known.add(item.id);
    if (insertAt === floor) floor += 1;
  });
  return result;
}
