/**
 * Fetch Wikipedia driver bios and lead profile images once.
 * Runtime app never calls Wikipedia - only local JSON fields.
 *
 * Rate-limit friendly:
 * - Proper User-Agent
 * - 1 Wikipedia API call per driver (summary only - no imageinfo)
 * - ~1.8s pacing between calls + retry/backoff on 429
 * - Cache short-circuit -> 0 requests unless --force
 */

// Filesystem helpers for reading/writing the Trackroom JSON caches.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

// path + fileURLToPath resolve folders relative to this script.
import path from "node:path";
import { fileURLToPath } from "node:url";

// Project root and the two JSON files this ingest reads/writes.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DATA_PATH = path.join(ROOT, "src", "data", "f1-data.json");
const META_PATH = path.join(ROOT, "src", "data", "wikipedia-drivers.json");

// Wikipedia asks for a descriptive User-Agent; we reuse it on every call.
const UA =
  "TrackroomIngest/1.0 (static F1 driver cache; https://github.com/local/trackroom; trackroom-ingest@example.com)";

// Pause between drivers so we stay polite under Wikipedia rate limits.
const SLEEP_MS = 1800;

/** Manual overrides when the display name is not the Wikipedia title. */
const WIKI_TITLES = {
  "kimi-antonelli": "Andrea Kimi Antonelli",
  "george-russell": "George Russell (racing driver)",
  "carlos-sainz-jr": "Carlos Sainz Jr.",
  "nico-hulkenberg": "Nico Hülkenberg",
  "sergio-perez": "Sergio Pérez",
};

// Tiny helper: wait ms milliseconds before continuing.
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// Pick the Wikipedia article title for a driver (override map, else display name).
function wikiTitleFor(driver) {
  return WIKI_TITLES[driver.id] || driver.name;
}

// Fetch a Wikipedia URL with backoff if we hit HTTP 429 (too many requests).
async function wikiFetch(url, attempt = 1) {
  const res = await fetch(url, {
    headers: {
      "User-Agent": UA,
      "Api-User-Agent": UA,
      Accept: "application/json",
    },
  });

  // On rate limit, wait longer each attempt, then retry (up to 4 tries).
  if (res.status === 429) {
    if (attempt >= 4) {
      throw new Error(`Wikipedia rate limited (429) after ${attempt} attempts: ${url}`);
    }
    const wait = SLEEP_MS * attempt * 2;
    console.warn(`429 - backing off ${wait}ms (attempt ${attempt})`);
    await sleep(wait);
    return wikiFetch(url, attempt + 1);
  }

  return res;
}

