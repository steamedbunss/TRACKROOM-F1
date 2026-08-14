/**
 * Ingest per-race fastest Quali/Race packs into public/data/fastest/{year}/{circuit}.json
 *
 * Single race:
 *   node scripts/ingest-openf1-fastest.mjs --year=2025 --circuit=canada
 *
 * Full season (rate-limit safe):
 *   node scripts/ingest-openf1-fastest.mjs --year=2025 --all
 *
 * Flags:
 *   --force   rewrite existing files
 *
 * Race fastest times are preferred from local lap packs (no API).
 * Qualifying always comes from OpenF1 (paced).
 */

// Filesystem helpers for reading lap packs / circuit data and writing fastest JSON.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

// Resolve folders relative to this script / the project root.
import path from "node:path";
import { fileURLToPath } from "node:url";

// Fastest packs live beside laps; circuit ids come from f1-data.json.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUT_ROOT = path.join(ROOT, "public", "data", "fastest");
const LAPS_ROOT = path.join(ROOT, "public", "data", "laps");
const DATA_PATH = path.join(ROOT, "src", "data", "f1-data.json");
const OPENF1 = "https://api.openf1.org/v1";
const UA = "TrackroomIngest/1.0 (+https://openf1.org/; static fastest cache)";

// Stay under OpenF1 free-tier request limits (same pacing knobs as laps ingest).
const MAX_PER_MIN = 28;
const MIN_GAP_MS = 450;
const RACE_GAP_MS = 1200;
const RETRY_WAIT_MS = 12_000;

// Rolling timestamps of recent OpenF1 calls used by pace().
const recentRequests = [];

// Read --name=value from argv, or return a fallback.
function argValue(name, fallback = null) {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
}

// True when --name appears as a bare flag (no =value).
function hasFlag(name) {
  return process.argv.includes(`--${name}`);
}

