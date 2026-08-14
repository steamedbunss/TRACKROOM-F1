// One driver identity inside a static race-lap pack.
export type RaceLapDriver = {
  driverNumber: number;
  fullName: string;
  acronym: string;
  teamName: string;
  teamColour: string | null;
};

// Raw lap timing row before standings are derived.
export type RaceLapRow = {
  driverNumber: number;
  lapNumber: number;
  lapDuration: number | null;
  sector1: number | null;
  sector2: number | null;
  sector3: number | null;
  isPitOutLap: boolean;
};

// Standing snapshot for one driver at the end of a given lap.
export type RaceLapStanding = {
  driverNumber: number;
  lapNumber: number;
  lapDuration: number | null;
  raceTime: number;
  isPitOutLap: boolean;
  position: number;
  gapToLeader: number;
};

// Full static JSON pack for scrubbing race progress lap by lap.
export type RaceLapPack = {
  version: number;
  source: string;
  fetchedAt: string;
  year: number;
  circuitId: string;
  session: string;
  meeting: {
    meetingKey: number;
    meetingName: string;
    location: string;
    circuitShortName: string;
    countryName: string;
    dateStart: string;
  };
  sessionMeta: {
    sessionKey: number;
    sessionName: string;
    dateStart: string;
    dateEnd: string;
  };
  driverCount: number;
  lapRowCount: number;
  lapCount: number;
  drivers: RaceLapDriver[];
  laps: RaceLapRow[];
  byLap: Record<string, RaceLapStanding[]>;
};

// In-memory cache of packs (including null for known misses).
const packCache = new Map<string, RaceLapPack | null>();

// Shared promise so concurrent callers share one catalog fetch.
let yearsCatalogPromise: Promise<RaceLapYearCatalog | null> | null = null;

// Index of which years / circuits have race-lap packs on disk.
export type RaceLapYearCatalog = {
  generatedAt?: string;
  years: Array<{
    year: number;
    raceCount: number;
    circuitIds: string[];
  }>;
};

// Public URL for a circuit's race-lap pack in a given year.
export function raceLapPackUrl(year: number, circuitId: string) {
  return `/data/laps/${year}/${circuitId}-race.json`;
}

// Fetch JSON only when the response is actually JSON (SPA fallbacks return HTML).
async function fetchJsonIfPresent<T>(url: string, signal?: AbortSignal): Promise<T | null> {
  try {
    const res = await fetch(url, { signal });
    const contentType = res.headers.get("content-type") || "";

    // Vite/Netlify SPA fallbacks return index.html with 200 for missing files.
    if (!res.ok || !contentType.includes("application/json")) return null;

    return (await res.json()) as T;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    return null;
  }
}

/**
 * Available static lap seasons (from public/data/laps/index.json).
 */
export async function loadRaceLapYearCatalog(): Promise<RaceLapYearCatalog | null> {
  if (!yearsCatalogPromise) {
    yearsCatalogPromise = fetchJsonIfPresent<RaceLapYearCatalog>("/data/laps/index.json").then((catalog) => {
      if (!catalog?.years?.length) {
        yearsCatalogPromise = null;
        return null;
      }

      // Newest year first for UI dropdowns.
      return {
        ...catalog,
        years: [...catalog.years].sort((a, b) => b.year - a.year),
      };
    });
  }

  return yearsCatalogPromise;
}

// Which catalog years include a race-lap pack for this circuit id.
export function yearsForCircuit(catalog: RaceLapYearCatalog | null, circuitId: string): number[] {
  if (!catalog?.years?.length) return [];
  return catalog.years.filter((season) => season.circuitIds.includes(circuitId)).map((season) => season.year);
}

// Load one circuit+year pack, caching nulls for missing files.
export async function loadRaceLapPackForYear(
  circuitId: string,
  year: number,
  signal?: AbortSignal,
): Promise<RaceLapPack | null> {
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");

  const cacheKey = `${year}:${circuitId}`;
  if (packCache.has(cacheKey)) return packCache.get(cacheKey) ?? null;

  const pack = await fetchJsonIfPresent<RaceLapPack>(raceLapPackUrl(year, circuitId), signal);

  // Require the precomputed byLap standings table.
  if (!pack?.byLap || !pack.lapCount) {
    packCache.set(cacheKey, null);
    return null;
  }

  packCache.set(cacheKey, pack);
  return pack;
}

/**
 * Map gap-to-leader onto path progress: leader near S/F (t≈1), others behind.
 */
export function progressFromGap(gapToLeader: number, referenceLapSeconds: number) {
  // Use a sane default lap length if timing is missing.
  const ref = Math.max(referenceLapSeconds || 90, 30);

  // Cap how far behind a car can appear so markers stay on the visible lap.
  const behind = Math.min(0.92, Math.max(0, gapToLeader) / ref);

  return 1 - behind;
}

/**
 * Start-of-lap placement: leader at S/F (t=0), others still approaching on the prior lap.
 */
export function startProgressFromGap(gapToLeader: number, referenceLapSeconds: number) {
  const ref = Math.max(referenceLapSeconds || 90, 30);
  const behind = Math.min(0.92, Math.max(0, gapToLeader) / ref);

  return behind <= 0 ? 0 : 1 - behind;
}

// Wrap a progress value into the 0..1 range (handles negatives and >1).
export function wrap01(value: number) {
  if (!Number.isFinite(value)) return 0;
  return ((value % 1) + 1) % 1;
}

/**
 * Path progress during lap playback from a start offset.
 */
export function playbackProgress(startT: number, elapsedSeconds: number, lapDuration: number) {
  const duration = Math.max(lapDuration || 90, 1);
  return wrap01(startT + elapsedSeconds / duration);
}
