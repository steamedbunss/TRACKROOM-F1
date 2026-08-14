import { extractCircuitPath, pathCache } from "../../utils/trackGeometry";
import type { TrackGameConfig, TrackGate, TrackSample, TrackSegment } from "../types";
import { buildGates } from "./checkpoints";
import { sampleAtPathT, type TrackModelRef } from "./progress";
import {
  buildLogicalSamples,
  dedupeClosedLoop,
  reversePoints,
  sampleSvgPathArcLength,
} from "./sampleArcLength";
import { buildSpatialIndex } from "./spatialIndex";
import { elevationAtPathT } from "./elevation";
import {
  DEFAULT_CHECKPOINT_COUNT,
  DEFAULT_HALF_WIDTH,
  DEFAULT_METRES_PER_SVG,
  DEFAULT_SPAWN_OFFSET,
  resolveTrackConfig,
} from "./TrackGameConfig";

//TrackModel contains the fully sampled circuit used by physics and rendering
export type TrackModel = TrackModelRef & {
  circuitId: string;
  config: TrackGameConfig;
  samples: TrackSample[];
  gates: TrackGate[];
  spawn: { x: number; z: number; heading: number; segmentIndex: number; pathT: number };
};

//loadTrack downloads an SVG path and converts it into a playable circuit model
export async function loadTrack(circuitId: string, svgUrl: string): Promise<TrackModel> {
  //Resolve the circuit settings that control scale and road width
  const config = resolveTrackConfig(circuitId);
  const metres = config.metresPerSvgUnit ?? DEFAULT_METRES_PER_SVG;
  const halfWidth = config.halfWidth ?? DEFAULT_HALF_WIDTH;

  //Reuse an extracted SVG path when the same circuit was already loaded
  let pathD = pathCache.get(svgUrl) ?? "";
  if (!pathD) {
    const res = await fetch(svgUrl);
    if (!res.ok) throw new Error(`Failed to load track SVG: ${svgUrl}`);
    const text = await res.text();
    pathD = extractCircuitPath(text);
    if (!pathD) throw new Error(`No path in SVG: ${svgUrl}`);
    pathCache.set(svgUrl, pathD);
  }

  //Sample the SVG path, remove its duplicate closing point, and apply direction
  let svgPoints = sampleSvgPathArcLength(pathD, 2.2);
  svgPoints = dedupeClosedLoop(svgPoints);
  if (config.direction === -1) svgPoints = reversePoints(svgPoints);

  const samples = buildLogicalSamples(svgPoints, config.startT, metres);
  if (samples.length < 8) throw new Error(`Track sampling failed for ${circuitId}`);

  //Convert logical samples into measured segments and validate total length
  const segments = buildSegments(samples);
  const totalLength = segments[segments.length - 1]?.s1 ?? 0;
  if (totalLength <= 1) throw new Error(`Degenerate track length for ${circuitId}`);

  //Build the search grid and checkpoint gates used by driving physics
  const spatial = buildSpatialIndex(segments, Math.max(8, halfWidth * 2.5));
  const checkpointCount = config.checkpointCount ?? DEFAULT_CHECKPOINT_COUNT;
  const gates = buildGates(segments, totalLength, halfWidth, checkpointCount);

  //Assemble the complete model before calculating its spawn point
  const model: TrackModel = {
    circuitId,
    config,
    samples,
    segments,
    halfWidth,
    totalLength,
    spatial,
    elevationAt: (pathT) => elevationAtPathT(pathT, config.elevationZones),
    gates,
    spawn: { x: 0, z: 0, heading: 0, segmentIndex: 0, pathT: 0 },
  };

  const spawnOffset = config.spawnOffset ?? DEFAULT_SPAWN_OFFSET;
  //Spawn shortly before the start and finish line, where path progress is near one
  const spawnT = Math.max(0, 1 - spawnOffset / totalLength);
  const spawnPose = sampleAtPathT(model, spawnT);
  model.spawn = { ...spawnPose, pathT: spawnT };

  return model;
}

//buildSegments connects neighboring samples and calculates tangent and distance data
function buildSegments(samples: TrackSample[]): TrackSegment[] {
  const segments: TrackSegment[] = [];
  const n = samples.length;
  let sCursor = 0;

  //Connect every point to the next point, including the final closing segment
  for (let i = 0; i < n; i += 1) {
    const a = samples[i];
    const b = samples[(i + 1) % n];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (length < 1e-4) continue;

    let tx = b.x - a.x;
    let tz = b.z - a.z;
    tx /= length;
    tz /= length;
    const nx = -tz;
    const nz = tx;

    const s0 = sCursor;
    const s1 = sCursor + length;
    sCursor = s1;

    segments.push({
      index: segments.length,
      ax: a.x,
      az: a.z,
      bx: b.x,
      bz: b.z,
      length,
      s0,
      s1,
      t0: 0,
      t1: 0,
      tangentX: tx,
      tangentZ: tz,
      normalX: nx,
      normalZ: nz,
    });
  }

  const total = sCursor;
  for (const seg of segments) {
    seg.t0 = seg.s0 / total;
    seg.t1 = seg.s1 / total;
  }

  //Re-index the remaining segments after filtering tiny segments
  segments.forEach((seg, i) => {
    seg.index = i;
  });

  return segments;
}
