import { useEffect, useEffectEvent, useRef } from "react";

// Typical MX Master ratchet notch on Windows Chrome (~100px).
// We use this as the baseline "one click" of wheel travel.
export const VIEWPOINT_NOTCH_PX = 100;

// Free-spin / pixel travel equal to ~3 notches.
// Reaching this much scroll distance should snap to the next section.
export const VIEWPOINT_SNAP_THRESHOLD_PX = VIEWPOINT_NOTCH_PX * 3;

// Treat a wheel pulse this large as one ratchet notch.
const NOTCH_EVENT_PX = 50;

// How many distinct notches must accumulate before we snap.
const NOTCHES_TO_SNAP = 3;

// Allow slow ratchet clicks without wiping the gesture.
// If the user pauses longer than this, we reset the accumulators.
const IDLE_RESET_MS = 1600;

// After a snap, ignore further wheel input for this long so we do not double-snap.
const SNAP_LOCK_MS = 900;

// Convert the browser's wheel delta into approximate pixels.
// Different devices report lines or pages instead of raw pixels.
function normalizeWheelDelta(event: WheelEvent): number {
  let dy = event.deltaY;

  // deltaMode 1 means "lines" - multiply to get a rough pixel value.
  if (event.deltaMode === 1) dy *= 16;

  // deltaMode 2 means "pages" - scale by the viewport height.
  if (event.deltaMode === 2) dy *= window.innerHeight;

  return dy;
}

// Some UI (inputs, customizer panels) should keep native scrolling.
// Return true when the wheel target is one of those exempt areas.
function isScrollExemptTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;

  return Boolean(
    target.closest(
      "input, textarea, select, [contenteditable='true'], .teams-customizer-panel, [data-allow-scroll='true']",
    ),
  );
}

// Read the current document scroll position in a cross-browser way.
function scrollRootTop(): number {
  return window.scrollY || document.documentElement.scrollTop || 0;
}

// Leave room for the fixed top bar so section tops are not hidden under it.
const TOPBAR_OFFSET_PX = 88;

// Compute the absolute scrollY that places a section under the top bar.
function sectionScrollTop(el: HTMLElement): number {
  return el.getBoundingClientRect().top + scrollRootTop() - TOPBAR_OFFSET_PX;
}

// Options the hook needs: which sections to snap between, and how to report the active index.
export type UseViewpointSnapOptions = {
  sectionSelector: string;
  activeIndex: number;
  onIndexChange: (index: number) => void;
  thresholdPx?: number;
  enabled?: boolean;
};

/**
 * Snap after ~3 ratchet notches (or equal free-spin travel).
 * Lock uses a timestamp so a cleared timer can never leave scrolling permanently dead.
 */
