import { enqueueOpenF1 } from "./rateLimit";

// Proxied OpenF1 base path (Vite / Netlify rewrite to the real API).
const API_BASE = "/api/openf1/v1";

// Fast in-memory cache keyed the same way as sessionStorage entries.
const memoryCache = new Map<string, unknown>();

// Session kinds the track UI can request.
export type SessionMode = "Qualifying" | "Race";

// Sector filter for projecting / ranking (all = full lap).
export type SectorFilter = "all" | 1 | 2 | 3;

// Shape of one OpenF1 meeting (race weekend) record.
export type OpenF1Meeting = {
  meeting_key: number;
  meeting_name: string;
  location: string;
  circuit_short_name: string;
  country_name: string;
  country_code: string;
  year: number;
  date_start: string;
};

// Shape of one OpenF1 session (Practice, Qualifying, Race, etc.).
export type OpenF1Session = {
  session_key: number;
  session_type: string;
  session_name: string;
  meeting_key: number;
  date_start: string;
  date_end: string;
  year: number;
};

// Driver roster entry for a session.
export type OpenF1Driver = {
  driver_number: number;
  full_name: string;
  name_acronym: string;
  team_name: string;
  team_colour?: string;
};

// One lap timing row from OpenF1.
export type OpenF1Lap = {
  driver_number: number;
  lap_number: number;
  date_start: string | null;
  lap_duration: number | null;
  duration_sector_1: number | null;
  duration_sector_2: number | null;
  duration_sector_3: number | null;
  i1_speed: number | null;
  i2_speed: number | null;
  st_speed: number | null;
  is_pit_out_lap: boolean | null;
};

// GPS-like car location sample (used for path projection).
export type OpenF1Location = {
  driver_number: number;
  date: string;
  x: number;
  y: number;
  z: number;
};

// Instantaneous car channel sample (speed, throttle, etc.).
export type OpenF1CarData = {
  driver_number: number;
  date: string;
  speed: number | null;
  throttle: number | null;
  brake: number | null;
  n_gear: number | null;
  drs: number | null;
};

// Bundled pack the UI uses for fastest-lap replay (drivers + laps only).
export type SessionTelemetryPack = {
  meeting: OpenF1Meeting;
  session: OpenF1Session;
  mode: SessionMode;
  drivers: OpenF1Driver[];
  laps: OpenF1Lap[];
  sourceYear: number;
  fetchedAt: string;
};

// Local circuit identity used to match against OpenF1 meeting names.
type CircuitRef = {
  id: string;
  name: string;
  city: string;
  circuitId: string;
  shortName: string;
  date: string;
};

// Read from memory first, then sessionStorage, and warm memory on a hit.
function cacheGet<T>(key: string): T | undefined {
  if (memoryCache.has(key)) return memoryCache.get(key) as T;

  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return undefined;

    const parsed = JSON.parse(raw) as T;
    memoryCache.set(key, parsed);
    return parsed;
  } catch {
    return undefined;
  }
}

// Write to memory always; sessionStorage best-effort (quota may fail).
function cacheSet<T>(key: string, value: T) {
  memoryCache.set(key, value);

  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* quota - memory cache still works */
  }
}

// Throw AbortError if the caller already cancelled the request.
function assertNotAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
}

// Rate-limited OpenF1 GET that throws on any non-OK status.
async function openf1Fetch<T>(path: string, signal?: AbortSignal): Promise<T> {
  assertNotAborted(signal);

  return enqueueOpenF1(async () => {
    assertNotAborted(signal);

    const res = await fetch(`${API_BASE}${path}`, { signal });

    if (!res.ok) {
      throw new Error(`OpenF1 ${res.status}: ${path}`);
    }

    return (await res.json()) as T;
  });
}

/**
 * Like openf1Fetch, but 404 / empty means "no telemetry yet" instead of hard failure.
 */
async function openf1FetchOptional<T>(path: string, signal?: AbortSignal): Promise<T | null> {
  assertNotAborted(signal);

  return enqueueOpenF1(async () => {
    assertNotAborted(signal);

    const res = await fetch(`${API_BASE}${path}`, { signal });

    // Missing endpoint or no data yet - treat as null so callers can fall back a year.
    if (res.status === 404) return null;

    if (!res.ok) {
      throw new Error(`OpenF1 ${res.status}: ${path}`);
    }

    const data = (await res.json()) as T;

    if (Array.isArray(data) && data.length === 0) return null;

    return data;
  });
}

