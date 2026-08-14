import { useCallback, useEffect, useRef, useState } from "react";
import "./LineSidebar.css";

// How proximity fades with distance from the pointer.
type Falloff = "linear" | "smooth" | "sharp";

// Public props for the vertical line sidebar used as section navigation.
export type LineSidebarProps = {
  items?: string[];
  accentColor?: string;
  textColor?: string;
  markerColor?: string;
  showIndex?: boolean;
  showMarker?: boolean;
  proximityRadius?: number;
  maxShift?: number;
  falloff?: Falloff;
  markerLength?: number;
  markerGap?: number;
  tickScale?: number;
  scaleTick?: boolean;
  itemGap?: number;
  fontSize?: number;
  smoothing?: number;
  defaultActive?: number | null;
  activeIndex?: number | null;
  onItemClick?: (index: number, label: string) => void;
  className?: string;
};

// Placeholder labels used when the parent does not pass custom items.
const DEFAULT_ITEMS = [
  "Overview",
  "Components",
  "Animations",
  "Backgrounds",
  "Showcase",
  "Playground",
  "Templates",
  "Changelog",
];

// Map falloff names to easing functions that turn distance into a 0..1 effect strength.
const FALLOFF_CURVES: Record<Falloff, (progress: number) => number> = {
  linear: (progress) => progress,
  smooth: (progress) => progress * progress * (3 - 2 * progress),
  sharp: (progress) => progress * progress * progress,
};

