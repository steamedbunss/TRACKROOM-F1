/**
 * Ingest OpenF1 race lap packs into public/data/laps/{year}/{circuit}-race.json
 *
 * Single race:
 *   node scripts/ingest-openf1-laps.mjs --year=2025 --circuit=hungary
 *
 * Full season (rate-limit safe):
 *   node scripts/ingest-openf1-laps.mjs --year=2025 --all
 *
 * Flags:
 *   --force   rewrite existing files
 */

// Filesystem helpers for reading local circuit data and writing lap packs / indexes.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

// Resolve folders relative to this script / the project root.
import path from "node:path";
import { fileURLToPath } from "node:url";

// Outputs go under public/data/laps; circuit ids come from f1-data.json.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUT_ROOT = path.join(ROOT, "public", "data", "laps");
const DATA_PATH = path.join(ROOT, "src", "data", "f1-data.json");
const OPENF1 = "https://api.openf1.org/v1";
const UA = "TrackroomIngest/1.0 (+https://openf1.org/; static lap cache)";

/** Stay under OpenF1 free tier: 3/s and 30/min. */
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

// Pause for ms milliseconds (used for pacing and 429 backoff).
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

  // Missing lap/driver payloads show up as 404 - treat as empty, not fatal.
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
  return score;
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

  // Require a solid score so weak fuzzy hits do not invent wrong filenames.
  if (best && bestScore >= 8) return best.id;
  return slugify(meeting.circuit_short_name || meeting.location || meeting.meeting_name);
}

// Keep only the driver fields the frontend needs from an OpenF1 driver row.
function slimDriver(d) {
  return {
    driverNumber: d.driver_number,
    fullName: d.full_name,
    acronym: d.name_acronym,
    teamName: d.team_name,
    teamColour: d.team_colour ? `#${String(d.team_colour).replace(/^#/, "")}` : null,
  };
}

// Keep only the lap timing fields we persist in the static pack.
function slimLap(l) {
  return {
    driverNumber: l.driver_number,
    lapNumber: l.lap_number,
    lapDuration: l.lap_duration,
    sector1: l.duration_sector_1,
    sector2: l.duration_sector_2,
    sector3: l.duration_sector_3,
    isPitOutLap: Boolean(l.is_pit_out_lap),
  };
}

// Build cumulative race-time standings keyed by lap number for the UI replay.
function buildByLap(laps) {
  // Ignore incomplete / zero-duration lap rows.
  const usable = laps.filter((l) => l.lapDuration != null && l.lapDuration > 0);
  const byDriver = new Map();

  // Group each driver's laps together.
  for (const lap of usable) {
    if (!byDriver.has(lap.driverNumber)) byDriver.set(lap.driverNumber, []);
    byDriver.get(lap.driverNumber).push(lap);
  }

  // Sort each driver's sequence by lap number for cumulative sums.
  for (const list of byDriver.values()) {
    list.sort((a, b) => a.lapNumber - b.lapNumber);
  }

  const maxLap = usable.reduce((m, l) => Math.max(m, l.lapNumber), 0);
  const byLap = {};

  // For each completed lap N, rank drivers who actually logged lap N.
  for (let n = 1; n <= maxLap; n += 1) {
    const rows = [];

    for (const [driverNumber, list] of byDriver) {
      const upto = list.filter((l) => l.lapNumber <= n);

      // Skip if this driver never completed lap n (gaps / DNFs mid-stint).
      if (!upto.length || upto[upto.length - 1].lapNumber !== n) continue;

      const raceTime = upto.reduce((sum, l) => sum + (l.lapDuration || 0), 0);
      const thisLap = upto[upto.length - 1];
      rows.push({
        driverNumber,
        lapNumber: n,
        lapDuration: thisLap.lapDuration,
        raceTime: Number(raceTime.toFixed(3)),
        isPitOutLap: thisLap.isPitOutLap,
      });
    }

    // Sort by cumulative race time, then attach position + gap to leader.
    rows.sort((a, b) => a.raceTime - b.raceTime);
    byLap[String(n)] = rows.map((row, index) => ({
      ...row,
      position: index + 1,
      gapToLeader: index === 0 ? 0 : Number((row.raceTime - rows[0].raceTime).toFixed(3)),
    }));
  }

  return { maxLap, byLap };
}

