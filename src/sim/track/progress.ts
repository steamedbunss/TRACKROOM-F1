import type { TrackQuery, TrackSegment } from "../types";
import { querySegmentCandidates, type SpatialIndex } from "./spatialIndex";

//TrackModelRef contains the minimum circuit data needed for position queries
export type TrackModelRef = {
  segments: TrackSegment[];
  halfWidth: number;
  totalLength: number;
  spatial: SpatialIndex;
  elevationAt: (pathT: number) => number;
};

//projectToSegment finds the closest point from a world position to one segment
function projectToSegment(seg: TrackSegment, x: number, z: number) {
  const abx = seg.bx - seg.ax;
  const abz = seg.bz - seg.az;
  const lenSq = abx * abx + abz * abz;
  let u = 0;
  if (lenSq > 1e-12) {
    u = ((x - seg.ax) * abx + (z - seg.az) * abz) / lenSq;
  }
  const clamped = Math.min(1, Math.max(0, u));
  const px = seg.ax + abx * clamped;
  const pz = seg.az + abz * clamped;
  const dx = x - px;
  const dz = z - pz;
  const dist = Math.hypot(dx, dz);
  const lateral = dx * seg.normalX + dz * seg.normalZ;
  const s = seg.s0 + (seg.s1 - seg.s0) * clamped;
  const pathT = seg.t0 + (seg.t1 - seg.t0) * clamped;
  return { u: clamped, px, pz, dist, lateral, s, pathT, heading: Math.atan2(seg.tangentX, seg.tangentZ) };
}

//bestInCandidates chooses the closest projection from a list of segment indexes
function bestInCandidates(
  track: TrackModelRef,
  x: number,
  z: number,
  candidates: number[],
): TrackQuery | null {
  let best: TrackQuery | null = null;
  let bestDist = Infinity;

  for (const idx of candidates) {
    const seg = track.segments[idx];
    if (!seg) continue;
    const proj = projectToSegment(seg, x, z);
    if (proj.dist < bestDist) {
      bestDist = proj.dist;
      best = {
        pathT: proj.pathT,
        s: proj.s,
        lateral: proj.lateral,
        heading: proj.heading,
        segmentIndex: seg.index,
        onTrack: Math.abs(proj.lateral) <= track.halfWidth,
        x: proj.px,
        z: proj.pz,
      };
    }
  }

  return best;
}

//queryTrack finds the closest track position while favoring nearby segments
//A broad spatial search is used only when the car needs recovery
export function queryTrack(
  track: TrackModelRef,
  x: number,
  z: number,
  prevSegmentIndex: number,
  opts?: { recover?: boolean; window?: number },
): TrackQuery {
  const n = track.segments.length;
  if (!n) {
    return { pathT: 0, s: 0, lateral: 0, heading: 0, segmentIndex: 0, onTrack: false, x, z };
  }

  const window = opts?.window ?? 14;
  const recover = opts?.recover ?? false;

  //Search around the previous segment first to avoid jumping across nearby bends
  if (!recover) {
    const candidates: number[] = [];
    for (let d = -window; d <= window; d += 1) {
      candidates.push((((prevSegmentIndex + d) % n) + n) % n);
    }
    const local = bestInCandidates(track, x, z, candidates);
    if (local && Math.abs(local.lateral) < track.halfWidth * 4) {
      return local;
    }
  }

  //Use the broad spatial index for recovery, then fall back to all segments
  let candidates = querySegmentCandidates(track.spatial, x, z, 2);
  if (!candidates.length) {
    candidates = track.segments.map((s) => s.index);
  }
  const broad = bestInCandidates(track, x, z, candidates);
  if (broad) return broad;

  //Return an absolute fallback even when the track data is incomplete
  return (
    bestInCandidates(
      track,
      x,
      z,
      track.segments.map((s) => s.index),
    ) ?? { pathT: 0, s: 0, lateral: 0, heading: 0, segmentIndex: 0, onTrack: false, x, z }
  );
}

//sampleAtPathT converts normalized lap progress into a world position and heading
export function sampleAtPathT(track: TrackModelRef, pathT: number): { x: number; y: number; z: number; heading: number; segmentIndex: number } {
  const t = Math.min(1, Math.max(0, pathT));
  const targetS = t * track.totalLength;
  const segs = track.segments;
  if (!segs.length) return { x: 0, y: 0, z: 0, heading: 0, segmentIndex: 0 };

  //Use binary search to find the segment containing the requested distance
  let lo = 0;
  let hi = segs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (segs[mid].s1 < targetS) lo = mid + 1;
    else hi = mid;
  }
  const seg = segs[lo];
  const span = Math.max(1e-9, seg.s1 - seg.s0);
  const u = Math.min(1, Math.max(0, (targetS - seg.s0) / span));
  return {
    x: seg.ax + (seg.bx - seg.ax) * u,
    y: track.elevationAt(t),
    z: seg.az + (seg.bz - seg.az) * u,
    heading: Math.atan2(seg.tangentX, seg.tangentZ),
    segmentIndex: seg.index,
  };
}
