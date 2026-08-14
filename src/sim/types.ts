//Vec2 stores a horizontal point in the simulation's X and Z coordinate system
export type Vec2 = { x: number; z: number };

//TrackElevationZone describes a raised or lowered section of the circuit
export type TrackElevationZone = {
  startT: number;
  peakT: number;
  endT: number;
  height: number;
};

//TrackSample stores one measured point along the circuit center line
export type TrackSample = {
  x: number;
  z: number;
  s: number;
  t: number;
  tangentX: number;
  tangentZ: number;
  normalX: number;
  normalY: number; // unused; keep normal in XZ as normalX/normalZ
  normalZ: number;
};

//TrackSegment connects neighboring samples and caches projection values
export type TrackSegment = {
  index: number;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  length: number;
  s0: number;
  s1: number;
  t0: number;
  t1: number;
  tangentX: number;
  tangentZ: number;
  normalX: number;
  normalZ: number;
};

//TrackGate describes a checkpoint line that must be crossed in order
export type TrackGate = {
  index: number;
  s: number;
  t: number;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  tangentX: number;
  tangentZ: number;
  segmentIndex: number;
};

//TrackGameConfig contains circuit-specific physics and layout adjustments
export type TrackGameConfig = {
  circuitId: string;
  direction: 1 | -1;
  /** Logical S/F in already-directed path space (0..1). */
  startT: number;
  halfWidth: number;
  /** Visual curb width outside each asphalt edge. */
  curbWidth?: number;
  spawnOffset?: number;
  cameraZoom?: number;
  metresPerSvgUnit?: number;
  sectorPathT?: [number, number];
  offTrackGraceSec?: number;
  checkpointCount?: number;
  /** Fine-tunes distance-scaled ghost pace after playtesting. Defaults to 1. */
  paceCorrection?: number;
  /** Optional visual elevation profiles in logical lap space. */
  elevationZones?: TrackElevationZone[];
};

//TrackQuery contains the closest track point and the car's lateral distance
export type TrackQuery = {
  pathT: number;
  s: number;
  lateral: number;
  heading: number;
  segmentIndex: number;
  onTrack: boolean;
  x: number;
  z: number;
};

//RacePhase lists the possible states of one flying-lap attempt
export type RacePhase = "countdown" | "armed" | "racing" | "finished" | "invalid";

//HudSnapshot contains the simulation values displayed by the React dashboard
export type HudSnapshot = {
  phase: RacePhase;
  paused: boolean;
  countdown: number | null;
  raceElapsed: number;
  bestMs: number | null;
  gapSeconds: number | null;
  lapInvalid: boolean;
  ghostLabel: string | null;
  ghostRealLapSeconds: number | null;
  ghostAdjustedLapSeconds: number | null;
  ghostCourseScale: number | null;
  ghostPaceCorrection: number | null;
  ghostFinished: boolean;
  finished: boolean;
  finishGapSeconds: number | null;
  speedMps: number;
  minimap: MinimapSnapshot | null;
};

//MinimapSnapshot contains the path and moving points drawn by the minimap
export type MinimapSnapshot = {
  /** Closed track outline in world XZ, already downsampled. */
  path: Array<{ x: number; z: number }>;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  player: { x: number; z: number; heading: number };
  ghost: { x: number; z: number } | null;
};

//GhostSession stores the selected ghost and whether it has finished
export type GhostSession = {
  year: number;
  driverNumber: number;
};

//PaceGhostMode selects even lap timing or individual sector timing
export type PaceGhostMode = "lap" | "sector";

//PaceGhost converts between elapsed time and progress for the ghost car
export type PaceGhost = {
  mode: PaceGhostMode;
  realLapSeconds: number;
  lapSeconds: number;
  timeScale: number;
  label: string;
  color: string;
  progressAt: (raceElapsed: number) => { pathT: number; finished: boolean };
  expectedTimeAt: (pathT: number) => number;
};
