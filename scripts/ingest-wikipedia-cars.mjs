/**
 * Fetch Wikipedia car summaries + license-safe images once.
 * Runtime app never calls Wikipedia - only local /cars/* + JSON fields.
 *
 * Rate-limit friendly:
 * - Proper User-Agent (200 req/min tier)
 * - ~2 Wikipedia API calls per team, paced (~1.2s)
 * - Cache short-circuit -> 0 requests unless --force
 */

// Filesystem + stream helpers for JSON caches and downloading car images.
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";

// Resolve paths relative to this script / the project root.
import path from "node:path";
import { fileURLToPath } from "node:url";

// Where we read the dataset, write meta, and store local car images.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DATA_PATH = path.join(ROOT, "src", "data", "f1-data.json");
const META_PATH = path.join(ROOT, "src", "data", "wikipedia-cars.json");
const OUT_DIR = path.join(ROOT, "public", "cars");

// Wikipedia expects a clear User-Agent; reuse it on API and image fetches.
const UA = "TrackroomIngest/1.0 (static F1 car cache; https://github.com/local/trackroom; trackroom-ingest@example.com)";

// Pause between Wikipedia calls so we stay under rate limits.
const SLEEP_MS = 1500;

/** Manual Wikipedia title map - short chassis codes alone are unreliable. */
const WIKI_TITLES = {
  mercedes: "Mercedes W17",
  ferrari: "Ferrari SF-26",
  mclaren: "McLaren MCL40",
  "red-bull": "Red Bull Racing RB22",
  "racing-bulls": "Racing Bulls VCARB 03",
  alpine: "Alpine A526",
  haas: "Haas VF-26",
  audi: "Audi R26",
  williams: "Williams FW48",
  "aston-martin": "Aston Martin AMR26",
  cadillac: "Cadillac CA01",
};

// Tiny helper: wait before the next network call.
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// Decide whether Wikimedia license text looks safe to redistribute locally.
function isReusableLicense(shortName = "", usageTerms = "") {
  const blob = `${shortName} ${usageTerms}`.toLowerCase();
  if (!blob.trim()) return false;

  // Reject fair-use / non-free / copyrighted images outright.
  if (blob.includes("fair use") || blob.includes("non-free") || blob.includes("copyrighted")) return false;

  // Accept common free licenses (CC, public domain, GFDL).
  return (
    blob.includes("cc by") ||
    blob.includes("cc0") ||
    blob.includes("creative commons") ||
    blob.includes("public domain") ||
    blob.includes("pd-") ||
    blob.includes("gfdl")
  );
}

// Simple Wikipedia fetch that fails hard on 429 (caller paces to avoid this).
async function wikiFetch(url) {
  const res = await fetch(url, {
    headers: {
      "User-Agent": UA,
      Accept: "application/json",
    },
  });
  if (res.status === 429) {
    throw new Error(`Wikipedia rate limited (429) for ${url}`);
  }
  return res;
}

