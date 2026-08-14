import type { SectorFilter, SessionMode } from "./client";
import { normalizePerson } from "../../utils/person";

// One driver row inside a precomputed fastest-lap pack.
export type FastestDriverRow = {
  position: number;
  driverNumber: number;
  fullName: string;
  acronym: string;
  teamName: string;
  teamColour: string | null;
  lapSeconds: number;
  sector1: number | null;
  sector2: number | null;
  sector3: number | null;
};

// Qualifying or Race block inside a fastest pack (drivers sorted by lap time).
export type FastestSessionBlock = {
  sessionKey: number | null;
  sessionName: string | null;
  dateStart: string | null;
  dateEnd: string | null;
  driverCount: number;
  drivers: FastestDriverRow[];
};

// Full static JSON pack for one circuit+year (qualifying and/or race fastest laps).
export type FastestRacePack = {
  version: number;
  source: string;
  fetchedAt: string;
  year: number;
  circuitId: string;
  meeting: {
    meetingKey: number | null;
    meetingName: string | null;
    location: string | null;
    circuitShortName: string | null;
    countryName: string | null;
    dateStart: string | null;
  } | null;
  qualifying: FastestSessionBlock | null;
  race: FastestSessionBlock | null;
};

// Index of which years / circuits have fastest packs on disk.
export type FastestYearCatalog = {
  generatedAt?: string;
  years: Array<{
    year: number;
    raceCount: number;
    circuitIds: string[];
  }>;
};

// In-memory cache so we do not re-fetch the same pack repeatedly.
const packCache = new Map<string, FastestRacePack | null>();

// Shared promise for the years catalog (dedupes concurrent loads).
let yearsCatalogPromise: Promise<FastestYearCatalog | null> | null = null;

// Fetch JSON only when the response is actually JSON (SPA fallbacks return HTML).
async function fetchJsonIfPresent<T>(url: string, signal?: AbortSignal): Promise<T | null> {
  try {
    const res = await fetch(url, { signal });
    const contentType = res.headers.get("content-type") || "";

    if (!res.ok || !contentType.includes("application/json")) return null;

    return (await res.json()) as T;
  } catch (error) {
    // Propagate aborts; treat other network errors as "missing".
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    return null;
  }
}

// Build the public URL for a circuit's fastest pack in a given year.
export function fastestPackUrl(year: number, circuitId: string) {
  return `/data/fastest/${year}/${circuitId}.json`;
}

// Load (and memoize) the catalog of available fastest-lap seasons.
export async function loadFastestYearCatalog(): Promise<FastestYearCatalog | null> {
  if (!yearsCatalogPromise) {
    yearsCatalogPromise = fetchJsonIfPresent<FastestYearCatalog>("/data/fastest/index.json").then((catalog) => {
      // Reset the shared promise if the catalog is empty so a later retry can try again.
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

// Which catalog years include a fastest pack for this circuit id.
export function fastestYearsForCircuit(catalog: FastestYearCatalog | null, circuitId: string): number[] {
  if (!catalog?.years?.length) return [];
  return catalog.years.filter((season) => season.circuitIds.includes(circuitId)).map((season) => season.year);
}

// Load one circuit+year pack, caching nulls so we do not keep hitting missing files.
export async function loadFastestRacePack(
  circuitId: string,
  year: number,
  signal?: AbortSignal,
): Promise<FastestRacePack | null> {
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");

  const cacheKey = `${year}:${circuitId}`;
  if (packCache.has(cacheKey)) return packCache.get(cacheKey) ?? null;

  const pack = await fetchJsonIfPresent<FastestRacePack>(fastestPackUrl(year, circuitId), signal);

  // Treat empty packs the same as missing files.
  if (!pack || (!pack.qualifying?.drivers?.length && !pack.race?.drivers?.length)) {
    packCache.set(cacheKey, null);
    return null;
  }

  packCache.set(cacheKey, pack);
  return pack;
}

// Pick the qualifying or race driver list from a pack based on session mode.
export function fastestSessionDrivers(pack: FastestRacePack | null, mode: SessionMode): FastestDriverRow[] {
  if (!pack) return [];
  const block = mode === "Qualifying" ? pack.qualifying : pack.race;
  return block?.drivers ?? [];
}

// Choose which timing number to sort/display for a given sector filter.
export function fastestDriverMetric(row: FastestDriverRow, sector: SectorFilter): number | null {
  if (sector === 1) return row.sector1;
  if (sector === 2) return row.sector2;
  if (sector === 3) return row.sector3;
  return row.lapSeconds;
}

// Match a Trackroom roster driver to a row in a static fastest pack.
// Try normalized name, then acronym, then car number.
export function findFastestRowForDriver(
  rows: FastestDriverRow[],
  driver: { name: string; short: string; number: number },
): FastestDriverRow | null {
  if (!rows.length) return null;

  const targetName = normalizePerson(driver.name);
  const byName = rows.find((row) => normalizePerson(row.fullName) === targetName);
  if (byName) return byName;

  const acronym = String(driver.short || "").toUpperCase();
  if (acronym) {
    const byAcronym = rows.find((row) => String(row.acronym || "").toUpperCase() === acronym);
    if (byAcronym) return byAcronym;
  }

  return rows.find((row) => row.driverNumber === driver.number) ?? null;
}
