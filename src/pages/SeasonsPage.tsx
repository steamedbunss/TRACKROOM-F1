// Link is used for the "Back to the track" button at the bottom
import { Link } from "react-router-dom";

// React hooks for state, refs, and cleanup. CSSProperties types the CSS variable.
import { useEffect, useRef, useState, type CSSProperties } from "react";

// Bundled F1 dataset (seasons, champions, top drivers, etc.)
import { f1Data } from "../lib/api/f1Data";

// How many year buttons are meant to be visible in the rail without scrolling
const YEAR_RAIL_VISIBLE = 9;

// After the user stops scrolling the year rail, hide the scrollbar after this many ms
const SCROLLBAR_HIDE_MS = 700;

// Representative team colors used by the historical driver standings.
// The archive stores team names but not colors, so this lookup supplies one for every team in the dataset.
const ARCHIVE_TEAM_COLORS: Record<string, string> = {
  "Alfa Romeo": "#c92d4b",
  "Aston Martin": "#229971",
  BAR: "#e43b44",
  Benetton: "#35c7b4",
  "BMW Sauber": "#5b9cff",
  Brabham: "#5d8fc9",
  Brawn: "#b6e214",
  BRM: "#42b883",
  Cooper: "#5ca9dd",
  Ferrari: "#ff3b30",
  Hesketh: "#f2c94c",
  Honda: "#e83c4f",
  Jordan: "#ffd800",
  Ligier: "#4388ff",
  Lola: "#f47b20",
  Lotus: "#e5c229",
  March: "#ff7a21",
  Maserati: "#4d91d9",
  Matra: "#4d78ff",
  McLaren: "#ff8700",
  Mercedes: "#00d2be",
  Porsche: "#ed4040",
  "Racing Point": "#f596c8",
  "Red Bull": "#3671c6",
  Renault: "#ffd800",
  "Talbot-Lago": "#62a9d6",
  Tyrrell: "#5a83d8",
  Vanwall: "#42a878",
  Watson: "#ff8700",
  Williams: "#64c4ff",
  Wolf: "#d0a934",
};

// Give every less-common historic constructor a stable, readable accent.
// Known teams use their curated brand colors above.
function archiveTeamColor(teamName: string) {
  const knownColor = ARCHIVE_TEAM_COLORS[teamName];
  if (knownColor) return knownColor;

  let hash = 0;
  for (const character of teamName) hash = (hash * 31 + character.charCodeAt(0)) | 0;

  return `hsl(${Math.abs(hash) % 360} 72% 62%)`;
}

