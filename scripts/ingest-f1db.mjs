/**
 * Ingest F1DB release JSON + Jules Roy / F1DB circuit SVGs into Trackroom.
 * No API keys. Uses GitHub release downloads + raw file URLs.
 *
 * Usage: node scripts/ingest-f1db.mjs
 */

// Filesystem helpers for cache checks, zip downloads, and writing JSON outputs.
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

// Stream a fetch body straight to disk when downloading the zip or SVGs.
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";

// Shell out to tar (or PowerShell Expand-Archive) to unpack the F1DB zip.
import { execFileSync } from "node:child_process";

// Resolve folders relative to this script / the project root.
import path from "node:path";
import { fileURLToPath } from "node:url";

// Project layout: cache for raw F1DB, public SVGs, and src/data outputs.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const CACHE = path.join(ROOT, ".cache");
const F1DB_DIR = path.join(CACHE, "f1db");
const SVG_DIR = path.join(ROOT, "public", "circuits");
const OUT_JSON = path.join(ROOT, "src", "data", "f1-data.json");

// Pin the F1DB release and the live grid year this ingest builds for.
const RELEASE = "v2026.11.0";
const SEASON = 2026;

/** Completed championship seasons only (exclude the live `SEASON` grid year). */
const ARCHIVE_MAX_YEAR = SEASON - 1;

// Download URLs for the split JSON zip and the circuit SVG CDN.
const ZIP_URL = `https://github.com/f1db/f1db/releases/download/${RELEASE}/f1db-json-splitted.zip`;
const ZIP_PATH = path.join(CACHE, "f1db-json-splitted.zip");
const SVG_BASE =
  "https://raw.githubusercontent.com/julesr0y/f1-circuits-svg/main/circuits/minimal/white-outline";

// Brand colors / short logos used by the UI when F1DB has no styling fields.
const TEAM_COLORS = {
  mercedes: { color: "#00d2be", secondary: "#82f4e4", logo: "M" },
  ferrari: { color: "#ff3b30", secondary: "#ffb4a8", logo: "F" },
  mclaren: { color: "#ff8700", secondary: "#ffc46b", logo: "M" },
  "red-bull": { color: "#3671c6", secondary: "#a8c8ff", logo: "RB" },
  "racing-bulls": { color: "#6692ff", secondary: "#c6d6ff", logo: "VB" },
  alpine: { color: "#ff87bc", secondary: "#ffd0e6", logo: "A" },
  haas: { color: "#b6babd", secondary: "#f0f2f4", logo: "H" },
  audi: { color: "#f50537", secondary: "#ff90a5", logo: "AU" },
  williams: { color: "#64c4ff", secondary: "#c8ebff", logo: "W" },
  "aston-martin": { color: "#229971", secondary: "#8ce0c0", logo: "AM" },
  cadillac: { color: "#d7d7d7", secondary: "#fff5bf", logo: "C" },
};

// Display short names for the team book / cards (marketing style, not F1DB ids).
const SHORT_NAMES = {
  mercedes: "MERCEDES-AMG",
  ferrari: "SCUDERIA FERRARI",
  mclaren: "McLAREN RACING",
  "red-bull": "ORACLE RED BULL",
  "racing-bulls": "VISA CASH APP RB",
  alpine: "BWT ALPINE",
  haas: "MONEYGRAM HAAS",
  audi: "AUDI REVOLUT",
  williams: "ATLASSIAN WILLIAMS",
  "aston-martin": "ASTON MARTIN",
  cadillac: "CADILLAC F1",
};

// Read one F1DB JSON file from the extracted cache folder.
function readJson(name) {
  return JSON.parse(readFileSync(path.join(F1DB_DIR, name), "utf8"));
}

// Download a remote URL into dest, creating parent folders as needed.
async function download(url, dest) {
  mkdirSync(path.dirname(dest), { recursive: true });
  console.log("GET", url);
  const res = await fetch(url, {
    headers: { "User-Agent": "TrackroomIngest/1.0 (+https://github.com/f1db/f1db)" },
  });
  if (!res.ok) throw new Error(`Download failed ${res.status} ${url}`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(dest));
}

// Confirm the extracted F1DB files are present (used when zip step was skipped).
function ensureF1db() {
  if (existsSync(path.join(F1DB_DIR, "f1db-races.json"))) {
    console.log("Using cached F1DB at", F1DB_DIR);
    return;
  }
  throw new Error("F1DB cache missing. Re-run after download step.");
}