export function useViewpointSnap({
  sectionSelector,
  activeIndex,
  onIndexChange,
  thresholdPx = VIEWPOINT_SNAP_THRESHOLD_PX,
  enabled = true,
}: UseViewpointSnapOptions) {
  // Keep the latest active index in a ref so wheel handlers always see fresh data
  // without re-binding listeners on every render.
  const activeIndexRef = useRef(activeIndex);

  // Accumulated wheel distance for the current gesture.
  const accumRef = useRef(0);

  // Count of large wheel pulses (notches) in the current gesture.
  const notchesRef = useRef(0);

  // Timestamp until which wheel/keyboard snapping is locked.
  const lockUntilRef = useRef(0);

  // Timer that clears the gesture if the user stops scrolling for a while.
  const idleTimerRef = useRef<number | null>(null);

  // Mirror the activeIndex prop into the ref whenever React updates it.
  useEffect(() => {
    activeIndexRef.current = activeIndex;
  }, [activeIndex]);

  // useEffectEvent keeps a stable function that always reads the latest selector.
  const getSections = useEffectEvent(() =>
    Array.from(document.querySelectorAll<HTMLElement>(sectionSelector)),
  );

  // True while we are inside the post-snap lock window.
  const isLocked = () => performance.now() < lockUntilRef.current;

  // Scroll smoothly (or instantly) to a section index and update the parent.
  const snapTo = useEffectEvent((index: number) => {
    const sections = getSections();
    if (!sections.length) return;

    // Clamp the index so we never go past the first or last section.
    const next = Math.max(0, Math.min(sections.length - 1, index));
    const el = sections[next];
    if (!el) return;

    // Already on this section - do not re-lock the wheel if we are already aligned.
    if (next === activeIndexRef.current) {
      const distance = Math.abs(el.getBoundingClientRect().top);

      if (distance < 8) {
        accumRef.current = 0;
        notchesRef.current = 0;
        return;
      }
    }

    // Reset gesture trackers before starting the snap animation.
    accumRef.current = 0;
    notchesRef.current = 0;
    onIndexChange(next);

    // Respect reduced-motion preferences with a near-instant scroll and short lock.
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    lockUntilRef.current = performance.now() + (reduceMotion ? 50 : SNAP_LOCK_MS);

    const top = sectionScrollTop(el);
    window.scrollTo({
      top: Math.max(0, top),
      behavior: reduceMotion ? "auto" : "smooth",
    });
  });

  // Keep the active index in sync when the user scrolls by other means
  // (scrollbar drag, touch, programmatic scroll outside this hook).
  useEffect(() => {
    if (!enabled) return;

    // Find the section whose top edge is closest to the viewport top.
    const syncFromScroll = () => {
      if (isLocked()) return;

      const sections = getSections();
      if (!sections.length) return;

      let bestIndex = 0;
      let bestDistance = Number.POSITIVE_INFINITY;

      for (let i = 0; i < sections.length; i += 1) {
        const distance = Math.abs(sections[i]!.getBoundingClientRect().top);

        if (distance < bestDistance) {
          bestDistance = distance;
          bestIndex = i;
        }
      }

      if (bestIndex !== activeIndexRef.current) {
        onIndexChange(bestIndex);
      }
    };

    // Throttle scroll sync to once per animation frame for performance.
    let frame = 0;

    const onScroll = () => {
      if (frame) return;

      frame = window.requestAnimationFrame(() => {
        frame = 0;
        syncFromScroll();
      });
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    syncFromScroll();

    // Clean up the listener and any pending animation frame on unmount.
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [enabled, getSections, onIndexChange]);

  // Handle wheel notches and keyboard navigation for snapping between sections.
  useEffect(() => {
    if (!enabled) return;

    // Cancel any pending idle-reset timer.
    const clearIdle = () => {
      if (idleTimerRef.current != null) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
    };

    // After a pause, wipe the gesture so slow leftover notches do not snap later.
    const armIdleReset = () => {
      clearIdle();
      idleTimerRef.current = window.setTimeout(() => {
        accumRef.current = 0;
        notchesRef.current = 0;
        idleTimerRef.current = null;
      }, IDLE_RESET_MS);
    };

    // Zero out both accumulators when direction reverses or we decide to snap.
    const resetGesture = () => {
      accumRef.current = 0;
      notchesRef.current = 0;
    };

    // Main wheel handler: accumulate travel and snap when the threshold is met.
    const onWheel = (event: WheelEvent) => {
      // Let form fields and scrollable panels keep their native behavior.
      if (isScrollExemptTarget(event.target)) return;

      // Ctrl+wheel is usually browser zoom - do not intercept it.
      if (event.ctrlKey) return;

      // Self-healing lock: only blocks while the timestamp is still in the future.
      if (isLocked()) {
        event.preventDefault();
        return;
      }

      const delta = normalizeWheelDelta(event);
      if (delta === 0) return;

      // If the user reverses scroll direction mid-gesture, start fresh.
      if (accumRef.current !== 0 && Math.sign(accumRef.current) !== Math.sign(delta)) {
        resetGesture();
      }

      // Add this pulse to the running totals.
      accumRef.current += delta;

      if (Math.abs(delta) >= NOTCH_EVENT_PX) {
        notchesRef.current += 1;
      }

      armIdleReset();

      // Snap when we have enough notches OR enough free-spin pixel travel.
      const shouldSnap =
        notchesRef.current >= NOTCHES_TO_SNAP || Math.abs(accumRef.current) >= thresholdPx;

      if (!shouldSnap) {
        // Native scroll still works between notches.
        return;
      }

      // Threshold reached - take over scrolling and jump to the next section.
      event.preventDefault();
      const direction = accumRef.current > 0 || delta > 0 ? 1 : -1;
      snapTo(activeIndexRef.current + direction);
    };

    // Keyboard shortcuts mirror common page-up / page-down navigation.
    const onKeyDown = (event: KeyboardEvent) => {
      if (isScrollExemptTarget(event.target)) return;
      if (isLocked()) return;

      const key = event.key;

      if (key === "ArrowDown" || key === "PageDown" || key === " ") {
        event.preventDefault();
        snapTo(activeIndexRef.current + 1);
      } else if (key === "ArrowUp" || key === "PageUp") {
        event.preventDefault();
        snapTo(activeIndexRef.current - 1);
      } else if (key === "Home") {
        event.preventDefault();
        snapTo(0);
      } else if (key === "End") {
        event.preventDefault();
        snapTo(getSections().length - 1);
      }
    };

    // passive: false so we can call preventDefault once we decide to snap.
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKeyDown);

    return () => {
      clearIdle();

      // Never leave a sticky boolean lock behind after effect teardown.
      lockUntilRef.current = 0;

      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [enabled, thresholdPx, snapTo, getSections]);
}