// Download a remote image to disk, trying the full URL then a stripped query form.
async function download(url, dest) {
  // Prefer the exact URL (incl. utm) first - Wikimedia validates thumbnail sizes.
  const candidates = [url, url.split("?")[0]];
  let lastError = null;

  for (const candidate of candidates) {
    try {
      const res = await fetch(candidate, {
        headers: {
          "User-Agent": UA,
          "Api-User-Agent": UA,
          Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
          Referer: "https://en.wikipedia.org/",
        },
        redirect: "follow",
      });

      if (!res.ok) {
        lastError = new Error(`Image download failed ${res.status} ${candidate}`);
        continue;
      }

      await pipeline(Readable.fromWeb(res.body), createWriteStream(dest));
      return "local";
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError ?? new Error(`Image download failed ${url}`);
}

// REST summary for one car article (lead text + optional thumbnail).
async function fetchSummary(title) {
  const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
  const res = await wikiFetch(url);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Summary failed ${res.status} ${title}`);
  return res.json();
}

// Look up the page image, then fetch license metadata via MediaWiki imageinfo.
async function fetchImageMeta(pageTitle) {
  // First: which file is the lead image on this article?
  const api =
    "https://en.wikipedia.org/w/api.php?" +
    new URLSearchParams({
      action: "query",
      format: "json",
      prop: "pageimages",
      piprop: "original|name",
      pithumbsize: "1280",
      titles: pageTitle,
    });
  const res = await wikiFetch(api);
  if (!res.ok) throw new Error(`pageimages failed ${res.status}`);
  const json = await res.json();
  const page = Object.values(json.query?.pages || {})[0];
  if (!page?.pageimage) return null;

  // Second: license + artist for that File: page (after a polite pause).
  const fileTitle = `File:${page.pageimage}`;
  await sleep(SLEEP_MS);
  const metaUrl =
    "https://en.wikipedia.org/w/api.php?" +
    new URLSearchParams({
      action: "query",
      format: "json",
      prop: "imageinfo",
      iiprop: "url|extmetadata",
      iiurlwidth: 1280,
      titles: fileTitle,
    });
  const metaRes = await wikiFetch(metaUrl);
  if (!metaRes.ok) throw new Error(`imageinfo failed ${metaRes.status}`);
  const metaJson = await metaRes.json();
  const info = Object.values(metaJson.query?.pages || {})[0]?.imageinfo?.[0];
  if (!info) return null;

  // Strip HTML from the artist credit and decide if we can host the file.
  const license = info.extmetadata?.LicenseShortName?.value || "";
  const usage = info.extmetadata?.UsageTerms?.value || "";
  const artist = String(info.extmetadata?.Artist?.value || "")
    .replace(/<[^>]+>/g, "")
    .trim();

  return {
    file: page.pageimage,
    // Prefer full Commons file URL; thumbs sometimes 403 from scripts.
    url: info.url || page.original?.source || info.thumburl,
    thumbUrl: info.thumburl || null,
    license,
    usage,
    artist,
    reusable: isReusableLicense(license, usage),
  };
}

// True when a cached image path still exists (or is a remote URL / text-only).
function imageAvailable(image) {
  if (!image) return true; // text-only entry still counts as cached
  if (/^https?:\/\//i.test(image)) return true;
  return existsSync(path.join(ROOT, "public", image.replace(/^\//, "")));
}

// Apply cached Wikipedia car fields onto each team in f1-data.json.
function applyCached(data, meta) {
  const byId = new Map((meta.cars || []).map((c) => [c.teamId, c]));
  let applied = 0;

  for (const team of data.teams) {
    const hit = byId.get(team.id);
    if (!hit?.title || !hit.extract) continue;
    if (!imageAvailable(hit.image)) continue;

    team.wiki = {
      title: hit.title,
      extract: hit.extract,
      url: hit.url,
      image: hit.image,
      license: hit.license,
      attribution: hit.attribution,
    };
    applied += 1;
  }

  return applied;
}

async function main() {
  // Need the F1DB-built dataset before attaching car wiki blocks.
  if (!existsSync(DATA_PATH)) {
    throw new Error("Missing src/data/f1-data.json - run npm run ingest:f1db first");
  }

  // Ensure public/cars exists, then load teams and optional --force.
  mkdirSync(OUT_DIR, { recursive: true });
  const data = JSON.parse(readFileSync(DATA_PATH, "utf8"));
  const force = process.argv.includes("--force");

  // Short-circuit: if every team already has a valid cache entry, write and exit.
  if (!force && existsSync(META_PATH)) {
    const meta = JSON.parse(readFileSync(META_PATH, "utf8"));
    const applied = applyCached(data, meta);

    if (applied >= data.teams.length) {
      writeFileSync(DATA_PATH, `${JSON.stringify(data, null, 2)}\n`, "utf8");
      console.log(`Using cached Wikipedia cars (${applied}/${data.teams.length}) - 0 Wikipedia requests`);
      console.log("Pass --force to refresh");
      return;
    }
  }

  console.log("Wikipedia ingest: paced summary + imageinfo (license-gated)");
  const cars = [];
  let apiCalls = 0;

  // One paced pass per constructor on the grid.
  for (const team of data.teams) {
    const title = WIKI_TITLES[team.id];

    // Without a known article title we cannot look anything up safely.
    if (!title) {
      console.warn("No wiki title map for", team.id);
      team.wiki = null;
      continue;
    }

    // Step 1: lead summary (extract + optional thumbnail).
    console.log("GET summary", title);
    const summary = await fetchSummary(title);
    apiCalls += 1;
    await sleep(SLEEP_MS);

    if (!summary) {
      console.warn("Missing page", title);
      team.wiki = null;
      cars.push({ teamId: team.id, title, extract: null, url: null, image: null });
      continue;
    }

    const pageTitle = summary.title;
    const extract = summary.extract || "";
    const pageUrl = summary.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(pageTitle)}`;

    let image = null;
    let license = null;
    let attribution = `Wikipedia - ${pageTitle}`;
    const summaryThumb = summary.thumbnail?.source || summary.originalimage?.source || null;

    // Step 2: pageimages + imageinfo so we can license-gate before downloading.
    console.log("GET image meta", pageTitle);
    const imgMeta = await fetchImageMeta(pageTitle);
    apiCalls += 2; // pageimages + imageinfo (imageinfo already slept inside)
    await sleep(SLEEP_MS);

    if (imgMeta?.reusable && (imgMeta.url || imgMeta.thumbUrl || summaryThumb)) {
      // Choose a local filename from the Commons file extension.
      const ext = path.extname(imgMeta.file).toLowerCase() || ".jpg";
      const fileName = `${team.id}${ext === ".jpeg" ? ".jpg" : ext}`;
      const dest = path.join(OUT_DIR, fileName);
      const remote = summaryThumb || imgMeta.thumbUrl || imgMeta.url;
      license = imgMeta.license;
      attribution = [imgMeta.artist, imgMeta.license, "via Wikimedia Commons / Wikipedia"].filter(Boolean).join(" · ");

      // Reuse an existing local file unless --force asks for a redownload.
      if (existsSync(dest) && !force) {
        console.log("cached image", fileName);
        image = `/cars/${fileName}`;
      } else {
        console.log("GET image file", imgMeta.file, `(${imgMeta.license})`);
        try {
          await download(remote, dest);
          await sleep(400);
          image = `/cars/${fileName}`;
        } catch (err) {
          // Some networks get 403 from upload.wikimedia.org; keep remote URL so UI still works.
          console.warn("Local image save failed for", team.id, "-", err.message);
          console.warn("Falling back to remote Commons URL for", team.id);
          image = remote;
        }
      }
    } else if (imgMeta) {
      // We found an image but the license is not reusable for local hosting.
      console.warn("Skip non-reusable image for", team.id, imgMeta.license || "unknown license");
    } else if (summaryThumb) {
      // No license metadata: fall back to the summary thumb as a remote URL only.
      console.warn("No license metadata for", team.id, "- using summary thumb remotely");
      image = summaryThumb;
      attribution = `Wikipedia - ${pageTitle}`;
    } else {
      console.warn("No page image for", team.id);
    }

    // Attach the wiki block the UI reads at runtime.
    team.wiki = {
      title: pageTitle,
      extract,
      url: pageUrl,
      image,
      license,
      attribution,
    };

    cars.push({
      teamId: team.id,
      title: pageTitle,
      extract,
      url: pageUrl,
      image,
      license,
      attribution,
      sourceTitle: title,
    });
  }

  // Credit Wikipedia on the dataset and bump the snapshot label once.
  if (!data.source) data.source = {};
  data.source.wikipedia = "https://en.wikipedia.org/";
  if (!String(data.snapshotLabel || "").includes("Wikipedia")) {
    data.snapshotLabel = `${data.snapshotLabel} + Wikipedia cars`;
  }

  // Persist live data + meta cache for future zero-request runs.
  writeFileSync(DATA_PATH, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  writeFileSync(
    META_PATH,
    `${JSON.stringify(
      {
        fetchedAt: new Date().toISOString(),
        wikipediaRequests: apiCalls,
        cars,
      },
      null,
      2,
    )}\n`,
    "utf8",
  );

  const withImages = cars.filter((c) => c.image).length;
  console.log(`Merged ${cars.length} wiki entries (${withImages} images). API calls ≈ ${apiCalls}. 0 at runtime.`);
}

// Run and exit non-zero if anything throws.
main().catch((err) => {
  console.error(err);
  process.exit(1);
});
