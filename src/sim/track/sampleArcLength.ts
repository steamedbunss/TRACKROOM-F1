import type { TrackSample } from "../types";

/** Sample an SVG path at approximately equal arc-length steps (SVG units). */
export function sampleSvgPathArcLength(pathD: string, spacingSvg = 2.5): { x: number; y: number }[] {
  if (typeof document === "undefined" || !pathD) return [];

  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", pathD);

  const length = path.getTotalLength();
  if (!Number.isFinite(length) || length <= 0) return [];

  const count = Math.max(32, Math.ceil(length / spacingSvg));
  const points: { x: number; y: number }[] = [];

  for (let i = 0; i <= count; i += 1) {
    const p = path.getPointAtLength((length * i) / count);
    points.push({ x: p.x, y: p.y });
  }

  return points;
}

/** Drop a duplicate closing sample if the path already returns to the start. */
export function dedupeClosedLoop(points: { x: number; y: number }[], eps = 0.35): { x: number; y: number }[] {
  if (points.length < 3) return points;
  const first = points[0];
  const last = points[points.length - 1];
  const dx = first.x - last.x;
  const dy = first.y - last.y;
  if (dx * dx + dy * dy <= eps * eps) {
    return points.slice(0, -1);
  }
  return points;
}

//reversePoints changes the driving direction without mutating the original array
export function reversePoints<T>(points: T[]): T[] {
  return [...points].reverse();
}

/**
 * Convert directed SVG samples to world XZ metres, remap so logical t=0 is startT,
 * then explicitly close the loop.
 */
export function buildLogicalSamples(
  directedSvg: { x: number; y: number }[],
  startT: number,
  metresPerSvgUnit: number,
): TrackSample[] {
  if (directedSvg.length < 3) return [];

  // Cumulative length in SVG units along directed path.
  const svgLens: number[] = [0];
  let totalSvg = 0;
  for (let i = 1; i < directedSvg.length; i += 1) {
    const a = directedSvg[i - 1];
    const b = directedSvg[i];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    totalSvg += seg;
    svgLens.push(totalSvg);
  }
  // Close length for startT rotation.
  const first = directedSvg[0];
  const last = directedSvg[directedSvg.length - 1];
  const closeSvg = Math.hypot(first.x - last.x, first.y - last.y);
  const loopSvg = totalSvg + closeSvg;
  if (loopSvg <= 1e-6) return [];

  const startU = ((startT % 1) + 1) % 1;
  const startDist = startU * loopSvg;

  // Find index/frac at startDist along open polyline + close edge.
  const rotated = rotateOpenPolyline(directedSvg, svgLens, totalSvg, closeSvg, startDist);

  // World convert + center.
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const world = rotated.map((p) => {
    const x = p.x * metresPerSvgUnit;
    const z = p.y * metresPerSvgUnit;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
    return { x, z };
  });

  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  for (const p of world) {
    p.x -= cx;
    p.z -= cz;
  }

  // Build samples with s/t; explicitly close by repeating first at end for segment build,
  // but store unique points for ribbon (we'll add closure in segment builder).
  const samples: TrackSample[] = [];
  let s = 0;
  for (let i = 0; i < world.length; i += 1) {
    if (i > 0) {
      s += Math.hypot(world[i].x - world[i - 1].x, world[i].z - world[i - 1].z);
    }
    samples.push({
      x: world[i].x,
      z: world[i].z,
      s,
      t: 0,
      tangentX: 1,
      tangentZ: 0,
      normalX: 0,
      normalY: 0,
      normalZ: 1,
    });
  }

  // Closing segment length.
  const closeLen = Math.hypot(world[0].x - world[world.length - 1].x, world[0].z - world[world.length - 1].z);
  const total = s + closeLen;
  if (total <= 1e-6) return [];

  for (const sample of samples) {
    sample.t = sample.s / total;
  }

  // Tangents / normals (from point to next, last uses close to first).
  for (let i = 0; i < samples.length; i += 1) {
    const a = samples[i];
    const b = samples[(i + 1) % samples.length];
    let tx = b.x - a.x;
    let tz = b.z - a.z;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    a.tangentX = tx;
    a.tangentZ = tz;
    // Left normal in XZ (Y-up): (-tz, tx)
    a.normalX = -tz;
    a.normalZ = tx;
  }

  // Average normals with neighbors and clamp spike length conceptually by re-normalizing.
  const averaged = samples.map((sample, i) => {
    const prev = samples[(i - 1 + samples.length) % samples.length];
    const next = samples[(i + 1) % samples.length];
    let nx = prev.normalX + sample.normalX + next.normalX;
    let nz = prev.normalZ + sample.normalZ + next.normalZ;
    const nLen = Math.hypot(nx, nz) || 1;
    nx /= nLen;
    nz /= nLen;
    // Limit how much normal can flip vs tangent-derived normal (anti-spike).
    const dot = nx * sample.normalX + nz * sample.normalZ;
    if (dot < 0.25) {
      nx = sample.normalX;
      nz = sample.normalZ;
    }
    return { ...sample, normalX: nx, normalZ: nz };
  });

  return averaged;
}

//rotateOpenPolyline makes the configured start position the first path point
function rotateOpenPolyline(
  points: { x: number; y: number }[],
  svgLens: number[],
  totalSvg: number,
  closeSvg: number,
  startDist: number,
): { x: number; y: number }[] {
  const loop = totalSvg + closeSvg;
  const d = ((startDist % loop) + loop) % loop;

  // Point at distance d along open path or closing edge.
  let startPoint: { x: number; y: number };
  let startIndexAfter: number;

  if (d <= totalSvg) {
    // Along open polyline.
    let i = 0;
    while (i < svgLens.length - 1 && svgLens[i + 1] < d) i += 1;
    const s0 = svgLens[i];
    const s1 = svgLens[Math.min(i + 1, svgLens.length - 1)];
    const span = Math.max(1e-9, s1 - s0);
    const u = (d - s0) / span;
    const a = points[i];
    const b = points[Math.min(i + 1, points.length - 1)];
    startPoint = { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
    startIndexAfter = Math.min(i + 1, points.length - 1);
    if (u < 1e-6) startIndexAfter = i;
  } else {
    // On closing edge from last → first.
    const u = (d - totalSvg) / Math.max(1e-9, closeSvg);
    const a = points[points.length - 1];
    const b = points[0];
    startPoint = { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
    startIndexAfter = 0;
  }

  const out: { x: number; y: number }[] = [startPoint];
  for (let k = 0; k < points.length; k += 1) {
    const idx = (startIndexAfter + k) % points.length;
    const p = points[idx];
    const prev = out[out.length - 1];
    if (Math.hypot(p.x - prev.x, p.y - prev.y) > 0.05) out.push({ x: p.x, y: p.y });
  }
  return out;
}