// Pause for ms milliseconds (pacing and 429 backoff).
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// Lowercase, strip accents, collapse punctuation so meeting/circuit names match.
function normalize(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// Turn a display name into a URL-safe slug (spaces become hyphens).
function slugify(value) {
  return normalize(value).replace(/\s+/g, "-");
}

// Enforce per-minute and per-second gaps before the next OpenF1 request.
async function pace() {
  const now = Date.now();

  // Drop timestamps older than one minute from the rolling window.
  while (recentRequests.length && now - recentRequests[0] >= 60_000) {
    recentRequests.shift();
  }

  // If we are at the per-minute cap, wait until the oldest call ages out.
  if (recentRequests.length >= MAX_PER_MIN) {
    const wait = 60_000 - (now - recentRequests[0]) + 50;
    console.log(`  rate-limit pause ${Math.ceil(wait / 1000)}s…`);
    await sleep(wait);
  }

  // Also keep under ~2 requests in any rolling 1-second window.
  const stamped = recentRequests.filter((t) => Date.now() - t < 1000);
  if (stamped.length >= 2) {
    await sleep(Math.max(0, 1000 - (Date.now() - stamped[0]) + 40));
  }

  // Always leave at least MIN_GAP_MS between consecutive calls.
  const sinceLast = recentRequests.length ? Date.now() - recentRequests[recentRequests.length - 1] : MIN_GAP_MS;
  if (sinceLast < MIN_GAP_MS) await sleep(MIN_GAP_MS - sinceLast);
}

// GET an OpenF1 path with pacing, 429 retries, and empty results on 404.
async function openf1(pathname, attempt = 1) {
  await pace();
  const url = `${OPENF1}${pathname}`;
  console.log("GET", url);
  recentRequests.push(Date.now());
  const res = await fetch(url, { headers: { "User-Agent": UA } });

  // Back off and retry on rate limit (up to 5 attempts).
  if (res.status === 429) {
    if (attempt >= 5) throw new Error(`OpenF1 429 after retries: ${pathname}`);
    console.log(`  429 - backing off ${RETRY_WAIT_MS / 1000}s (try ${attempt}/5)`);
    await sleep(RETRY_WAIT_MS * attempt);
    return openf1(pathname, attempt + 1);
  }

  // Missing payloads are empty, not fatal.
  if (res.status === 404) {
    console.log(`  404 - treating as unavailable`);
    return [];
  }

  if (!res.ok) throw new Error(`OpenF1 ${res.status}: ${pathname}`);
  return res.json();
}

// Score how well an OpenF1 meeting matches one of our local circuit records.
function meetingScore(meeting, circuit) {
  const loc = normalize(meeting.location);
  const short = normalize(meeting.circuit_short_name);
  const name = normalize(meeting.meeting_name);
  const id = normalize(circuit.id);
  const city = normalize(circuit.city);
  const circuitId = normalize(circuit.circuitId);
  const shortName = normalize(circuit.shortName);
  const gp = normalize(circuit.name);

  let score = 0;

  // Exact city / location hits are strongest generic signals.
  if (loc === city || short === city) score += 10;
  if (loc.includes(circuitId) || short.includes(circuitId) || circuitId.includes(loc) || circuitId.includes(short)) {
    score += 8;
  }
  if (short.includes(shortName) || loc.includes(shortName) || id.includes(short) || short.includes(id)) score += 6;
  if (name.includes(gp.replace(" grand prix", "")) || gp.includes(name.replace(" grand prix", ""))) score += 5;

  // Hard-coded aliases for circuits where OpenF1 names diverge from our ids.
  if (id.includes("hungary") && (loc.includes("budapest") || short.includes("hungaroring"))) score += 12;
  if (id.includes("great-britain") && (short.includes("silverstone") || loc.includes("silverstone"))) score += 12;
  if (id.includes("belgium") && (short.includes("spa") || loc.includes("spa"))) score += 12;
  if (id.includes("italy") && (short.includes("monza") || loc.includes("monza"))) score += 12;
  if (id.includes("netherlands") && (short.includes("zandvoort") || loc.includes("zandvoort"))) score += 12;
  if (id.includes("united-states") && (short.includes("austin") || loc.includes("austin") || short.includes("cota"))) {
    score += 12;
  }
  if (id.includes("sao-paulo") && (short.includes("interlagos") || loc.includes("sao paulo") || loc.includes("são paulo"))) {
    score += 12;
  }
  if (id.includes("abu-dhabi") && (short.includes("yas") || loc.includes("abu dhabi"))) score += 12;
  if (id.includes("azerbaijan") && (short.includes("baku") || loc.includes("baku"))) score += 12;
  if (id.includes("singapore") && (short.includes("marina") || loc.includes("singapore"))) score += 12;
  if (id.includes("barcelona") && (short.includes("catalunya") || loc.includes("barcelona"))) score += 12;
  if (id.includes("canada") && (short.includes("montreal") || loc.includes("montreal") || loc.includes("canada"))) score += 12;
  if (
    (id.includes("bahrain") || id === "sakhir") &&
    (short.includes("sakhir") || loc.includes("sakhir") || loc.includes("bahrain") || name.includes("bahrain"))
  ) {
    score += 12;
  }
  return score;
}

// Skip test events; we only want real Grand Prix meetings for fastest packs.
function isGrandPrixMeeting(meeting) {
  const name = String(meeting.meeting_name || "");
  if (/test/i.test(name)) return false;
  return /grand prix/i.test(name);
}

// Map a meeting to a Trackroom circuit id, with a Bahrain special-case.
function resolveCircuitId(meeting, circuits) {
  const name = normalize(meeting.meeting_name);
  const loc = normalize(meeting.location);
  const short = normalize(meeting.circuit_short_name);

  // Keep Bahrain GP distinct from Sakhir testing / generic sakhir slug collisions.
  if (name.includes("bahrain") || loc.includes("bahrain") || (short.includes("sakhir") && name.includes("bahrain"))) {
    return "bahrain";
  }

  return matchCircuitId(meeting, circuits);
}

// Pick the best local circuit id for a meeting, or slugify OpenF1's name as fallback.
function matchCircuitId(meeting, circuits) {
  let best = null;
  let bestScore = 0;

  for (const circuit of circuits) {
    const score = meetingScore(meeting, circuit);
    if (score > bestScore) {
      best = circuit;
      bestScore = score;
    }
  }

  if (best && bestScore >= 8) return best.id;
  return slugify(meeting.circuit_short_name || meeting.location || meeting.meeting_name);
}

// For each driver, keep their single fastest non-pit lap (sorted ascending).
function bestLapsByDriver(laps, driverKey = "driver_number") {
  const best = new Map();

  for (const lap of laps) {
    const driverNumber = lap[driverKey] ?? lap.driverNumber;
    const duration = lap.lap_duration ?? lap.lapDuration;
    const pit = lap.is_pit_out_lap ?? lap.isPitOutLap;

    // Skip missing times and pit-out laps (not representative race/quali pace).
    if (driverNumber == null || duration == null || duration <= 0 || pit) continue;

    const prev = best.get(driverNumber);
    if (!prev || duration < prev.lapSeconds) {
      best.set(driverNumber, {
        driverNumber,
        lapSeconds: duration,
        sector1: lap.duration_sector_1 ?? lap.sector1 ?? null,
        sector2: lap.duration_sector_2 ?? lap.sector2 ?? null,
        sector3: lap.duration_sector_3 ?? lap.sector3 ?? null,
      });
    }
  }

  return [...best.values()].sort((a, b) => a.lapSeconds - b.lapSeconds);
}

// Build a qualifying/race block: ranked drivers with team meta + best lap times.
function buildSessionBlock(sessionMeta, driversRaw, lapsRaw, openf1Style = true) {
  const best = bestLapsByDriver(lapsRaw, openf1Style ? "driver_number" : "driverNumber");
  if (!best.length) return null;

  // Index driver meta by number so we can attach names/teams to best-lap rows.
  const driverMap = new Map(
    (driversRaw || []).map((d) => [
      openf1Style ? d.driver_number : d.driverNumber,
      {
        fullName: openf1Style ? d.full_name : d.fullName,
        acronym: openf1Style ? d.name_acronym : d.acronym,
        teamName: openf1Style ? d.team_name : d.teamName,
        teamColour: openf1Style
          ? d.team_colour
            ? `#${String(d.team_colour).replace(/^#/, "")}`
            : null
          : d.teamColour ?? null,
      },
    ]),
  );

  // Merge best-lap rows with driver meta into the UI-facing list.
  const drivers = best.map((row, index) => {
    const meta = driverMap.get(row.driverNumber);
    return {
      position: index + 1,
      driverNumber: row.driverNumber,
      fullName: meta?.fullName ?? `Driver ${row.driverNumber}`,
      acronym: meta?.acronym ?? String(row.driverNumber),
      teamName: meta?.teamName ?? "-",
      teamColour: meta?.teamColour ?? null,
      lapSeconds: row.lapSeconds,
      sector1: row.sector1,
      sector2: row.sector2,
      sector3: row.sector3,
    };
  });

  return {
    sessionKey: sessionMeta?.session_key ?? sessionMeta?.sessionKey ?? null,
    sessionName: sessionMeta?.session_name ?? sessionMeta?.sessionName ?? null,
    dateStart: sessionMeta?.date_start ?? sessionMeta?.dateStart ?? null,
    dateEnd: sessionMeta?.date_end ?? sessionMeta?.dateEnd ?? null,
    driverCount: drivers.length,
    drivers,
  };
}

// Prefer race fastest times from an already-ingested local lap pack (zero API).
function raceFromLapPack(circuitId, year) {
  const packPath = path.join(LAPS_ROOT, String(year), `${circuitId}-race.json`);
  if (!existsSync(packPath)) return null;

  try {
    const pack = JSON.parse(readFileSync(packPath, "utf8"));
    const block = buildSessionBlock(pack.sessionMeta, pack.drivers, pack.laps, false);
    if (!block) return null;

    return {
      meeting: pack.meeting
        ? {
            meetingKey: pack.meeting.meetingKey,
            meetingName: pack.meeting.meetingName,
            location: pack.meeting.location,
            circuitShortName: pack.meeting.circuitShortName,
            countryName: pack.meeting.countryName,
            dateStart: pack.meeting.dateStart,
          }
        : null,
      race: block,
    };
  } catch {
    return null;
  }
}

// Write public/data/fastest/{year}/index.json listing every pack in that year.
function writeYearIndex(year) {
  const dir = path.join(OUT_ROOT, String(year));
  if (!existsSync(dir)) return null;

  const races = readdirSync(dir)
    .filter((name) => name.endsWith(".json") && name !== "index.json")
    .map((name) => {
      const circuitId = name.replace(/\.json$/, "");
      try {
        const pack = JSON.parse(readFileSync(path.join(dir, name), "utf8"));
        return {
          circuitId,
          path: `/data/fastest/${year}/${name}`,
          meetingName: pack.meeting?.meetingName ?? null,
          dateStart: pack.meeting?.dateStart ?? null,
          hasQualifying: Boolean(pack.qualifying?.drivers?.length),
          hasRace: Boolean(pack.race?.drivers?.length),
        };
      } catch {
        return { circuitId, path: `/data/fastest/${year}/${name}`, hasQualifying: false, hasRace: false };
      }
    })
    .sort((a, b) => String(a.dateStart || "").localeCompare(String(b.dateStart || "")) || a.circuitId.localeCompare(b.circuitId));

  const indexPath = path.join(dir, "index.json");
  writeFileSync(
    indexPath,
    `${JSON.stringify({ year, generatedAt: new Date().toISOString(), raceCount: races.length, races }, null, 2)}\n`,
    "utf8",
  );
  console.log(`Index ${path.relative(ROOT, indexPath)} (${races.length} races)`);
  return { year, raceCount: races.length, circuitIds: races.map((r) => r.circuitId) };
}

// Write public/data/fastest/index.json summarizing every year folder.
function writeRootIndex() {
  if (!existsSync(OUT_ROOT)) return;

  const years = readdirSync(OUT_ROOT, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\d{4}$/.test(entry.name))
    .map((entry) => Number(entry.name))
    .sort((a, b) => b - a);

  const seasons = years.map((year) => {
    const indexPath = path.join(OUT_ROOT, String(year), "index.json");
    if (!existsSync(indexPath)) return { year, raceCount: 0, circuitIds: [] };
    try {
      const index = JSON.parse(readFileSync(indexPath, "utf8"));
      return {
        year,
        raceCount: index.raceCount ?? (index.races?.length ?? 0),
        circuitIds: (index.races || []).map((r) => r.circuitId),
      };
    } catch {
      return { year, raceCount: 0, circuitIds: [] };
    }
  });

  const rootPath = path.join(OUT_ROOT, "index.json");
  writeFileSync(
    rootPath,
    `${JSON.stringify({ generatedAt: new Date().toISOString(), years: seasons }, null, 2)}\n`,
    "utf8",
  );
  console.log(`Root index ${path.relative(ROOT, rootPath)} (${seasons.length} season(s))`);
}

// Build one circuit's fastest pack: local race if possible, OpenF1 for quali (+ race fallback).
async function ingestRace({ year, circuitId, meeting, force }) {
  const outDir = path.join(OUT_ROOT, String(year));
  mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, `${circuitId}.json`);

  // Skip existing packs unless --force asks to rewrite them.
  if (!force && existsSync(outPath)) {
    console.log(`SKIP ${circuitId} (exists)`);
    return { circuitId, status: "skipped" };
  }

  // Seed meeting meta from OpenF1 when we have a meeting object.
  let meetingMeta = meeting
    ? {
        meetingKey: meeting.meeting_key,
        meetingName: meeting.meeting_name,
        location: meeting.location,
        circuitShortName: meeting.circuit_short_name,
        countryName: meeting.country_name,
        dateStart: meeting.date_start,
      }
    : null;

  let qualifying = null;
  let race = null;

  // Prefer race fastest from the local lap pack to avoid extra OpenF1 calls.
  const fromPack = raceFromLapPack(circuitId, year);
  if (fromPack?.race) {
    race = fromPack.race;
    if (!meetingMeta && fromPack.meeting) meetingMeta = fromPack.meeting;
    console.log(`  race ← local lap pack (${race.driverCount} drivers)`);
  }

  // Pull Qualifying (always) and Race (only if lap pack was missing) from OpenF1.
  if (meeting) {
    const sessions = await openf1(`/sessions?meeting_key=${meeting.meeting_key}`);
    const qualiSession =
      sessions.find((s) => s.session_name === "Qualifying") ||
      sessions.find((s) => /qualifying/i.test(s.session_name) && !/sprint/i.test(s.session_name));
    const raceSession = sessions.find((s) => s.session_name === "Race");

    if (qualiSession) {
      const driversRaw = await openf1(`/drivers?session_key=${qualiSession.session_key}`);
      const lapsRaw = await openf1(`/laps?session_key=${qualiSession.session_key}`);
      qualifying = buildSessionBlock(qualiSession, driversRaw, lapsRaw, true);
      if (qualifying) console.log(`  quali ← OpenF1 (${qualifying.driverCount} drivers)`);
      else console.log(`  quali - no usable laps`);
    } else {
      console.log(`  quali - no Qualifying session`);
    }

    // Only hit OpenF1 for race laps when the local pack did not supply them.
    if (!race && raceSession) {
      const driversRaw = await openf1(`/drivers?session_key=${raceSession.session_key}`);
      const lapsRaw = await openf1(`/laps?session_key=${raceSession.session_key}`);
      race = buildSessionBlock(raceSession, driversRaw, lapsRaw, true);
      if (race) console.log(`  race ← OpenF1 (${race.driverCount} drivers)`);
      else console.log(`  race - no usable laps`);
    }
  }

  // Nothing useful to write for this circuit.
  if (!qualifying && !race) {
    console.log(`SKIP ${circuitId} - no quali/race fastest data`);
    return { circuitId, status: "no-data" };
  }

  const payload = {
    version: 1,
    source: "https://openf1.org/",
    fetchedAt: new Date().toISOString(),
    year,
    circuitId,
    meeting: meetingMeta,
    qualifying,
    race,
  };

  writeFileSync(outPath, `${JSON.stringify(payload)}\n`, "utf8");
  const sizeKb = (Buffer.byteLength(JSON.stringify(payload)) / 1024).toFixed(1);
  console.log(
    `WROTE ${path.relative(ROOT, outPath)} · Q=${qualifying ? qualifying.driverCount : 0} R=${race ? race.driverCount : 0} · ~${sizeKb} KB`,
  );
  return { circuitId, status: "wrote" };
}

