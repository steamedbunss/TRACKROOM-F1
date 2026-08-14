import type { TrackGameConfig } from "../types";

//These defaults give every unlisted circuit a complete playable configuration
export const DEFAULT_METRES_PER_SVG = 0.55;
export const DEFAULT_HALF_WIDTH = 5.5;
export const DEFAULT_CHECKPOINT_COUNT = 12;
export const DEFAULT_OFF_TRACK_GRACE = 0.65;
export const DEFAULT_SPAWN_OFFSET = 45;
export const DEFAULT_CAMERA_ZOOM = 1;
// Shortened SVG courses retain the full corner count, so pure distance scaling
// is too aggressive for a human-controlled car. Tune per track after playtests.
export const DEFAULT_PACE_CORRECTION = 1.5;

//defaultTrackConfig creates the standard configuration for one circuit id
export function defaultTrackConfig(circuitId: string): TrackGameConfig {
  return {
    circuitId,
    direction: 1,
    startT: 0,
    halfWidth: DEFAULT_HALF_WIDTH,
    spawnOffset: DEFAULT_SPAWN_OFFSET,
    cameraZoom: DEFAULT_CAMERA_ZOOM,
    metresPerSvgUnit: DEFAULT_METRES_PER_SVG,
    offTrackGraceSec: DEFAULT_OFF_TRACK_GRACE,
    checkpointCount: DEFAULT_CHECKPOINT_COUNT,
    paceCorrection: DEFAULT_PACE_CORRECTION,
  };
}

//OVERRIDES contains only values that differ from the standard configuration
const OVERRIDES: Record<string, Partial<TrackGameConfig>> = {
  japan: {
    direction: 1,
    startT: 0,
    // Suzuka's compact SVG needs more world separation between its nearby
    // esses and hairpins; keep it arcade-short while preventing ribbon overlap.
    metresPerSvgUnit: 1,
    halfWidth: 4.2,
    // Suzuka is a figure eight. Raise the later branch over the early-lap branch.
    elevationZones: [{ startT: 0.35, peakT: 0.4285, endT: 0.51, height: 8 }],
  },
  china: {
    // Give Shanghai's opening spiral enough radius for the visual road ribbon.
    metresPerSvgUnit: 0.95,
    halfWidth: 3.8,
    curbWidth: 0.4,
  },
  canada: {
    metresPerSvgUnit: 0.92,
    halfWidth: 4,
    curbWidth: 0.4,
  },
  miami: {
    metresPerSvgUnit: 1.35,
    halfWidth: 3.2,
    curbWidth: 0.35,
  },
  austria: {
    direction: 1,
    startT: 0.02,
    halfWidth: 5.8,
    spawnOffset: 50,
    metresPerSvgUnit: 0.58,
    cameraZoom: 1,
    // Approximate sector splits for pace ghosts (logical lap space).
    sectorPathT: [0.34, 0.68],
  },
  monaco: {
    direction: 1,
    startT: 0.0,
    halfWidth: 3.6,
    curbWidth: 0.4,
    spawnOffset: 35,
    metresPerSvgUnit: 0.85,
    cameraZoom: 0.85,
    sectorPathT: [0.33, 0.7],
  },
  spain: {
    metresPerSvgUnit: 1.35,
    halfWidth: 3,
    curbWidth: 0.3,
  },
  singapore: {
    metresPerSvgUnit: 0.95,
    halfWidth: 3.4,
    curbWidth: 0.35,
  },
  "united-states": {
    metresPerSvgUnit: 0.73,
    halfWidth: 3.5,
    curbWidth: 0.35,
  },
  netherlands: {
    metresPerSvgUnit: 0.65,
    halfWidth: 3.5,
    curbWidth: 0.35,
  },
  "sao-paulo": {
    metresPerSvgUnit: 0.59,
    halfWidth: 3.4,
    curbWidth: 0.35,
  },
  "abu-dhabi": {
    metresPerSvgUnit: 0.58,
    halfWidth: 3.7,
    curbWidth: 0.35,
  },
  azerbaijan: {
    halfWidth: 4.8,
    curbWidth: 0.4,
  },
  mexico: {
    halfWidth: 4.8,
    curbWidth: 0.4,
  },
  belgium: {
    direction: 1,
    startT: 0.0,
    halfWidth: 6.2,
    spawnOffset: 55,
    metresPerSvgUnit: 0.72,
    cameraZoom: 1.15,
    sectorPathT: [0.32, 0.66],
  },
  "great-britain": {
    direction: 1,
    startT: 0.0,
    halfWidth: 6.0,
    spawnOffset: 50,
    metresPerSvgUnit: 0.65,
    cameraZoom: 1.05,
    sectorPathT: [0.33, 0.67],
  },
};

//resolveTrackConfig combines the defaults with any matching circuit overrides
export function resolveTrackConfig(circuitId: string): TrackGameConfig {
  const base = defaultTrackConfig(circuitId);
  const override = OVERRIDES[circuitId];
  return override ? { ...base, ...override, circuitId } : base;
}