// Lowercase and strip punctuation so name comparisons are fuzzy-friendly.
function normalize(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

// Score how well an OpenF1 meeting matches our local circuit reference.
function meetingScore(meeting: OpenF1Meeting, circuit: CircuitRef) {
  const loc = normalize(meeting.location);
  const short = normalize(meeting.circuit_short_name);
  const name = normalize(meeting.meeting_name);
  const city = normalize(circuit.city);
  const circuitId = normalize(circuit.circuitId);
  const gp = normalize(circuit.name);
  const shortName = normalize(circuit.shortName);

  let score = 0;

  // Strong match: city / short name equals our city.
  if (loc === city || short === city) score += 8;

  // Medium: circuit id appears in OpenF1 location fields (or vice versa).
  if (loc.includes(circuitId) || short.includes(circuitId) || circuitId.includes(loc)) score += 6;

  // GP name overlap (drop the generic "grand prix" suffix for a looser compare).
  if (name.includes(gp) || gp.includes(name.replace(" grand prix", ""))) score += 5;

  // Weak: short name appears somewhere in the OpenF1 fields.
  if (short.includes(shortName) || loc.includes(shortName)) score += 3;

  return score;
}

// Find the best OpenF1 meeting for a circuit in a given year (cached per year).
async function findMeeting(circuit: CircuitRef, year: number, signal?: AbortSignal): Promise<OpenF1Meeting | null> {
  const cacheKey = `openf1:meetings:${year}`;
  let meetings = cacheGet<OpenF1Meeting[]>(cacheKey);

  if (!meetings) {
    meetings = await openf1Fetch<OpenF1Meeting[]>(`/meetings?year=${year}`, signal);
    cacheSet(cacheKey, meetings);
  }

  let best: OpenF1Meeting | null = null;
  let bestScore = 0;

  for (const meeting of meetings) {
    const score = meetingScore(meeting, circuit);

    if (score > bestScore) {
      best = meeting;
      bestScore = score;
    }
  }

  // Require a minimum confidence so random weekends do not win by accident.
  return bestScore >= 5 ? best : null;
}

// Prefer the circuit's calendar year, then walk back a few seasons (OpenF1 starts ~2023).
function candidateYears(circuit: CircuitRef) {
  const preferredYear = Number(circuit.date.slice(0, 4)) || new Date().getFullYear();

  return [preferredYear, preferredYear - 1, preferredYear - 2, preferredYear - 3].filter(
    (year, index, all) => year >= 2023 && all.indexOf(year) === index,
  );
}

// Resolve the Race or Qualifying session for a meeting (cached per meeting_key).
async function resolveSession(meeting: OpenF1Meeting, mode: SessionMode, signal?: AbortSignal): Promise<OpenF1Session | null> {
  const cacheKey = `openf1:sessions:${meeting.meeting_key}`;
  let sessions = cacheGet<OpenF1Session[]>(cacheKey);

  if (!sessions) {
    sessions = await openf1Fetch<OpenF1Session[]>(`/sessions?meeting_key=${meeting.meeting_key}`, signal);
    cacheSet(cacheKey, sessions);
  }

  if (mode === "Race") {
    return sessions.find((session) => session.session_name === "Race") ?? null;
  }

  // Prefer full Qualifying over Sprint Qualifying.
  return sessions.find((session) => session.session_name === "Qualifying")
    ?? sessions.find((session) => /qualifying/i.test(session.session_name) && !/sprint/i.test(session.session_name))
    ?? null;
}

/**
 * Load drivers + laps for fastest-lap replay (bulk, cached). Never polls.
 */
export async function loadSessionTelemetry(
  circuit: CircuitRef,
  mode: SessionMode,
  signal?: AbortSignal,
): Promise<SessionTelemetryPack> {
  // v3 = fastest-lap replay packs (drivers + laps only)
  const cacheKey = `openf1:pack:v3:${circuit.id}:${mode}`;
  const cached = cacheGet<SessionTelemetryPack>(cacheKey);

  if (cached?.laps?.length && cached?.drivers?.length) return cached;

  assertNotAborted(signal);

  const years = candidateYears(circuit);
  let lastError = `No OpenF1 ${mode} telemetry found for ${circuit.name}`;

  // Walk candidate years until we find a meeting with usable lap data.
  for (const year of years) {
    assertNotAborted(signal);

    const meeting = await findMeeting(circuit, year, signal);
    if (!meeting) continue;

    const session = await resolveSession(meeting, mode, signal);

    if (!session) {
      lastError = `No ${mode} session for ${meeting.meeting_name} (${meeting.year})`;
      continue;
    }

    // Future/scheduled weekends often have drivers but no laps yet - fall back a year.
    const [drivers, laps] = await Promise.all([
      openf1FetchOptional<OpenF1Driver[]>(`/drivers?session_key=${session.session_key}`, signal),
      openf1FetchOptional<OpenF1Lap[]>(`/laps?session_key=${session.session_key}`, signal),
    ]);

    if (!laps?.length) {
      lastError = `${meeting.year} ${mode} has no lap telemetry yet`;
      continue;
    }

    if (!drivers?.length) {
      lastError = `${meeting.year} ${mode} is missing driver roster`;
      continue;
    }

    assertNotAborted(signal);

    const pack: SessionTelemetryPack = {
      meeting,
      session,
      mode,
      drivers,
      laps,
      sourceYear: meeting.year,
      fetchedAt: new Date().toISOString(),
    };

    cacheSet(cacheKey, pack);
    return pack;
  }

  throw new Error(lastError);
}

// Match our roster driver to an OpenF1 driver by name first, then number.
export function matchOpenF1Driver(
  rosterName: string,
  rosterNumber: number,
  sessionDrivers: OpenF1Driver[],
): OpenF1Driver | null {
  const target = normalize(rosterName);

  // Exact normalized full-name match.
  const byName = sessionDrivers.find((driver) => normalize(driver.full_name) === target);
  if (byName) return byName;

  // Loose contains match either direction (handles middle names / accents already stripped).
  const loose = sessionDrivers.find((driver) => {
    const full = normalize(driver.full_name);
    return full.includes(target) || target.includes(full);
  });

  if (loose) return loose;

  // Last resort: car number.
  return sessionDrivers.find((driver) => driver.driver_number === rosterNumber) ?? null;
}

// Pick the fastest non-pit-out lap for one driver number.
export function bestLapForDriver(laps: OpenF1Lap[], driverNumber: number): OpenF1Lap | null {
  const usable = laps.filter(
    (lap) =>
      lap.driver_number === driverNumber &&
      lap.lap_duration != null &&
      lap.lap_duration > 0 &&
      !lap.is_pit_out_lap,
  );

  if (!usable.length) return null;

  return usable.reduce((best, lap) => ((lap.lap_duration ?? Infinity) < (best.lap_duration ?? Infinity) ? lap : best));
}