export default function LineSidebar({
  items = DEFAULT_ITEMS,
  accentColor = "#A855F7",
  textColor = "#c4c4c4",
  markerColor = "#6c6c6c",
  showIndex = true,
  showMarker = true,
  proximityRadius = 100,
  maxShift = 30,
  falloff = "smooth",
  markerLength = 60,
  markerGap = 0,
  tickScale = 0.5,
  scaleTick = true,
  itemGap = 20,
  fontSize = 1.1,
  smoothing = 100,
  defaultActive = null,
  activeIndex,
  onItemClick,
  className = "",
}: LineSidebarProps) {
  // Refs used by the pointer / animation loop (updated outside React renders).
  const listRef = useRef<HTMLUListElement | null>(null);
  const itemRefs = useRef<Array<HTMLLIElement | null>>([]);
  const targetsRef = useRef<number[]>([]);
  const currentRef = useRef<number[]>([]);
  const rafRef = useRef<number | null>(null);
  const lastRef = useRef(0);
  const activeRef = useRef<number | null>(defaultActive);
  const smoothingRef = useRef(smoothing);

  // Internal selection when the parent does not control activeIndex.
  const [internalActiveIndex, setInternalActiveIndex] = useState<number | null>(defaultActive);

  // Prefer the controlled prop when provided; otherwise use local state.
  const effectiveActiveIndex = activeIndex !== undefined ? activeIndex : internalActiveIndex;

  // Keep refs in sync so the animation loop always sees the latest values.
  activeRef.current = effectiveActiveIndex;
  smoothingRef.current = smoothing;

  // One animation-frame step: ease each item's --effect CSS variable toward its target.
  const runFrame = useCallback((now: number) => {
    // Cap dt so a long pause does not jump the easing too far in one frame.
    const dt = Math.min((now - lastRef.current) / 1000, 0.05);
    lastRef.current = now;

    // Convert the smoothing prop (ms) into an exponential time constant.
    const tau = Math.max(smoothingRef.current, 1) / 1000;
    const easing = 1 - Math.exp(-dt / tau);
    let moving = false;

    itemRefs.current.forEach((element, index) => {
      if (!element) return;

      // Active items always want full effect (1), even if the pointer is far away.
      const target = Math.max(targetsRef.current[index] || 0, activeRef.current === index ? 1 : 0);
      const current = currentRef.current[index] || 0;
      const next = current + (target - current) * easing;

      // Snap to the exact target once we are close enough to avoid endless micro-updates.
      const settled = Math.abs(target - next) < 0.0015;
      const value = settled ? target : next;

      currentRef.current[index] = value;
      element.style.setProperty("--effect", value.toFixed(4));

      if (!settled) moving = true;
    });

    // Keep looping only while something is still animating.
    rafRef.current = moving ? requestAnimationFrame(runFrame) : null;
  }, []);

  // Kick off (or restart) the requestAnimationFrame loop.
  const startLoop = useCallback(() => {
    if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    lastRef.current = performance.now();
    rafRef.current = requestAnimationFrame(runFrame);
  }, [runFrame]);

  // As the pointer moves, set each item's proximity target based on distance.
  const handlePointerMove = useCallback(
    (event: React.PointerEvent<HTMLUListElement>) => {
      const list = listRef.current;
      if (!list) return;

      const rect = list.getBoundingClientRect();
      const pointerY = event.clientY - rect.top;
      const curve = FALLOFF_CURVES[falloff] ?? FALLOFF_CURVES.linear;

      itemRefs.current.forEach((element, index) => {
        if (!element) return;

        // Distance from the pointer to the vertical center of this list item.
        const center = element.offsetTop + element.offsetHeight / 2;
        const distance = Math.abs(pointerY - center);

        // Convert distance into a 0..1 strength, then apply the chosen falloff curve.
        targetsRef.current[index] = curve(Math.max(0, 1 - distance / proximityRadius));
      });

      startLoop();
    },
    [falloff, proximityRadius, startLoop],
  );

  // When the pointer leaves, fade every proximity target back to zero.
  const handlePointerLeave = useCallback(() => {
    targetsRef.current = targetsRef.current.map(() => 0);
    startLoop();
  }, [startLoop]);

  // Clicking an item updates local selection and notifies the parent.
  const handleClick = useCallback(
    (index: number, label: string) => {
      setInternalActiveIndex(index);
      onItemClick?.(index, label);
    },
    [onItemClick],
  );

  // Re-run the loop whenever the active index changes so the highlight eases in.
  useEffect(() => {
    startLoop();
  }, [effectiveActiveIndex, startLoop]);

  // Cancel any leftover animation frame when the component unmounts.
  useEffect(() => {
    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
  }, []);

  // Render the nav list and push styling knobs through CSS custom properties.
  return (
    <nav
      className={`line-sidebar${showMarker ? " line-sidebar--markers" : ""}${scaleTick ? " line-sidebar--scale-tick" : ""}${className ? ` ${className}` : ""}`}
      style={{
        "--accent-color": accentColor,
        "--text-color": textColor,
        "--marker-color": markerColor,
        "--marker-length": `${markerLength}px`,
        "--marker-gap": `${markerGap}px`,
        "--tick-scale": tickScale,
        "--max-shift": `${maxShift}px`,
        "--item-gap": `${itemGap}px`,
        "--font-size": `${fontSize}rem`,
        "--smoothing": `${smoothing}ms`,
      } as React.CSSProperties}
      aria-label="Team viewpoints"
    >
      <ul
        ref={listRef}
        className="line-sidebar__list"
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
      >
        {items.map((label, index) => (
          <li
            key={`${label}-${index}`}
            ref={(element) => {
              itemRefs.current[index] = element;
            }}
            className="line-sidebar__item"
            aria-current={effectiveActiveIndex === index ? "true" : undefined}
            onClick={() => handleClick(index, label)}
          >
            {/* Optional tick mark drawn via CSS using --effect. */}
            {showMarker ? <span className="line-sidebar__marker" aria-hidden="true" /> : null}

            <span className="line-sidebar__label">
              {showIndex ? (
                <span className="line-sidebar__index">{String(index + 1).padStart(2, "0")}</span>
              ) : null}

              <span className="line-sidebar__text">{label}</span>
            </span>
          </li>
        ))}
      </ul>
    </nav>
  );
}