// Write public/data/laps/{year}/index.json listing every race pack in that year.
function writeYearIndex(year) {
  const dir = path.join(OUT_ROOT, String(year));
  if (!existsSync(dir)) return null;

  const races = readdirSync(dir)
    .filter((name) => name.endsWith("-race.json"))
    .map((name) => {
      const circuitId = name.replace(/-race\.json$/, "");
      try {
        const pack = JSON.parse(readFileSync(path.join(dir, name), "utf8"));
        return {
          circuitId,
          path: `/data/laps/${year}/${name}`,
          meetingName: pack.meeting?.meetingName ?? null,
          dateStart: pack.meeting?.dateStart ?? null,
          lapCount: pack.lapCount ?? null,
          driverCount: pack.driverCount ?? null,
        };
      } catch {
        return { circuitId, path: `/data/laps/${year}/${name}` };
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

// Write public/data/laps/index.json summarizing every year folder.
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

// Refresh both the year index and the root index after an ingest run.
function writeIndex(year) {
  writeYearIndex(year);
  writeRootIndex();
}

// Fetch one meeting's Race session, slim it, and write {circuitId}-race.json.
async function ingestRace({ year, circuitId, meeting, force }) {
  const outDir = path.join(OUT_ROOT, String(year));
  mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, `${circuitId}-race.json`);

  // Skip existing packs unless --force asks to rewrite them.
  if (!force && existsSync(outPath)) {
    console.log(`SKIP ${circuitId} (exists)`);
    return { circuitId, status: "skipped" };
  }

  // Find the Race session under this meeting key.
  const sessions = await openf1(`/sessions?meeting_key=${meeting.meeting_key}`);
  const race = sessions.find((s) => s.session_name === "Race");
  if (!race) {
    console.log(`SKIP ${circuitId} - no Race session`);
    return { circuitId, status: "no-race" };
  }

  // Sequential on purpose - avoids bursting the per-second cap.
  const driversRaw = await openf1(`/drivers?session_key=${race.session_key}`);
  const lapsRaw = await openf1(`/laps?session_key=${race.session_key}`);

  if (!Array.isArray(driversRaw) || !driversRaw.length) {
    console.log(`SKIP ${circuitId} - no drivers`);
    return { circuitId, status: "no-drivers" };
  }
  if (!Array.isArray(lapsRaw) || !lapsRaw.length) {
    console.log(`SKIP ${circuitId} - no laps`);
    return { circuitId, status: "no-laps" };
  }

  // Slim payloads and build the by-lap standings table for the UI.
  const drivers = driversRaw.map(slimDriver);
  const laps = lapsRaw.map(slimLap);
  const { maxLap, byLap } = buildByLap(laps);

  const payload = {
    version: 1,
    source: "https://openf1.org/",
    fetchedAt: new Date().toISOString(),
    year,
    circuitId,
    session: "Race",
    meeting: {
      meetingKey: meeting.meeting_key,
      meetingName: meeting.meeting_name,
      location: meeting.location,
      circuitShortName: meeting.circuit_short_name,
      countryName: meeting.country_name,
      dateStart: meeting.date_start,
    },
    sessionMeta: {
      sessionKey: race.session_key,
      sessionName: race.session_name,
      dateStart: race.date_start,
      dateEnd: race.date_end,
    },
    driverCount: drivers.length,
    lapRowCount: laps.length,
    lapCount: maxLap,
    drivers,
    laps,
    byLap,
  };

  writeFileSync(outPath, `${JSON.stringify(payload)}\n`, "utf8");
  const sizeKb = (Buffer.byteLength(JSON.stringify(payload)) / 1024).toFixed(1);
  console.log(`WROTE ${path.relative(ROOT, outPath)} · ${drivers.length} drivers · ${maxLap} laps · ~${sizeKb} KB`);
  return { circuitId, status: "wrote", lapCount: maxLap };
}

async function main() {
  // Parse CLI: year, optional single circuit, --all / --force.
  const year = Number(argValue("year", "2025"));
  const circuitFilter = argValue("circuit");
  const all = hasFlag("all") || !circuitFilter;
  const force = hasFlag("force");

  if (!Number.isFinite(year) || year < 2023) {
    throw new Error("OpenF1 lap history starts around 2023. Use --year=2023 or later.");
  }

  if (!existsSync(DATA_PATH)) {
    throw new Error("Missing src/data/f1-data.json - run npm run ingest:f1db first");
  }

  // Local circuits give us stable Trackroom ids when matching OpenF1 meetings.
  const localCircuits = JSON.parse(readFileSync(DATA_PATH, "utf8")).circuits || [];
  console.log(`Season ingest year=${year} mode=${all ? "all" : circuitFilter} force=${force}`);

  const meetings = await openf1(`/meetings?year=${year}`);
  if (!Array.isArray(meetings) || !meetings.length) {
    throw new Error(`No OpenF1 meetings for ${year}`);
  }

  // Chronological order keeps the season index dates sensible.
  const sorted = [...meetings].sort((a, b) => String(a.date_start).localeCompare(String(b.date_start)));
  const jobs = [];

  // Build candidate jobs (full-season path filters loosely; single-circuit refined later).
  for (const meeting of sorted) {
    const circuitId = matchCircuitId(meeting, localCircuits);

    if (!all && circuitId !== circuitFilter && normalize(meeting.meeting_name).indexOf(normalize(circuitFilter)) === -1) {
      // Allow explicit --circuit=hungary even if matching uses aliases
      const score = meetingScore(meeting, {
        id: circuitFilter,
        city: argValue("city", ""),
        circuitId: circuitFilter,
        shortName: circuitFilter,
        name: circuitFilter,
      });
      if (score < 8 && circuitId !== circuitFilter) continue;
      if (circuitId !== circuitFilter && score < 8) continue;
    }

    if (!all) {
      const wanted = localCircuits.find((c) => c.id === circuitFilter) || {
        id: circuitFilter,
        city: argValue("city", ""),
        circuitId: circuitFilter,
        shortName: circuitFilter,
        name: circuitFilter,
      };
      const score = meetingScore(meeting, wanted);
      if (score < 5 && circuitId !== circuitFilter) continue;
      if (matchCircuitId(meeting, [wanted]) !== circuitFilter && circuitId !== circuitFilter && score < 8) continue;
    }

    jobs.push({ meeting, circuitId: all ? circuitId : circuitFilter || circuitId });
  }

  // De-dupe by circuitId keeping earliest meeting (should be unique per round).
  const seen = new Set();
  const uniqueJobs = [];
  for (const job of jobs) {
    if (!all) {
      // single-circuit mode: keep best-scoring meeting only
      continue;
    }
    if (seen.has(job.circuitId)) continue;
    seen.add(job.circuitId);
    uniqueJobs.push(job);
  }

  let queue = uniqueJobs;

  // Single-circuit mode: pick the highest-scoring meeting for --circuit=.
  if (!all) {
    let best = null;
    let bestScore = 0;
    const wanted = localCircuits.find((c) => c.id === circuitFilter) || {
      id: circuitFilter,
      city: argValue("city", ""),
      circuitId: circuitFilter,
      shortName: circuitFilter,
      name: circuitFilter,
    };

    for (const meeting of sorted) {
      const score = meetingScore(meeting, wanted);
      if (score > bestScore) {
        best = meeting;
        bestScore = score;
      }
    }

    if (!best || bestScore < 5) throw new Error(`No meeting matched --circuit=${circuitFilter}`);
    queue = [{ meeting: best, circuitId: circuitFilter }];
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

  // Refresh indexes so the app can discover new packs without a full scan.
  writeIndex(year);

  const wrote = results.filter((r) => r.status === "wrote").length;
  const skipped = results.filter((r) => r.status === "skipped").length;
  console.log(`\nDone year=${year}: wrote=${wrote} skipped=${skipped} other=${results.length - wrote - skipped}`);
}

// Run and set a non-zero exit code on failure (without throwing after catch).
main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
