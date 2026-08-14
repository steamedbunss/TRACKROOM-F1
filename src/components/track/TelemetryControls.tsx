import type { CSSProperties } from "react";
import type { SectorFilter, SessionMode } from "../../lib/api/openf1";
import type { RaceLapPack } from "../../lib/openf1/raceLaps";
import type { SelectedDriverView, TrackViewMode } from "../../types/track";
import { formatGap, formatLapTime, formatSectorTime } from "../../utils/format";

// Side panel that switches between fastest-lap compare and full race-lap scrubbing,
// and lists whoever is currently plotted on the track.

export function TelemetryControls({
  selectedDriverIds,
  onRemoveDriver,
  driverViews,
  sessionMode,
  onSessionMode,
  sector,
  onSector,
  telemetryStatus,
  telemetryLabel,
  lapSourceYear,
  trackViewMode,
  onTrackViewMode,
  racePack,
  raceLap,
  onRaceLap,
  raceLapYear,
  raceLapYears,
  onRaceLapYear,
  fastestYear,
  fastestYears,
  onFastestYear,
  raceStandings,
  racePlaying,
  onToggleRacePlay,
  racePlayRate,
  onRacePlayRate,
  racePlayProgress,
}: {
  selectedDriverIds: string[];
  onRemoveDriver: (driverId: string) => void;
  driverViews: SelectedDriverView[];
  sessionMode: SessionMode;
  onSessionMode: (mode: SessionMode) => void;
  sector: SectorFilter;
  onSector: (sector: SectorFilter) => void;
  telemetryStatus: "idle" | "loading" | "ready" | "error";
  telemetryLabel: string;
  lapSourceYear: number | null;
  trackViewMode: TrackViewMode;
  onTrackViewMode: (mode: TrackViewMode) => void;
  racePack: RaceLapPack | null;
  raceLap: number;
  onRaceLap: (lap: number) => void;
  raceLapYear: number;
  raceLapYears: number[];
  onRaceLapYear: (year: number) => void;
  fastestYear: number;
  fastestYears: number[];
  onFastestYear: (year: number) => void;
  raceStandings: Array<{
    id: string;
    short: string;
    color: string;
    place: number;
    gapToLeader: number;
    lapDuration: number | null;
  }>;
  racePlaying: boolean;
  onToggleRacePlay: () => void;
  racePlayRate: number;
  onRacePlayRate: (rate: number) => void;
  racePlayProgress: number;
}) {
  // raceLaps mode uses the static race pack; otherwise we compare fastest laps.

  const raceMode = trackViewMode === "raceLaps";

  // Count shown in the ON TRACK kicker depends on which mode we are in.

  const selectedCount = raceMode ? raceStandings.length : selectedDriverIds.length;

  // Only show compare rows for drivers the user actually selected.

  const compareDrivers = driverViews.filter((item) => selectedDriverIds.includes(item.id));

  // Year suffix appended to FL times when a pack year is known.

  const lapYearSuffix = lapSourceYear != null ? ` · ${lapSourceYear}` : "";

  const raceAvailable = Boolean(racePack);
  const maxRaceLap = racePack?.lapCount ?? 1;

  // Clamp progress into 0-100 for the playback status label.

  const playPct = Math.round(Math.min(1, Math.max(0, racePlayProgress)) * 100);

  return (
    <div className="telemetry-controls" aria-label="Historical telemetry controls">
      {/* View status kicker */}

      <div className="section-kicker">
        <span>VIEW</span>
        <span>
          {telemetryStatus === "loading"
            ? "LOADING"
            : raceMode
              ? (lapSourceYear ?? raceLapYear)
              : (lapSourceYear ?? fastestYear)}
        </span>
      </div>

      {/* Toggle between fastest-lap compare and race-lap scrubbing */}

      <div className="standings-toggle telemetry-toggle" role="group" aria-label="Fastest lap or full race laps">
        <button type="button" className={!raceMode ? "is-active" : ""} aria-pressed={!raceMode} onClick={() => onTrackViewMode("fastest")}>FASTEST</button>
        <button
          type="button"
          className={raceMode ? "is-active" : ""}
          aria-pressed={raceMode}
          onClick={() => onTrackViewMode("raceLaps")}
          title={raceAvailable ? "Scrub end-of-lap race order" : "No race laps for this circuit yet"}
        >
          RACE LAPS
        </button>
      </div>

      {/* Season year picker for race packs */}

      {raceMode && raceLapYears.length > 0 ? (
        <label className="race-year-select telemetry-toggle">
          <span>YEAR</span>
          <select
            value={raceLapYear}
            aria-label="Race lap season year"
            onChange={(event) => onRaceLapYear(Number(event.target.value))}
          >
            {raceLapYears.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {/* Season year picker for fastest-lap packs */}

      {!raceMode && fastestYears.length > 0 ? (
        <label className="race-year-select telemetry-toggle">
          <span>YEAR</span>
          <select
            value={fastestYear}
            aria-label="Fastest times season year"
            onChange={(event) => onFastestYear(Number(event.target.value))}
          >
            {fastestYears.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {raceMode ? (
        // Race mode: lap scrubber, prev/next, play/pause, and speed multipliers.

        <div className="race-lap-scrubber" aria-label="Race lap scrubber">
          <div className="race-lap-scrubber__head">
            <strong>LAP {raceLap}</strong>
            <span>{racePack ? `${racePack.year} · ${racePack.meeting.meetingName}` : `No ${raceLapYear} pack for this circuit`}</span>
          </div>
          <input
            type="range"
            min={1}
            max={maxRaceLap}
            step={1}
            value={Math.min(raceLap, maxRaceLap)}
            disabled={!raceAvailable}
            onChange={(event) => onRaceLap(Number(event.target.value))}
            aria-label="Select race lap"
          />
          <div className="race-lap-scrubber__meta">
            <button type="button" disabled={!raceAvailable || raceLap <= 1} onClick={() => onRaceLap(raceLap - 1)} aria-label="Previous lap">−</button>
            <span>1 - {maxRaceLap}</span>
            <button type="button" disabled={!raceAvailable || raceLap >= maxRaceLap} onClick={() => onRaceLap(raceLap + 1)} aria-label="Next lap">+</button>
          </div>
          <div className="race-lap-playback" aria-label="Lap playback controls">
            <button
              type="button"
              className={`race-lap-playback__play ${racePlaying ? "is-active" : ""}`}
              disabled={!raceAvailable}
              onClick={onToggleRacePlay}
            >
              {racePlaying ? "PAUSE" : playPct > 0 && playPct < 100 ? "RESUME" : "START"}
            </button>
            <div className="standings-toggle telemetry-toggle race-lap-playback__rate" role="group" aria-label="Playback speed">
              {[4, 8, 12].map((rate) => (
                <button
                  key={rate}
                  type="button"
                  className={racePlayRate === rate ? "is-active" : ""}
                  aria-pressed={racePlayRate === rate}
                  disabled={!raceAvailable}
                  onClick={() => onRacePlayRate(rate)}
                >
                  {rate}×
                </button>
              ))}
            </div>
            <span className="race-lap-playback__progress">{racePlaying ? "PLAYING" : playPct >= 100 ? "LAP DONE" : "READY"} · {playPct}%</span>
          </div>
        </div>
      ) : (
        // Fastest mode: Quali vs Race session, plus sector filter buttons.

        <>
          <div className="standings-toggle telemetry-toggle" role="group" aria-label="Qualifying or race">
            <button type="button" className={sessionMode === "Qualifying" ? "is-active" : ""} aria-pressed={sessionMode === "Qualifying"} onClick={() => onSessionMode("Qualifying")}>QUALI</button>
            <button type="button" className={sessionMode === "Race" ? "is-active" : ""} aria-pressed={sessionMode === "Race"} onClick={() => onSessionMode("Race")}>RACE</button>
          </div>
          <div className="standings-toggle telemetry-toggle" role="group" aria-label="Sector filter">
            <button type="button" className={sector === "all" ? "is-active" : ""} aria-pressed={sector === "all"} onClick={() => onSector("all")}>ALL</button>
            <button type="button" className={sector === 1 ? "is-active" : ""} aria-pressed={sector === 1} onClick={() => onSector(1)}>S1</button>
            <button type="button" className={sector === 2 ? "is-active" : ""} aria-pressed={sector === 2} onClick={() => onSector(2)}>S2</button>
            <button type="button" className={sector === 3 ? "is-active" : ""} aria-pressed={sector === 3} onClick={() => onSector(3)}>S3</button>
          </div>
        </>
      )}

      {/* Human-readable note about the loaded pack / status */}

      <p className="telemetry-note">{telemetryLabel}</p>

      {/* Race order strip for the selected lap */}

      {raceMode && raceStandings.length ? (
        <div className="compare-strip" aria-label={`Race order for lap ${raceLap}`}>
          <div className="section-kicker">
            <span>{racePlaying ? `ON TRACK · LAP ${raceLap}` : playPct >= 100 ? `ON TRACK · END LAP ${raceLap}` : `ON TRACK · START LAP ${raceLap}`}</span>
            <span>{racePack ? `${raceStandings.length} · ${racePack.year}` : raceStandings.length}</span>
          </div>
          {raceStandings.map((item) => (
            <div className="compare-strip-row compare-strip-row--race" key={item.id} style={{ "--team-color": item.color } as CSSProperties}>
              <i />
              <strong>P{item.place} {item.short}</strong>
              <span>{formatGap(item.gapToLeader)}</span>
              <b>{item.lapDuration != null ? formatLapTime(item.lapDuration) : "-"}</b>
            </div>
          ))}
        </div>
      ) : null}

      {/* Fastest-lap compare strip: sorted by lap time, with remove buttons */}

      {!raceMode && compareDrivers.length ? (
        <div className="compare-strip" aria-label="Drivers currently on track">
          <div className="section-kicker">
            <span>ON TRACK</span>
            <span>{lapSourceYear != null ? `${selectedCount} · ${lapSourceYear}` : selectedCount}</span>
          </div>
          {[...compareDrivers]
            .sort((a, b) => {
              // Prefer absolute pack place when available; otherwise sort by lap time.
              // Drivers without telemetry sink to the bottom.
              if (!a.hasTelemetry && b.hasTelemetry) return 1;
              if (a.hasTelemetry && !b.hasTelemetry) return -1;

              if (a.place != null && b.place != null) return a.place - b.place;
              if (a.place != null) return -1;
              if (b.place != null) return 1;

              return (a.lapMs ?? Infinity) - (b.lapMs ?? Infinity);
            })
            .map((item) => (
              <div className="compare-strip-row" key={item.id} style={{ "--team-color": item.color } as CSSProperties}>
                <i />
                <strong>
                  {item.hasTelemetry && item.place != null ? `P${item.place}` : item.hasTelemetry ? "P-" : "-"} {item.short}
                </strong>
                <span>{item.hasTelemetry ? `${formatLapTime(item.lapMs)}${lapYearSuffix}` : "No fastest lap"}</span>
                <b>{item.hasTelemetry ? (sector === "all" ? (item.speed != null ? `${item.speed}` : "FL") : formatSectorTime(item.sectorMs)) : "-"}</b>
                <button
                  type="button"
                  className="driver-remove driver-remove--compact"
                  onClick={() => onRemoveDriver(item.id)}
                  aria-label={`Remove ${item.name} from track`}
                  title="Remove from track"
                >
                  −
                </button>
              </div>
            ))}
        </div>
      ) : null}
    </div>
  );
}
