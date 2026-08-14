/**
 * Fetch OpenF1 driver headshots once, cache locally, merge into f1-data.json.
 * Runtime app never calls OpenF1 - only static /drivers/*.png files.
 *
 * Rate-limit friendly:
 * - 1 OpenF1 request total
 * - image downloads paced (~350ms apart) from media CDN, not OpenF1
 */

// Bring in filesystem helpers so we can read JSON, write images, and check caches.
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

// pipeline + Readable let us stream an HTTP body straight to a file on disk.
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";

// path + fileURLToPath let us resolve folders relative to this script file.
import path from "node:path";
import { fileURLToPath } from "node:url";

// Figure out where this script lives, then walk up to the project root.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

// Inputs and outputs: team/driver JSON, public PNG folder, and a small meta cache.
const DATA_PATH = path.join(ROOT, "src", "data", "f1-data.json");
const OUT_DIR = path.join(ROOT, "public", "drivers");
const META_PATH = path.join(ROOT, "src", "data", "openf1-headshots.json");

// One OpenF1 endpoint for the latest session roster (includes headshot URLs).
const OPENF1_URL = "https://api.openf1.org/v1/drivers?session_key=latest";

// Identify ourselves politely when calling OpenF1 or the image CDN.
const UA = "TrackroomIngest/1.0 (static headshot cache; 1 req)";

// Tiny helper: pause between image downloads so we do not burst the CDN.
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// Download a remote URL into a local file using a streaming pipeline.
async function download(url, dest) {
  const res = await fetch(url, { headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(dest));
}

// Normalize names so accents, punctuation, and casing do not break matching.
function normalizeName(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// Match a local driver to an OpenF1 record: number first, then acronym, then name.
function matchDriver(local, remoteList) {
  // Prefer car number when it lines up, because that is usually unique on the grid.
  const byNumber = remoteList.find((r) => Number(r.driver_number) === Number(local.number));
  if (byNumber?.headshot_url) return byNumber;

  // Fall back to three-letter acronym (VER, NOR, etc.).
  const byAcronym = remoteList.find(
    (r) => String(r.name_acronym || "").toUpperCase() === String(local.short || "").toUpperCase(),
  );
  if (byAcronym?.headshot_url) return byAcronym;

  // Last resort: fuzzy name compare after normalization.
  const localName = normalizeName(local.name);
  return remoteList.find((r) => {
    const full = normalizeName(`${r.first_name} ${r.last_name}`);
    const fullCaps = normalizeName(r.full_name);
    return full === localName || fullCaps === localName || full.includes(localName) || localName.includes(full);
  });
}

// Copy headshot paths from a previous meta cache onto the live f1-data.json teams.
function applyCachedMeta(data, meta) {
  const byId = new Map((meta.drivers || []).map((d) => [d.id, d]));
  let applied = 0;

  for (const team of data.teams) {
    for (const driver of team.drivers) {
      const hit = byId.get(driver.id);

      // Only reuse the path if the PNG still exists under public/.
      if (hit?.local && existsSync(path.join(ROOT, "public", hit.local.replace(/^\//, "")))) {
        driver.headshot = hit.local;
        applied += 1;
      }
    }
  }

  return applied;
}

async function main() {
  // We need the base dataset from the F1DB ingest before we can attach headshots.
  if (!existsSync(DATA_PATH)) {
    throw new Error("Missing src/data/f1-data.json - run npm run ingest:f1db first");
  }

  // Make sure the public/drivers folder exists for PNG writes.
  mkdirSync(OUT_DIR, { recursive: true });

  // Load the current Trackroom dataset and check for a --force refresh flag.
  const data = JSON.parse(readFileSync(DATA_PATH, "utf8"));
  const force = process.argv.includes("--force");

  // Reuse last OpenF1 payload mapping when local images exist - 0 API calls.
  if (!force && existsSync(META_PATH)) {
    const meta = JSON.parse(readFileSync(META_PATH, "utf8"));
    const applied = applyCachedMeta(data, meta);
    const expected = data.teams.reduce((n, t) => n + t.drivers.length, 0);

    // If every driver already has a cached headshot file, write and exit early.
    if (applied >= expected) {
      if (!data.source) data.source = {};
      data.source.openf1 = "https://openf1.org/";

      if (!String(data.snapshotLabel || "").includes("OpenF1")) {
        data.snapshotLabel = `${data.snapshotLabel} + OpenF1 headshots`;
      }

      writeFileSync(DATA_PATH, `${JSON.stringify(data, null, 2)}\n`, "utf8");
      console.log(`Using cached headshots (${applied}/${expected}) - 0 OpenF1 requests`);
      console.log("Pass --force to refresh from OpenF1");
      return;
    }
  }

  // One OpenF1 request for the whole grid (rate-limit friendly by design).
  console.log("OpenF1: 1 request →", OPENF1_URL);
  const res = await fetch(OPENF1_URL, { headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`OpenF1 failed ${res.status}`);
  const remoteDrivers = await res.json();
  console.log(`OpenF1 returned ${remoteDrivers.length} drivers`);

  // Track every successful match so we can write a meta cache for next time.
  const map = [];

  // Walk every team/driver and download or reuse their headshot PNG.
  for (const team of data.teams) {
    for (const driver of team.drivers) {
      const remote = matchDriver(driver, remoteDrivers);

      // No usable OpenF1 URL means we clear the field and move on.
      if (!remote?.headshot_url) {
        console.warn("No headshot match for", driver.name);
        driver.headshot = null;
        continue;
      }

      // File name is the stable driver id (or a slug of the display name).
      const fileName = `${driver.id || normalizeName(driver.name).replace(/\s+/g, "-")}.png`;
      const dest = path.join(OUT_DIR, fileName);
      const localPath = `/drivers/${fileName}`;

      // Download only when the PNG is missing; otherwise reuse disk cache.
      if (!existsSync(dest)) {
        console.log("GET image", driver.name);
        await download(remote.headshot_url, dest);
        await sleep(350);
      } else {
        console.log("cached", fileName);
      }

      // Point the live dataset at the static public path.
      driver.headshot = localPath;
      map.push({
        id: driver.id,
        name: driver.name,
        openf1Number: remote.driver_number,
        acronym: remote.name_acronym,
        source: remote.headshot_url,
        local: localPath,
      });
    }
  }

  // Credit OpenF1 in the dataset source block and snapshot label.
  if (!data.source) data.source = {};
  data.source.openf1 = "https://openf1.org/";
  if (!String(data.snapshotLabel || "").includes("OpenF1")) {
    data.snapshotLabel = `${data.snapshotLabel} + OpenF1 headshots`;
  }

  // Persist the merged dataset plus a meta file for zero-request reruns.
  writeFileSync(DATA_PATH, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  writeFileSync(
    META_PATH,
    `${JSON.stringify(
      {
        fetchedAt: new Date().toISOString(),
        openf1Requests: 1,
        matched: map.length,
        drivers: map,
      },
      null,
      2,
    )}\n`,
    "utf8",
  );

  console.log(`Merged ${map.length} headshots into f1-data.json (0 OpenF1 calls at runtime)`);
}

// Run the ingest and surface any failure to the shell.
main().catch((err) => {
  console.error(err);
  process.exit(1);
});