// Download the release zip if needed, then extract it into .cache/f1db.
async function ensureZip() {
  mkdirSync(CACHE, { recursive: true });

  // Fetch the zip only when it is not already on disk.
  if (!existsSync(ZIP_PATH)) {
    await download(ZIP_URL, ZIP_PATH);
  }

  // Extract when the key races file is missing (fresh cache or failed unpack).
  if (!existsSync(path.join(F1DB_DIR, "f1db-races.json"))) {
    mkdirSync(F1DB_DIR, { recursive: true });
    console.log("Extracting", ZIP_PATH);

    // Prefer tar (works on macOS/Linux and modern Windows); fall back to PowerShell.
    try {
      execFileSync("tar", ["-xf", ZIP_PATH, "-C", F1DB_DIR], { stdio: "inherit" });
    } catch {
      execFileSync(
        "powershell",
        ["-Command", `Expand-Archive -Path '${ZIP_PATH}' -DestinationPath '${F1DB_DIR}' -Force`],
        { stdio: "inherit" },
      );
    }
  }
}

// Build a 1-2 letter initials string from a person's full name.
function initials(name) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

/** Career highlights from F1DB cumulative fields (skip zeros). */
function buildDriverAchievements(person) {
  if (!person) return [];

  // Map F1DB totals into UI-friendly key/label/value rows.
  const rows = [
    { key: "wdc", label: "WDC titles", value: person.totalChampionshipWins },
    { key: "wins", label: "Race wins", value: person.totalRaceWins },
    { key: "poles", label: "Pole positions", value: person.totalPolePositions },
    { key: "podiums", label: "Podiums", value: person.totalPodiums },
    { key: "fl", label: "Fastest laps", value: person.totalFastestLaps },
    { key: "starts", label: "Race starts", value: person.totalRaceStarts },
    { key: "sprint", label: "Sprint wins", value: person.totalSprintRaceWins },
    { key: "slams", label: "Grand slams", value: person.totalGrandSlams },
    { key: "dotd", label: "Driver of the Day", value: person.totalDriverOfTheDay },
  ];

  // Drop zero stats so the UI only shows meaningful career numbers.
  return rows
    .filter((row) => Number(row.value) > 0)
    .map((row) => ({ key: row.key, label: row.label, value: Number(row.value) }));
}

// Turn a race date into a weekend range label like "20-22 JUN".
function simpleDateLabel(dateStr) {
  const d = new Date(`${dateStr}T12:00:00Z`);
  const start = new Date(d);
  start.setUTCDate(d.getUTCDate() - 2);
  const startDay = String(start.getUTCDate()).padStart(2, "0");
  const endDay = String(d.getUTCDate()).padStart(2, "0");
  const month = d.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }).toUpperCase();

  // Same month: "20-22 JUN". Crossing months: "30 MAY-01 JUN".
  if (start.getUTCMonth() === d.getUTCMonth()) return `${startDay}-${endDay} ${month}`;
  const startMonth = start
    .toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })
    .toUpperCase();
  return `${startDay} ${startMonth}-${endDay} ${month}`;
}

// Short calendar label for lists (e.g. "Jun 22").
function shortWhen(dateStr) {
  const d = new Date(`${dateStr}T12:00:00Z`);
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

// Convert "14:00:00" style race times into "2:00 PM UTC" for display.
function formatRaceTime(timeStr) {
  if (!timeStr) return null;
  const [hh, mm] = timeStr.split(":").map(Number);
  if (Number.isNaN(hh)) return timeStr;
  const hour12 = ((hh + 11) % 12) + 1;
  const suffix = hh >= 12 ? "PM" : "AM";
  return `${hour12}:${String(mm ?? 0).padStart(2, "0")} ${suffix} UTC`;
}

// Whole days from "today" until a race date (negative means already raced).
function daysUntil(dateStr, today = new Date()) {
  const target = new Date(`${dateStr}T12:00:00Z`);
  const base = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const dest = Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), target.getUTCDate());
  return Math.round((dest - base) / 86400000);
}

// Download each circuit layout SVG once into public/circuits (skip if cached).
async function downloadSvgs(layoutIds) {
  mkdirSync(SVG_DIR, { recursive: true });

  for (const layoutId of layoutIds) {
    const dest = path.join(SVG_DIR, `${layoutId}.svg`);

    if (existsSync(dest)) {
      console.log("SVG cached", layoutId);
      continue;
    }

    const url = `${SVG_BASE}/${layoutId}.svg`;
    try {
      await download(url, dest);
      // polite pacing under GitHub raw limits
      await new Promise((r) => setTimeout(r, 120));
    } catch (err) {
      console.warn("SVG missing", layoutId, err.message);
    }
  }
}

