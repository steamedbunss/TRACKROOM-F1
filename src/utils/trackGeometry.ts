import type { TrackPoint } from "../lib/openf1/project";
import type { PlaceLabelOffset } from "../types/track";

// Cache of circuitId -> SVG path `d` string so we do not re-parse SVGs.
export const pathCache = new Map<string, string>();

// Default vertical offsets for name labels above / below a marker.
export const LABEL_Y_ABOVE = -20;
export const LABEL_Y_BELOW = 28;

// ViewBox size used when deciding if a marker is near the top or bottom edge.
export const LABEL_VIEW_SIZE = 500;

// Pull the first path `d="..."` attribute out of an SVG file string.
export function extractCircuitPath(svgText: string) {
  const match = svgText.match(/\bd="([^"]+)"/);
  return match?.[1] ?? "";
}

/**
 * Continuous path position - lerp between samples instead of snapping.
 */
export function pointAtProgress(points: TrackPoint[], t: number): TrackPoint | null {
  if (!points.length) return null;

  // Keep t inside 0..1 so we never interpolate past the ends.
  const clamped = Math.min(1, Math.max(0, t));
  if (points.length === 1) return points[0];

  // Binary search for the sample segment that brackets clamped t.
  let lo = 0;
  let hi = points.length - 1;

  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (points[mid].t <= clamped) lo = mid;
    else hi = mid;
  }

  const a = points[lo];
  const b = points[hi];
  const span = b.t - a.t;

  // Degenerate segment (duplicate t) - just return the left sample.
  if (span <= 1e-9) return a;

  // Linear interpolation between a and b.
  const u = (clamped - a.t) / span;

  return {
    x: a.x + (b.x - a.x) * u,
    y: a.y + (b.y - a.y) * u,
    t: clamped,
  };
}

/**
 * Prefer labels under the headshot when near the top edge (and above near the bottom).
 */
export function placeLabelSideForY(y: number, viewSize = LABEL_VIEW_SIZE): "above" | "below" {
  if (y < viewSize * 0.2) return "below";
  if (y > viewSize * 0.8) return "above";
  return "above";
}

/**
 * Keep each label on its headshot (overlap allowed); only flip above/below near view edges.
 */
export function resolvePlaceLabelOffsets(
  items: Array<{ id: string; t: number; x: number; y: number }>,
): Map<string, PlaceLabelOffset> {
  const offsets = new Map<string, PlaceLabelOffset>();

  for (const item of items) {
    const side = placeLabelSideForY(item.y);

    offsets.set(item.id, {
      dx: 0,
      dy: 0,
      labelY: side === "below" ? LABEL_Y_BELOW : LABEL_Y_ABOVE,
    });
  }

  return offsets;
}