// SeasonsPage is the Archive view: pick a year on the left, see standings on the right.
export default function SeasonsPage() {
  // selectedYear starts on the newest season in the dataset (or 2025 if empty)
  const [selectedYear, setSelectedYear] = useState(f1Data.seasons[0]?.year ?? 2025);

  // railScrolling toggles a CSS class so the scrollbar only shows while scrolling
  const [railScrolling, setRailScrolling] = useState(false);

  // Timer handle so we can clear/reset the "hide scrollbar" delay on each scroll event
  const hideScrollbarTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Look up the full season record for the selected year (fall back to the first season)
  const season = f1Data.seasons.find((item) => item.year === selectedYear) ?? f1Data.seasons[0];

  // Shortcut to the complete driver standings for this season
  const drivers = season.topDrivers;

  // On unmount, clear any pending scrollbar timer so it cannot fire after the page is gone
  useEffect(() => () => {
    if (hideScrollbarTimer.current) clearTimeout(hideScrollbarTimer.current);
  }, []);

  // When the year rail scrolls, show the scrollbar, then hide it again after a short delay.
  // Each new scroll event resets the timer so it only hides after the user pauses.
  const handleRailScroll = () => {
    setRailScrolling(true);

    if (hideScrollbarTimer.current) clearTimeout(hideScrollbarTimer.current);

    hideScrollbarTimer.current = setTimeout(() => setRailScrolling(false), SCROLLBAR_HIDE_MS);
  };

  return (
    <main className="page page--seasons">
      {/* Hero: archive eyebrow, headline, and a stamp counting loaded seasons */}
      <section className="subpage-hero subpage-hero--archive">
        <div>
          <div className="hero-eyebrow">
            <span className="live-chip">
              <span className="status-dot" /> ARCHIVE ONLINE
            </span>
            <span>F1DB HISTORY / {f1Data.seasons.length} SEASONS LOADED</span>
          </div>
          <h1>
            Every lap
            <br />
            <em>leaves a mark.</em>
          </h1>
        </div>

        <div className="subpage-copy">
          <p>
            Rewind the championship by season. Standings, title stories, and the data points that turn a calendar into a chapter.
          </p>
          <div className="archive-stamp">
            <span>ARCHIVE NODE</span>
            {/* padStart keeps the count looking like a two-digit archive id */}
            <strong>{String(f1Data.seasons.length).padStart(2, "0")}</strong>
            <span>ACTIVE SEASONS</span>
          </div>
        </div>
      </section>

      {/* Main archive layout: year rail on the left, season detail on the right */}
      <section className="archive-layout">
        {/* Year rail: scrollable list of season buttons */}
        <aside className="year-rail" aria-label="Choose an archived season">
          <span className="eyebrow">SEASON INDEX</span>

          <div
            className={`year-rail__list${railScrolling ? " is-scrolling" : ""}`}
            // CSS variable controls how many year rows fit in the visible rail
            style={{ "--year-rail-visible": YEAR_RAIL_VISIBLE } as CSSProperties}
            onScroll={handleRailScroll}
          >
            {/* One button per season. Active year gets is-active; newest is tagged LATEST. */}
            {f1Data.seasons.map((item) => (
              <button
                type="button"
                className={selectedYear === item.year ? "is-active" : ""}
                key={item.year}
                onClick={() => setSelectedYear(item.year)}
              >
                <span>{item.year}</span>
                <i>{item.year === f1Data.seasons[0]?.year ? "LATEST" : "ARCHIVE"}</i>
              </button>
            ))}
          </div>

          <span className="archive-line" />
        </aside>

        {/* Detail panel for the selected season */}
        <section className="season-detail">
          {/* Two winner blocks: drivers' champion and constructors' champion */}
          <div className="season-winners">
            <div className="winner-block">
              <span className="eyebrow">DRIVERS’ CHAMPION</span>
              <strong>{season.champion}</strong>
              <span>{season.constructor}</span>
            </div>
            <div className="winner-block winner-block--dark">
              <span className="eyebrow">CONSTRUCTORS’ CHAMPION</span>
              <strong>{season.constructor}</strong>
              <span>
                {season.constructorPoints} points / {season.rounds} rounds
              </span>
            </div>
          </div>

          {/* Full driver standings in a fixed-height scrolling panel */}
          <div className="archive-table-wrap">
            <div className="archive-table-scroll" tabIndex={0} aria-label={`${season.year} full driver standings`}>
              <table className="archive-table">
                <thead>
                  <tr>
                    <th>POS</th>
                    <th>DRIVER</th>
                    <th>TEAM</th>
                    <th>PTS</th>
                  </tr>
                </thead>
                <tbody>
                  {/* Map every classified driver into a row. Position may be a number or text (e.g. DSQ). */}
                  {drivers.map((driver, index) => {
                    // Prefer a real numeric position (padded). Otherwise use text or row index.
                    const positionLabel =
                      typeof driver.position === "number"
                        ? String(driver.position).padStart(2, "0")
                        : String(driver.position ?? index + 1);

                    // Pass the matching team color into CSS for the three text values in this row.
                    const rowStyle = {
                      "--standings-team-color": archiveTeamColor(driver.team),
                    } as CSSProperties;

                    return (
                      <tr key={`${driver.name}-${positionLabel}`} style={rowStyle}>
                        <td>
                          {/* Winner (P1) gets a highlighted rank chip */}
                          <span className={driver.position === 1 ? "table-rank table-rank--winner" : "table-rank"}>
                            {positionLabel}
                          </span>
                        </td>
                        <td>
                          <strong className="archive-team-text">{driver.name}</strong>
                        </td>
                        <td>
                          <span className="archive-team-text">{driver.team}</span>
                        </td>
                        <td>
                          <strong className="archive-team-text">{driver.points ?? 0}</strong>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Season note plus a small stats strip */}
          <div className="season-note">
            <span className="eyebrow">SEASON NOTE</span>
            <p>{season.note}</p>
            <div className="note-stats">
              <span>
                <strong>{season.constructorPoints}</strong>
                <small>TEAM PTS</small>
              </span>
              <span>
                <strong>{season.rounds}</strong>
                <small>ROUNDS</small>
              </span>
              <span>
                <strong>{season.year}</strong>
                <small>SEASON</small>
              </span>
            </div>
          </div>
        </section>
      </section>

      {/* Bottom band: CTA back to Track Hub */}
      <section className="archive-footer-band">
        <Link to="/" className="outline-button">
          Back to the track <span>↗</span>
        </Link>
      </section>
    </main>
  );
}