// Build the full Trackroom dataset object from the extracted F1DB JSON files.
function buildDataset() {
  // Index the reference tables by id for O(1) lookups while shaping teams/races.
  const constructors = Object.fromEntries(readJson("f1db-constructors.json").map((c) => [c.id, c]));
  const drivers = Object.fromEntries(readJson("f1db-drivers.json").map((d) => [d.id, d]));
  const countries = Object.fromEntries(readJson("f1db-countries.json").map((c) => [c.id, c]));
  const circuits = Object.fromEntries(readJson("f1db-circuits.json").map((c) => [c.id, c]));
  const grandsPrix = Object.fromEntries(readJson("f1db-grands-prix.json").map((g) => [g.id, g]));
  const chassis = Object.fromEntries(readJson("f1db-chassis.json").map((c) => [c.id, c]));
  const engines = Object.fromEntries(readJson("f1db-engines.json").map((e) => [e.id, e]));
  const engMfr = Object.fromEntries(
    readJson("f1db-engine-manufacturers.json").map((e) => [e.id, e]),
  );

  // Current-season constructor standings in championship order.
  const seasonConstructors = readJson("f1db-seasons-constructors.json")
    .filter((x) => x.year === SEASON)
    .sort((a, b) => a.positionNumber - b.positionNumber);

  // Entrant links for this season (teams, race drivers, cars, engines).
  const entrantConstructors = readJson("f1db-seasons-entrants-constructors.json").filter(
    (x) => x.year === SEASON,
  );
  const entrantDrivers = readJson("f1db-seasons-entrants-drivers.json").filter(
    (x) => x.year === SEASON && !x.testDriver,
  );
  const entrantChassis = readJson("f1db-seasons-entrants-chassis.json").filter(
    (x) => x.year === SEASON,
  );
  const entrantEngines = readJson("f1db-seasons-entrants-engines.json").filter(
    (x) => x.year === SEASON,
  );

  // Driver standings map so each roster entry can show points / position.
  const driverStandings = readJson("f1db-seasons-driver-standings.json").filter(
    (x) => x.year === SEASON,
  );
  const driverPoints = Object.fromEntries(driverStandings.map((d) => [d.driverId, d]));

  // Calendar for the live season, sorted by round number.
  const races = readJson("f1db-races.json")
    .filter((r) => r.year === SEASON)
    .sort((a, b) => a.round - b.round);

  // "Upcoming" is the next race still on/after today, else the season finale.
  const today = new Date();
  let upcoming = races.find((r) => daysUntil(r.date, today) >= 0) ?? races[races.length - 1];

  // Shape each constructor into the team object the React app expects.
  const teams = seasonConstructors.map((standing) => {
    const id = standing.constructorId;
    const meta = constructors[id];
    const colors = TEAM_COLORS[id] ?? { color: "#8d969a", secondary: "#d0d5d8", logo: meta?.name?.[0] ?? "?" };
    const link = entrantConstructors.find((e) => e.constructorId === id);
    const chassisLink = entrantChassis.find((e) => e.constructorId === id);
    const engineLink = entrantEngines.find((e) => e.constructorId === id);
    const chassisMeta = chassis[chassisLink?.chassisId];
    const engineMeta = engines[engineLink?.engineId];

    // Prefer a cleaned engine full name, else the manufacturer name.
    const engineName =
      engineMeta?.fullName?.replace(/\s+1\.6 V6 T H$/, "") ??
      engMfr[link?.engineManufacturerId]?.name ??
      "Unknown";

    // Build the team's race drivers with standings, nationality, and achievements.
    const teamDrivers = entrantDrivers
      .filter((d) => d.constructorId === id)
      .map((d) => {
        const person = drivers[d.driverId];
        const standingRow = driverPoints[d.driverId];
        const country = countries[person?.nationalityCountryId];
        return {
          id: d.driverId,
          name: person?.name ?? d.driverId,
          short: person?.abbreviation ?? initials(person?.name ?? d.driverId),
          number: Number(person?.permanentNumber) || 0,
          country: country?.alpha3Code ?? "UNK",
          points: standingRow?.points ?? 0,
          initials: initials(person?.name ?? d.driverId),
          tag: standingRow?.positionNumber ? `P${standingRow.positionNumber}` : "-",
          position: standingRow?.positionNumber ?? 99,
          achievements: buildDriverAchievements(person),
        };
      })
      .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));

    // rough form sparkline from points share
    const pts = standing.totalPoints ?? 0;
    const form = [0.55, 0.7, 0.62, 0.8, 0.68].map((f) =>
      Math.max(4, Math.round(Math.min(100, pts * f * 0.35 + 8))),
    );

    return {
      id,
      name: meta?.name ?? id,
      shortName: SHORT_NAMES[id] ?? (meta?.name ?? id).toUpperCase(),
      logo: colors.logo,
      color: colors.color,
      secondary: colors.secondary,
      engine: engineName,
      engineManufacturerId: link?.engineManufacturerId ?? engineLink?.engineManufacturerId ?? "",
      car: chassisMeta?.name ?? "-",
      chassis: chassisMeta?.fullName ?? chassisMeta?.name ?? "-",
      weight: "768 kg",
      position: standing.positionNumber,
      points: standing.totalPoints ?? 0,
      form,
      drivers: teamDrivers,
    };
  });

  // Shape each race weekend into a circuit row for the schedule / map UI.
  const circuitRows = races.map((race) => {
    const circuit = circuits[race.circuitId];
    const gp = grandsPrix[race.grandPrixId];
    const country = countries[circuit?.countryId ?? gp?.countryId];
    const delta = daysUntil(race.date, today);

    // Status: already run, the next event, or still upcoming later.
    let status = "upcoming";
    if (delta < 0) status = "complete";
    else if (race.id === upcoming.id) status = "next";

    return {
      id: race.grandPrixId,
      raceId: race.id,
      round: race.round,
      name: gp?.fullName ?? `${gp?.name ?? race.grandPrixId} Grand Prix`,
      shortName: gp?.name ?? race.grandPrixId,
      country: country?.alpha3Code ?? gp?.abbreviation ?? "UNK",
      city: circuit?.placeName ?? circuit?.name ?? race.circuitId,
      date: race.date,
      dateLabel: simpleDateLabel(race.date),
      when: shortWhen(race.date),
      time: race.time ?? null,
      timeLabel: formatRaceTime(race.time),
      status,
      sprint: Boolean(race.sprintRaceDate),
      circuitId: race.circuitId,
      layoutId: race.circuitLayoutId,
      svg: `/circuits/${race.circuitLayoutId}.svg`,
      length: `${Number(race.courseLength).toFixed(2)} km`,
      lengthKm: Number(race.courseLength),
      laps: race.laps,
      distance: `${Number(race.distance).toFixed(3)} km`,
      turns: race.turns,
      tagline: `${circuit?.fullName ?? circuit?.name ?? race.circuitId} · ${race.direction?.toLowerCase() ?? "race"} · ${race.circuitType?.toLowerCase() ?? "circuit"}`,
    };
  });

  // Load full historical tables for the archive seasons section.
  const entrantsAll = readJson("f1db-seasons-entrants-drivers.json");
  const constructorStandingsAll = readJson("f1db-seasons-constructor-standings.json");
  const driverStandingsAll = readJson("f1db-seasons-driver-standings.json");
  const racesAll = readJson("f1db-races.json");

  // Unique completed years (newest first), excluding the live SEASON year.
  const archiveYears = [
    ...new Set(
      driverStandingsAll
        .map((row) => row.year)
        .filter((year) => Number.isFinite(year) && year <= ARCHIVE_MAX_YEAR),
    ),
  ].sort((a, b) => b - a);

  // One archive card per year: champion, constructor, full driver standings, short copy.
  const seasons = archiveYears.map((year) => {
    const constructorTable = constructorStandingsAll
      .filter((x) => x.year === year)
      .sort((a, b) => (a.positionDisplayOrder ?? a.positionNumber ?? 9999) - (b.positionDisplayOrder ?? b.positionNumber ?? 9999));
    const driverTable = driverStandingsAll
      .filter((x) => x.year === year)
      .sort((a, b) => (a.positionDisplayOrder ?? a.positionNumber ?? 9999) - (b.positionDisplayOrder ?? b.positionNumber ?? 9999));

    // Prefer the championshipWon flag, else P1, else the first row.
    const championRow = driverTable.find((d) => d.championshipWon) ?? driverTable.find((d) => d.positionNumber === 1) ?? driverTable[0];
    const constructorRow = constructorTable.find((c) => c.championshipWon) ?? constructorTable.find((c) => c.positionNumber === 1) ?? constructorTable[0];
    const yearRaces = racesAll.filter((r) => r.year === year);
    const champion = drivers[championRow?.driverId];
    const constructor = constructors[constructorRow?.constructorId];
    const yearEntrants = entrantsAll.filter((d) => d.year === year && !d.testDriver);

    return {
      year,
      champion: champion?.name ?? "-",
      constructor: constructor?.name ?? "-",
      constructorPoints: constructorRow?.points ?? 0,
      rounds: yearRaces.length,
      headline:
        year === 2025
          ? "A first title, earned in the final stretch."
          : year === 2024
            ? "The championship was decided early. The constructors’ fight was not."
            : `${constructor?.name ?? "The grid"} wrote another chapter in ${year}.`,
      note: `${champion?.name ?? "Champion"} took the drivers’ crown; ${constructor?.name ?? "constructors"} led the team table with ${constructorRow?.points ?? 0} points across ${yearRaces.length} rounds.`,
      topDrivers: driverTable.map((row) => {
        const entrant = yearEntrants.find((d) => d.driverId === row.driverId);
        const position =
          typeof row.positionNumber === "number"
            ? row.positionNumber
            : row.positionText ?? null;
        return {
          position,
          name: drivers[row.driverId]?.name ?? row.driverId,
          team: constructors[entrant?.constructorId]?.name ?? "-",
          points: row.points ?? 0,
        };
      }),
    };
  });

  // Days until the next (or last) race for the countdown UI.
  const delta = daysUntil(upcoming.date, today);

  return {
    season: SEASON,
    snapshotLabel: `F1DB ${RELEASE}`,
    source: {
      f1db: `https://github.com/f1db/f1db/releases/tag/${RELEASE}`,
      circuits: "https://github.com/julesr0y/f1-circuits-svg",
      license: "CC BY 4.0",
    },
    upcomingCircuitId: upcoming.grandPrixId,
    countdownDays: delta,
    teams,
    circuits: circuitRows,
    seasons,
  };
}

