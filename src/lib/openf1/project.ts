import type { OpenF1Location, SectorFilter } from "./client";

// One sampled point on an SVG circuit path (t is normalized 0..1 progress).
export type TrackPoint = { x: number; y: number; t: number };

/**
 * Densely sample an SVG path into normalized progress points (t = 0..1).
 */
export function samplePath(pathD: string, samples = 240): TrackPoint[] {
  // SSR / empty path: nothing to sample.
  if (typeof document === "undefined" || !pathD) return [];

  // Build a temporary SVG path element so we can use getTotalLength / getPointAtLength.
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", pathD);

  const length = path.getTotalLength();
  if (!Number.isFinite(length) || length <= 0) return [];

  const points: TrackPoint[] = [];

  for (let i = 0; i <= samples; i += 1) {
    const t = i / samples;
    const point = path.getPointAtLength(length * t);
    points.push({ x: point.x, y: point.y, t });
  }

  return points;
}

// Axis-aligned bounding box helper.
type BBox = { minX: number; maxX: number; minY: number; maxY: number };

// Compute the world-space bbox of OpenF1 location samples.
function locationBBox(locations: OpenF1Location[]): BBox | null {
  if (!locations.length) return null;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const point of locations) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;

    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }

  // Reject degenerate boxes (all points identical or invalid).
  if (!Number.isFinite(minX) || maxX - minX < 1 || maxY - minY < 1) return null;

  return { minX, maxX, minY, maxY };
}

// Compute the SVG-space bbox of sampled path points.
function pathBBox(points: TrackPoint[]): BBox | null {
  if (!points.length) return null;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const point of points) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }

  return { minX, maxX, minY, maxY };
}

/**
 * Map OpenF1 x/y into SVG space and snap onto the circuit path.
 */
export function projectLocationToPath(
  location: OpenF1Location,
  locations: OpenF1Location[],
  pathPoints: TrackPoint[],
  sector: SectorFilter = "all",
): TrackPoint | null {
  if (!pathPoints.length) return null;

  const world = locationBBox(locations);
  const pathBox = pathBBox(pathPoints);
  if (!world || !pathBox) return null;

  // Normalize the location into 0..1 within the telemetry bbox.
  const nx = (location.x - world.minX) / (world.maxX - world.minX);
  const ny = (location.y - world.minY) / (world.maxY - world.minY);

  // OpenF1 Y often opposite SVG; flip for better alignment.
  const svgX = pathBox.minX + nx * (pathBox.maxX - pathBox.minX);
  const svgY = pathBox.maxY - ny * (pathBox.maxY - pathBox.minY);

  // Find the closest sampled path point (optionally restricted to one sector).
  let best = pathPoints[0];
  let bestDist = Infinity;

  for (const point of pathPoints) {
    if (sector === 1 && point.t > 1 / 3) continue;
    if (sector === 2 && (point.t < 1 / 3 || point.t > 2 / 3)) continue;
    if (sector === 3 && point.t < 2 / 3) continue;

    const dx = point.x - svgX;
    const dy = point.y - svgY;
    const dist = dx * dx + dy * dy;

    if (dist < bestDist) {
      bestDist = dist;
      best = point;
    }
  }

  // If a sector filter found nothing usable, retry against the full lap.
  if (sector !== "all" && !Number.isFinite(bestDist)) {
    return projectLocationToPath(location, locations, pathPoints, "all");
  }

  return best;
}

// Return the [start, end] progress range for a sector filter.
export function sectorProgressRange(sector: SectorFilter): [number, number] {
  if (sector === 1) return [0, 1 / 3];
  if (sector === 2) return [1 / 3, 2 / 3];
  if (sector === 3) return [2 / 3, 1];
  return [0, 1];
}