// Call the REST summary endpoint for one article title.
async function fetchSummary(title) {
  const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
  const res = await wikiFetch(url);

  // Missing pages are not fatal; callers treat null as "no bio".
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Summary failed ${res.status} ${title}`);
  return res.json();
}

// Copy previously cached wiki fields onto every driver in f1-data.json.
function applyCached(data, meta) {
  const byId = new Map((meta.drivers || []).map((d) => [d.driverId, d]));
  let applied = 0;
  let total = 0;

  for (const team of data.teams) {
    for (const driver of team.drivers) {
      total += 1;
      const hit = byId.get(driver.id);

      // Require title, extract, and image before counting as a full cache hit.
      if (!hit?.title || !hit.extract || !hit.image) continue;

      driver.wiki = {
        title: hit.title,
        extract: hit.extract,
        url: hit.url,
        attribution: hit.attribution,
        image: hit.image,
      };
      applied += 1;
    }
  }

  return { applied, total };
}

async function main() {
  // Base dataset must exist before we can attach Wikipedia fields.
  if (!existsSync(DATA_PATH)) {
    throw new Error("Missing src/data/f1-data.json - run npm run ingest:f1db first");
  }

  // Load teams/drivers and flatten into a simple work list.
  const data = JSON.parse(readFileSync(DATA_PATH, "utf8"));
  const force = process.argv.includes("--force");
  const driversFlat = data.teams.flatMap((team) =>
    team.drivers.map((driver) => ({ teamId: team.id, driver })),
  );

  // Prefer the meta cache so reruns cost zero Wikipedia requests.
  if (!force && existsSync(META_PATH)) {
    const meta = JSON.parse(readFileSync(META_PATH, "utf8"));
    const { applied, total } = applyCached(data, meta);

    if (applied >= total) {
      writeFileSync(DATA_PATH, `${JSON.stringify(data, null, 2)}\n`, "utf8");
      console.log(`Using cached Wikipedia drivers (${applied}/${total}) - 0 Wikipedia requests`);
      console.log("Pass --force to refresh");
      return;
    }

    console.log(`Cache incomplete (${applied}/${total}) - fetching missing/all with pace`);
  }

  // Estimate wall-clock time from pacing so the operator knows what to expect.
  console.log(
    `Wikipedia driver ingest: ${driversFlat.length} summaries, ${SLEEP_MS}ms pacing (~${Math.ceil((driversFlat.length * SLEEP_MS) / 1000)}s)`,
  );

  // Collect per-driver meta rows while mutating the live dataset in place.
  const drivers = [];
  let apiCalls = 0;

  for (let i = 0; i < driversFlat.length; i += 1) {
    const { teamId, driver } = driversFlat[i];
    const sourceTitle = wikiTitleFor(driver);

    // One summary call per driver (title may differ from display name).
    console.log(`[${i + 1}/${driversFlat.length}] GET summary ${sourceTitle}`);
    const summary = await fetchSummary(sourceTitle);
    apiCalls += 1;

    // Missing article: clear wiki and still record a meta stub for debugging.
    if (!summary) {
      console.warn("Missing page", sourceTitle);
      driver.wiki = null;
      drivers.push({
        driverId: driver.id,
        teamId,
        title: null,
        extract: null,
        url: null,
        sourceTitle,
      });
      await sleep(SLEEP_MS);
      continue;
    }

    // Pull the lead paragraph, canonical page URL, and thumbnail/original image.
    const pageTitle = summary.title;
    const extract = summary.extract || "";
    const pageUrl =
      summary.content_urls?.desktop?.page ||
      `https://en.wikipedia.org/wiki/${encodeURIComponent(pageTitle.replace(/ /g, "_"))}`;
    const attribution = `Wikipedia · ${pageTitle}`;

    const image = summary.thumbnail?.source || summary.originalimage?.source || null;

    // Attach the wiki block the UI reads at runtime (no live Wikipedia calls).
    driver.wiki = {
      title: pageTitle,
      extract,
      url: pageUrl,
      attribution,
      image,
    };

    drivers.push({
      driverId: driver.id,
      teamId,
      title: pageTitle,
      extract,
      url: pageUrl,
      attribution,
      image,
      sourceTitle,
    });

    // Always pause between drivers (including after the last - cheap safety).
    await sleep(SLEEP_MS);
  }

  // Credit Wikipedia in sources / snapshot label for the merged dataset.
  if (!data.source) data.source = {};
  data.source.wikipedia = "https://en.wikipedia.org/";
  if (!String(data.snapshotLabel || "").includes("Wikipedia drivers")) {
    data.snapshotLabel = `${data.snapshotLabel} + Wikipedia drivers`;
  }

  // Write the live dataset and a meta cache for future zero-request runs.
  writeFileSync(DATA_PATH, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  writeFileSync(
    META_PATH,
    `${JSON.stringify(
      {
        fetchedAt: new Date().toISOString(),
        wikipediaRequests: apiCalls,
        sleepMs: SLEEP_MS,
        drivers,
      },
      null,
      2,
    )}\n`,
    "utf8",
  );

  // Summarize how many bios and images we actually got.
  const ok = drivers.filter((d) => d.extract).length;
  const withImages = drivers.filter((d) => d.image).length;
  console.log(`Merged ${ok}/${drivers.length} driver bios and ${withImages}/${drivers.length} profile images. API calls = ${apiCalls}. 0 at runtime.`);
}

// Kick off the ingest and fail the process if anything throws.
main().catch((err) => {
  console.error(err);
  process.exit(1);
});