async function main() {
  // Ensure F1DB JSON is on disk (download+extract, or trust the existing cache).
  if (!existsSync(path.join(F1DB_DIR, "f1db-races.json"))) {
    await ensureZip();
  } else {
    ensureF1db();
  }

  // Build the dataset, then fetch any missing circuit SVGs for this calendar.
  const data = buildDataset();
  const layoutIds = [...new Set(data.circuits.map((c) => c.layoutId))];
  await downloadSvgs(layoutIds);

  // Preserve enrichments from prior ingests (wiki, headshots) when re-running F1DB.
  if (existsSync(OUT_JSON)) {
    try {
      const previous = JSON.parse(readFileSync(OUT_JSON, "utf8"));
      const prevTeams = new Map((previous.teams ?? []).map((team) => [team.id, team]));

      for (const team of data.teams) {
        const prior = prevTeams.get(team.id);
        if (!prior) continue;

        // Keep team-level Wikipedia blocks from the cars ingest.
        if (prior.wiki) team.wiki = prior.wiki;

        for (const driver of team.drivers ?? []) {
          const priorDriver = (prior.drivers ?? []).find((item) => item.id === driver.id);
          if (!priorDriver) continue;

          // Keep headshots / driver wiki / achievements if the new build lacks them.
          if (priorDriver.headshot) driver.headshot = priorDriver.headshot;
          if (priorDriver.wiki) driver.wiki = priorDriver.wiki;
          if (priorDriver.achievements?.length && !driver.achievements?.length) {
            driver.achievements = priorDriver.achievements;
          }
        }
      }

      // Merge source credits, but always keep this run's F1DB release URL.
      if (previous.source) {
        data.source = { ...data.source, ...previous.source, f1db: data.source.f1db };
      }

      // Preserve "+ OpenF1 / Wikipedia" extras on the snapshot label when present.
      if (typeof previous.snapshotLabel === "string" && previous.snapshotLabel.includes("+")) {
        const extras = previous.snapshotLabel.replace(/^F1DB\s+\S+\s*/, "").trim();
        if (extras) data.snapshotLabel = `${data.snapshotLabel} ${extras}`.trim();
      }
    } catch {
      /* keep freshly built dataset */
    }
  }

  // Write the main application dataset.
  mkdirSync(path.dirname(OUT_JSON), { recursive: true });
  writeFileSync(OUT_JSON, `${JSON.stringify(data, null, 2)}\n`, "utf8");

  console.log(
    `Wrote ${OUT_JSON} (${data.teams.length} teams, ${data.circuits.length} circuits, ${data.seasons.length} archive seasons, upcoming=${data.upcomingCircuitId})`,
  );
}

// Run the ingest and exit non-zero on any failure.
main().catch((err) => {
  console.error(err);
  process.exit(1);
});
