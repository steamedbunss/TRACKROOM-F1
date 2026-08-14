import type { TrackGate, TrackSegment } from "../types";

//buildGates spaces checkpoint lines evenly around the full circuit
export function buildGates(
  segments: TrackSegment[],
  totalLength: number,
  halfWidth: number,
  checkpointCount: number,
): TrackGate[] {
  const count = Math.max(4, Math.min(24, Math.floor(checkpointCount)));
  const gateHalf = halfWidth * 1.25; // slightly wider than road
  const gates: TrackGate[] = [];

  //Create each gate perpendicular to the center line at its path position
  for (let i = 0; i < count; i += 1) {
    const t = i / count; // gate 0 at S/F
    const s = t * totalLength;
    const pose = poseAtS(segments, s);
    gates.push({
      index: i,
      s,
      t,
      ax: pose.x - pose.normalX * gateHalf,
      az: pose.z - pose.normalZ * gateHalf,
      bx: pose.x + pose.normalX * gateHalf,
      bz: pose.z + pose.normalZ * gateHalf,
      tangentX: pose.tangentX,
      tangentZ: pose.tangentZ,
      segmentIndex: pose.segmentIndex,
    });
  }

  return gates;
}

//poseAtS finds the track position and direction at a measured distance
function poseAtS(segments: TrackSegment[], s: number) {
  let lo = 0;
  let hi = segments.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (segments[mid].s1 < s) lo = mid + 1;
    else hi = mid;
  }
  const seg = segments[lo] ?? segments[0];
  const span = Math.max(1e-9, seg.s1 - seg.s0);
  const u = Math.min(1, Math.max(0, (s - seg.s0) / span));
  return {
    x: seg.ax + (seg.bx - seg.ax) * u,
    z: seg.az + (seg.bz - seg.az) * u,
    tangentX: seg.tangentX,
    tangentZ: seg.tangentZ,
    normalX: seg.normalX,
    normalZ: seg.normalZ,
    segmentIndex: seg.index,
  };
}

//segmentsIntersect checks whether two line segments touch or cross
export function segmentsIntersect(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  dx: number,
  dz: number,
): boolean {
  const d1x = bx - ax;
  const d1z = bz - az;
  const d2x = dx - cx;
  const d2z = dz - cz;
  const cross = d1x * d2z - d1z * d2x;
  if (Math.abs(cross) < 1e-12) {
    //Treat parallel or collinear lines as no clean checkpoint crossing
    return false;
  }
  const t = ((cx - ax) * d2z - (cz - az) * d2x) / cross;
  const u = ((cx - ax) * d1z - (cz - az) * d1x) / cross;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

//forwardCrossesGate requires both an intersection and forward car movement
export function forwardCrossesGate(
  gate: TrackGate,
  prevX: number,
  prevZ: number,
  currX: number,
  currZ: number,
  velX: number,
  velZ: number,
): boolean {
  if (!segmentsIntersect(prevX, prevZ, currX, currZ, gate.ax, gate.az, gate.bx, gate.bz)) {
    return false;
  }
  const speedDot = velX * gate.tangentX + velZ * gate.tangentZ;
  return speedDot > 0.05;
}