async function main() {
  // Parse CLI: year, optional single circuit, --all / --force.
  const year = Number(argValue("year", "2025"));
  const circuitFilter = argValue("circuit");
  const all = hasFlag("all") || !circuitFilter;
  const force = hasFlag("force");

  if (!Number.isFinite(year) || year < 2023) {
    throw new Error("OpenF1 history starts around 2023. Use --year=2023 or later.");
  }
  if (!existsSync(DATA_PATH)) {
    throw new Error("Missing src/data/f1-data.json - run npm run ingest:f1db first");
  }

  const localCircuits = JSON.parse(readFileSync(DATA_PATH, "utf8")).circuits || [];
  console.log(`Fastest ingest year=${year} mode=${all ? "all" : circuitFilter} force=${force}`);

  // List all OpenF1 meetings for the year, then keep only real GPs.
  const meetings = await openf1(`/meetings?year=${year}`);
  if (!Array.isArray(meetings) || !meetings.length) {
    throw new Error(`No OpenF1 meetings for ${year}`);
  }

  const sorted = [...meetings]
    .filter(isGrandPrixMeeting)
    .sort((a, b) => String(a.date_start).localeCompare(String(b.date_start)));
  let queue = [];

  if (!all) {
    // Single-circuit mode: pick the highest-scoring GP for --circuit=.
    let best = null;
    let bestScore = 0;
    const wanted = localCircuits.find((c) => c.id === circuitFilter) || {
      id: circuitFilter,
      city: "",
      circuitId: circuitFilter,
      shortName: circuitFilter,
      name: circuitFilter,
    };

    for (const meeting of sorted) {
      const resolved = resolveCircuitId(meeting, localCircuits);
      const score =
        (circuitFilter === "bahrain" && resolved === "bahrain" ? 100 : 0) + meetingScore(meeting, wanted);
      if (score > bestScore) {
        best = meeting;
        bestScore = score;
      }
    }

    if (!best || bestScore < 5) throw new Error(`No meeting matched --circuit=${circuitFilter}`);
    queue = [{ meeting: best, circuitId: circuitFilter }];
  } else {
    // Full-season mode: one job per unique circuit id, earliest meeting wins.
    const seen = new Set();
    for (const meeting of sorted) {
      const circuitId = resolveCircuitId(meeting, localCircuits);
      if (seen.has(circuitId)) continue;
      seen.add(circuitId);
      queue.push({ meeting, circuitId });
    }
  }

  // Ingest each queued race with a short gap after successful writes.
  console.log(`Queued ${queue.length} race(s)`);
  const results = [];
  for (let i = 0; i < queue.length; i += 1) {
    const job = queue[i];
    console.log(`\n[${i + 1}/${queue.length}] ${job.circuitId} · ${job.meeting.meeting_name}`);
    const result = await ingestRace({ year, circuitId: job.circuitId, meeting: job.meeting, force });
    results.push(result);
    if (i < queue.length - 1 && result.status === "wrote") await sleep(RACE_GAP_MS);
  }

  // Refresh indexes so the app can discover new packs.
  writeYearIndex(year);
  writeRootIndex();

  const wrote = results.filter((r) => r.status === "wrote").length;
  const skipped = results.filter((r) => r.status === "skipped").length;
  console.log(`\nDone year=${year}: wrote=${wrote} skipped=${skipped} other=${results.length - wrote - skipped}`);
}

// Run and set a non-zero exit code on failure (without throwing after catch).
main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
