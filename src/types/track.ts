// Track hub can show fastest-lap ranking or race-lap scrubbing.
export type TrackViewMode = "fastest" | "raceLaps";

// Marker drawn on the circuit map for one driver.
export type DriverMarker = {
  id: string;
  name: string;
  color: string;
  lapSeconds: number;
  place: number;
  headshot?: string | null;
  initials: string;

  /** When set, marker is parked on the path (race-lap scrub) instead of looping. */
  pathT?: number;

  /** Playback: position updated imperatively each frame (not via React). */
  liveMotion?: boolean;

  gapLabel?: string;
};

// Per-driver inputs for race-lap playback along the SVG path.
export type RaceMotionDriver = {
  id: string;
  startT: number;
  lapDuration: number;
};

// Shared playback clock plus each driver's start offset / lap duration.
export type RaceMotion = {
  elapsedRef: { current: number };
  drivers: RaceMotionDriver[];
};

// Pixel offsets for a name label relative to its headshot marker.
export type PlaceLabelOffset = { dx: number; dy: number; labelY: number };

// Selected-driver detail panel model (timing + identity).
export type SelectedDriverView = {
  id: string;
  name: string;
  short: string;
  number: number;
  color: string;
  openf1Number: number | null;
  speed: number | null;
  sectorMs: number | null;
  lapMs: number | null;
  /** Absolute place in the full fastest pack (not among selected-only). */
  place: number | null;
  hasTelemetry: boolean;
  headshot?: string | null;
  initials: string;
};

// Loading lifecycle for telemetry-backed track features.
export type TelemetryStatus = "idle" | "loading" | "ready" | "error";
