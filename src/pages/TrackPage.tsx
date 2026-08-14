// AnimatePresence animates team expand cards in/out of the standings rail
import { AnimatePresence } from "framer-motion";

// Core React hooks used throughout the track landing page
import { useEffect, useMemo, useRef, useState } from "react";

// CSSProperties lets us type CSS custom properties like --team-color
import type { CSSProperties } from "react";

// Static F1 dataset plus the season round total for the "ROUND xx / yy" eyebrow
import { f1Data, roundTotal } from "../lib/api/f1Data";

// Live / session telemetry helpers and related filter types
import {
  bestLapForDriver,
  matchOpenF1Driver,
  type SectorFilter,
  type SessionMode,
  type SessionTelemetryPack,
} from "../lib/openf1/client";

// Historical "fastest lap" packs (static JSON ingested from OpenF1)
import {
  fastestDriverMetric,
  fastestSessionDrivers,
  findFastestRowForDriver,
  fastestYearsForCircuit,
  loadFastestRacePack,
  loadFastestYearCatalog,
  type FastestRacePack,
  type FastestYearCatalog,
} from "../lib/openf1/fastest";

// Race-lap playback packs: per-lap standings, gaps, and progress math
import {
  loadRaceLapPackForYear,
  loadRaceLapYearCatalog,
  playbackProgress,
  progressFromGap,
  startProgressFromGap,
  yearsForCircuit,
  type RaceLapPack,
  type RaceLapStanding,
  type RaceLapYearCatalog,
} from "../lib/openf1/raceLaps";

// UI pieces that make up the track landing composition
import { TeamExpandCards } from "../components/track/TeamExpandCards";
import { TelemetryControls } from "../components/track/TelemetryControls";
import { TrackMap } from "../components/track/TrackMap";
import { TrackSelector } from "../components/track/TrackSelector";
import { DriverAvatar } from "../components/ui/DriverAvatar";

// Track-specific view models shared with the map and telemetry controls
import type { DriverMarker, RaceMotion, RaceMotionDriver, SelectedDriverView, TrackViewMode } from "../types/track";

// Formatting helpers for gaps, lap times, and sector times in the UI
import { formatGap, formatLapTime, formatSectorTime } from "../utils/format";

// Short display label for a driver name on the track markers
import { driverTrackLabel } from "../utils/person";

// Match OpenF1 race drivers back to our roster (team colors, headshots, ids)
import { matchRosterToRaceDriver, rosterDriverMeta } from "../utils/roster";

// TrackPage is the home landing: circuit map, standings rail, and telemetry controls.
export default function TrackPage() {
  // Prefer opening on the upcoming circuit if we can find it in the calendar
  const upcomingIndex = f1Data.circuits.findIndex((circuit) => circuit.id === f1Data.upcomingCircuitId);

  // Which circuit is currently selected in the vertical track selector
  const [trackIndex, setTrackIndex] = useState(upcomingIndex >= 0 ? upcomingIndex : 0);

  // Selected constructor in the standings rail (null = none expanded)
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);

  // Drivers currently mapped onto the track / telemetry compare list
  const [selectedDriverIds, setSelectedDriverIds] = useState<string[]>([]);

  // Qualifying vs Race when viewing historical fastest times
  const [sessionMode, setSessionMode] = useState<SessionMode>("Race");

  // Sector filter for fastest times (all = full lap, or S1 / S2 / S3)
  const [sector, setSector] = useState<SectorFilter>("all");

  // Top-level mode: historical fastest overlay vs animated race-lap replay
  const [trackViewMode, setTrackViewMode] = useState<TrackViewMode>("fastest");

  // Whether the fastest-times overlay panel is open over the map
  const [fastestOverlayOpen, setFastestOverlayOpen] = useState(false);

  // Live session telemetry pack (used when matching selected drivers for compare)
  const [pack, setPack] = useState<SessionTelemetryPack | null>(null);

  // Static fastest-lap pack for the current circuit / year
  const [fastestPack, setFastestPack] = useState<FastestRacePack | null>(null);

  // Catalog of which years have fastest packs available
  const [fastestCatalog, setFastestCatalog] = useState<FastestYearCatalog | null>(null);

  // Year chosen for the fastest overlay (defaults from first circuit date or season)
  const [fastestYear, setFastestYear] = useState(() => Number(f1Data.circuits[0]?.date.slice(0, 4)) || f1Data.season);

  // Static race-lap pack used for playback on the map
  const [racePack, setRacePack] = useState<RaceLapPack | null>(null);

  // Catalog of which years have race-lap packs
  const [raceLapCatalog, setRaceLapCatalog] = useState<RaceLapYearCatalog | null>(null);

  // Year chosen for race-lap playback
  const [raceLapYear, setRaceLapYear] = useState(() => Number(f1Data.circuits[0]?.date.slice(0, 4)) || f1Data.season);

  // Current lap number being scrubbed / played in race-laps mode
  const [raceLap, setRaceLap] = useState(1);

  // Whether the race replay animation is currently running
  const [racePlaying, setRacePlaying] = useState(false);

  // Playback speed multiplier (e.g. 8x)
  const [racePlayRate, setRacePlayRate] = useState(8);

  // Elapsed seconds within the current lap (drives marker progress)
  const [raceElapsed, setRaceElapsed] = useState(0);

  // Refs mirror elapsed / lap state so the rAF loop can read them without stale closures
  const raceElapsedRef = useRef(0);
  const raceLapRef = useRef(1);
  const raceLapCountRef = useRef(1);

  // Timer used to briefly show the scrollbar on the fastest overlay list
  const fastestListScrollTimer = useRef<number | null>(null);

  // Loading / ready / error status for whichever telemetry path is active
  const [telemetryStatus, setTelemetryStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");

  // Human-readable error string when a pack fails to load
  const [telemetryError, setTelemetryError] = useState("");

  // Standings rail toggle: show constructors or drivers
  const [standingsMode, setStandingsMode] = useState<"teams" | "drivers">("teams");

  // Map zoom level (1 = 100%)
  const [zoom, setZoom] = useState(1);

  // Gentle orbit animation on the 3D track stage
  const [orbit, setOrbit] = useState(false);

  // Convenience alias for the currently selected circuit record
  const circuit = f1Data.circuits[trackIndex];

  // All years that have any race-lap pack in the catalog
  const raceLapYearsAll = (raceLapCatalog?.years ?? []).map((season) => season.year);

  // Years that have a race-lap pack specifically for this circuit
  const raceLapYears = yearsForCircuit(raceLapCatalog, circuit.id);

  // All years that have any fastest pack in the catalog
  const fastestYearsAll = (fastestCatalog?.years ?? []).map((season) => season.year);

  // Years that have a fastest pack for this circuit
  const fastestYears = fastestYearsForCircuit(fastestCatalog, circuit.id);

  // Calendar year parsed from the circuit's date string
  const calendarYear = Number(circuit.date.slice(0, 4)) || f1Data.season;

  // Resolve the selected team object (or null if none / not found)
  const selectedTeam = selectedTeamId ? f1Data.teams.find((team) => team.id === selectedTeamId) ?? null : null;

  // Neighbors used for previous / next arrow aria labels
  const previousCircuit = f1Data.circuits[Math.max(trackIndex - 1, 0)];
  const nextCircuit = f1Data.circuits[Math.min(trackIndex + 1, f1Data.circuits.length - 1)];

  // Flatten every roster driver with team metadata, sorted by championship position.
  // Empty dependency array: roster is static for the life of the page.
  const driverStandings = useMemo(
    () =>
      f1Data.teams
        .flatMap((team) =>
          team.drivers.map((driver) => ({
            ...driver,
            team,
            teamId: team.id,
            teamName: team.shortName,
            teamColor: team.color,
          })),
        )
        .sort((a, b) => a.position - b.position || b.points - a.points),
    [],
  );

  // On mount, load both year catalogs in parallel so year pickers can populate.
  // cancelled flag prevents setState after unmount.
  useEffect(() => {
    let cancelled = false;

    Promise.all([loadRaceLapYearCatalog(), loadFastestYearCatalog()]).then(([lapsCatalog, fastest]) => {
      if (cancelled) return;
      setRaceLapCatalog(lapsCatalog);
      setFastestCatalog(fastest);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  // When the circuit or catalog changes, pick a sensible race-lap year.
  // Prefer this circuit's calendar year; otherwise fall back to the newest prior season with a pack.
  useEffect(() => {
    const available = yearsForCircuit(raceLapCatalog, circuit.id);
    if (!available.length) return;

    const preferred = available.includes(calendarYear)
      ? calendarYear
      : available.find((year) => year < calendarYear) ?? available[0];

    setRaceLapYear(preferred);
  }, [circuit.id, calendarYear, raceLapCatalog]);

  // Same year-preference logic, but for the fastest overlay
  useEffect(() => {
    const available = fastestYearsForCircuit(fastestCatalog, circuit.id);
    if (!available.length) return;

    const preferred = available.includes(calendarYear)
      ? calendarYear
      : available.find((year) => year < calendarYear) ?? available[0];

    setFastestYear(preferred);
  }, [circuit.id, calendarYear, fastestCatalog]);

  // Load (or soft-swap) the race-lap pack whenever circuit / year / view mode changes.
  // Keep the previous pack on screen until the next one arrives so the UI does not blank.
  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    const circuitId = circuit.id;
    const shortName = circuit.shortName;
    const year = raceLapYear;

    // Stop playback on circuit/year change, but do not clear the visible pack yet.
    setRacePlaying(false);
    setRaceElapsed(0);
    raceElapsedRef.current = 0;

    if (trackViewMode === "raceLaps") setTelemetryStatus("loading");

    loadRaceLapPackForYear(circuitId, year, controller.signal)
      .then((next) => {
        if (cancelled) return;
        setRacePack(next);
        setRaceLap(1);
        setRaceElapsed(0);
        raceElapsedRef.current = 0;

        if (next) {
          if (trackViewMode === "raceLaps") setTelemetryStatus("ready");
        } else if (trackViewMode === "raceLaps") {
          setTelemetryStatus("error");
          setTelemetryError(`No ${year} race pack for ${shortName} yet.`);
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;

        // Ignore aborts from cleanup / dependency changes
        if (error instanceof DOMException && error.name === "AbortError") return;
        if (typeof error === "object" && error && "name" in error && error.name === "AbortError") return;

        if (trackViewMode === "raceLaps") {
          setRacePack(null);
          setTelemetryStatus("error");
          setTelemetryError(error instanceof Error ? error.message : "Race pack unavailable");
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [circuit.id, circuit.shortName, raceLapYear, trackViewMode]);

  // Soft-swap historical fastest packs: keep the last list visible while the next fetch runs.
  useEffect(() => {
    if (trackViewMode === "raceLaps") return;

    const controller = new AbortController();
    let cancelled = false;
    const circuitId = circuit.id;
    const shortName = circuit.shortName;
    const year = fastestYear;
    const mode = sessionMode;

    setTelemetryStatus("loading");
    setTelemetryError("");

    loadFastestRacePack(circuitId, year, controller.signal)
      .then((pack) => {
        if (cancelled) return;
        setFastestPack(pack);
        setPack(null);

        const rows = fastestSessionDrivers(pack, mode);
        setTelemetryStatus(rows.length ? "ready" : "error");

        if (!rows.length) {
          setTelemetryError(
            `No ${mode === "Qualifying" ? "quali" : "race"} times for ${shortName} ${year} yet.`,
          );
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof DOMException && error.name === "AbortError") return;

        const message = error instanceof Error ? error.message : "Telemetry unavailable";
        setTelemetryError(message);
        setTelemetryStatus("error");
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [circuit.id, circuit.shortName, sessionMode, trackViewMode, fastestYear]);

  // Build SelectedDriverView rows for the telemetry compare strip.
  // If no drivers are explicitly selected, fall back to the selected team's roster.
  // Fastest mode reads the static fastest pack (same source as the overlay).
  // Live `pack` is only used when that session telemetry is present.
  const driverViews = useMemo(() => {
    const ids = selectedDriverIds.length
      ? selectedDriverIds
      : selectedTeam?.drivers.map((driver) => driver.id) ?? [];

    // Static fastest rows for the active Quali/Race session (empty outside fastest mode).
    const fastestRows =
      trackViewMode === "fastest" ? fastestSessionDrivers(fastestPack, sessionMode) : [];

    // Absolute field order for the active sector (same ranking as the fastest overlay).
    const absolutePlaceByNumber = new Map<number, number>();
    if (fastestRows.length) {
      fastestRows
        .map((entry) => ({
          entry,
          metric: fastestDriverMetric(entry, sector),
        }))
        .filter((row) => row.metric != null && row.metric > 0)
        .sort((a, b) => (a.metric as number) - (b.metric as number) || a.entry.position - b.entry.position)
        .forEach((row, index) => {
          absolutePlaceByNumber.set(row.entry.driverNumber, index + 1);
        });
    }

    return ids.map((id) => {
      const meta = rosterDriverMeta(id);

      // Unknown id: return a placeholder view so the UI still renders a row
      if (!meta) {
        return {
          id,
          name: id,
          short: "-",
          number: 0,
          color: "#888",
          openf1Number: null,
          speed: null,
          sectorMs: null,
          lapMs: null,
          place: null,
          hasTelemetry: false,
          headshot: null,
          initials: "-",
        } satisfies SelectedDriverView;
      }

      // Prefer static fastest-pack timing when Fastest mode is active.
      if (trackViewMode === "fastest") {
        const fastestRow = findFastestRowForDriver(fastestRows, meta.driver);
        const sectorMs =
          fastestRow == null
            ? null
            : sector === 1
              ? fastestRow.sector1
              : sector === 2
                ? fastestRow.sector2
                : sector === 3
                  ? fastestRow.sector3
                  : fastestRow.lapSeconds;

        return {
          id: meta.driver.id,
          name: meta.driver.name,
          short: meta.driver.short,
          number: meta.driver.number,
          color: meta.team.color,
          openf1Number: fastestRow?.driverNumber ?? null,
          speed: null,
          sectorMs,
          lapMs: fastestRow?.lapSeconds ?? null,
          place:
            fastestRow != null
              ? absolutePlaceByNumber.get(fastestRow.driverNumber) ?? fastestRow.position
              : null,
          hasTelemetry: Boolean(fastestRow?.lapSeconds),
          headshot: meta.driver.headshot,
          initials: meta.driver.initials,
        } satisfies SelectedDriverView;
      }

      // Match roster driver to an OpenF1 entry in the live pack (if any)
      const matched = pack ? matchOpenF1Driver(meta.driver.name, meta.driver.number, pack.drivers) : null;
      const openf1Number = matched?.driver_number ?? null;

      // Pull that driver's best lap from the pack
      const lap = openf1Number != null && pack ? bestLapForDriver(pack.laps, openf1Number) : null;

      // Pick the sector (or full lap) duration based on the current sector filter
      const sectorMs =
        lap == null
          ? null
          : sector === 1
            ? lap.duration_sector_1
            : sector === 2
              ? lap.duration_sector_2
              : sector === 3
                ? lap.duration_sector_3
                : lap.lap_duration;

      return {
        id: meta.driver.id,
        name: meta.driver.name,
        short: meta.driver.short,
        number: meta.driver.number,
        color: meta.team.color,
        openf1Number,
        speed: lap?.st_speed ?? lap?.i1_speed ?? null,
        sectorMs,
        lapMs: lap?.lap_duration ?? null,
        place: null,
        hasTelemetry: Boolean(lap?.lap_duration),
        headshot: meta.driver.headshot,
        initials: meta.driver.initials,
      } satisfies SelectedDriverView;
    });
  }, [selectedDriverIds, selectedTeam, pack, sector, trackViewMode, fastestPack, sessionMode]);

  // Standings rows for the currently selected race lap
  const raceLapRows = useMemo(() => {
    if (!racePack) return [] as RaceLapStanding[];
    return racePack.byLap[String(raceLap)] ?? [];
  }, [racePack, raceLap]);

  // Standings from the previous lap (used as the start-of-lap gap baseline).
  // Lap 1 has no previous lap, so return an empty array.
  const raceStartRows = useMemo(() => {
    if (!racePack) return [] as RaceLapStanding[];
    if (raceLap <= 1) return [] as RaceLapStanding[];
    return racePack.byLap[String(raceLap - 1)] ?? [];
  }, [racePack, raceLap]);

  // Leader lap duration drives playback length. Fall back to any valid row, then 90s.
  const raceLeaderDuration = useMemo(() => {
    const leader = raceLapRows[0]?.lapDuration;
    if (leader != null && leader > 0) return leader;

    const fallback = raceLapRows.find((row) => row.lapDuration != null && row.lapDuration > 0)?.lapDuration;
    return fallback ?? 90;
  }, [raceLapRows]);

  // 0..1 progress through the current lap based on elapsed time
  const racePlayProgress = raceLeaderDuration > 0 ? Math.min(1, raceElapsed / raceLeaderDuration) : 0;

  // Build the on-track field: each driver's path progress, place, gap, and display meta.
  // This is the heavy derived state that feeds markers and race standings.
  const raceField = useMemo(() => {
    if (!racePack || !raceLapRows.length) return [] as Array<{
      id: string;
      short: string;
      color: string;
      name: string;
      headshot: string | null;
      initials: string;
      driverNumber: number;
      lapDuration: number;
      startPlace: number;
      startGap: number;
      endGap: number;
      endPlace: number;
      startT: number;
      pathT: number;
      raceProgress: number;
      place: number;
      gapToLeader: number;
    }>;

    // Index previous-lap rows by race number for quick start-gap lookup
    const startByNumber = new Map(raceStartRows.map((row) => [row.driverNumber, row]));

    // Reference lap duration used when converting a start gap into a path fraction
    const refLapCandidate =
      raceStartRows[0]?.lapDuration ??
      raceLapRows[0]?.lapDuration ??
      raceLeaderDuration;
    const refLap =
      refLapCandidate && refLapCandidate > 0
        ? refLapCandidate
        : raceLeaderDuration;

    // Stable driver order (by race number) so React does not reshuffle marker DOM mid-playback.
    const field = [...raceLapRows]
      .sort((a, b) => a.driverNumber - b.driverNumber)
      .map((row) => {
        const remote = racePack.drivers.find((driver) => driver.driverNumber === row.driverNumber);
        const matched = remote ? matchRosterToRaceDriver(remote) : null;
        const start = startByNumber.get(row.driverNumber);

        const startPlace = raceLap <= 1 ? row.position : (start?.position ?? row.position);
        const startGap = raceLap <= 1 ? 0 : (start?.gapToLeader ?? row.gapToLeader);
        const lapDuration = row.lapDuration && row.lapDuration > 0 ? row.lapDuration : raceLeaderDuration;

        // Keep race distance unwrapped so crossing S/F does not affect live order.
        const completedLapBase = Math.max(0, raceLap - 1);
        const startRaceProgress = completedLapBase - startGap / refLap;
        const raceProgress = startRaceProgress + raceElapsed / lapDuration;

        const startT = raceLap <= 1 ? 0 : startProgressFromGap(startGap, refLap);

        const finished = raceElapsed >= raceLeaderDuration;

        // pathT is the driver's fraction around the circuit (0 = start/finish, 1 wraps)
        const pathT = finished
          ? progressFromGap(row.gapToLeader, raceLeaderDuration)
          : raceElapsed > 0 || racePlaying
            ? playbackProgress(startT, raceElapsed, lapDuration)
            : startT;

        return {
          id: matched?.driver.id ?? `of1-${row.driverNumber}`,
          short: matched?.driver.short ?? remote?.acronym ?? String(row.driverNumber),
          color: matched?.team.color ?? (remote?.teamColour || "#888"),
          name: matched?.driver.name ?? remote?.fullName ?? `Driver ${row.driverNumber}`,
          headshot: matched?.driver.headshot ?? null,
          initials: matched?.driver.initials ?? (remote?.acronym || "??").slice(0, 2),
          driverNumber: row.driverNumber,
          lapDuration,
          startPlace,
          startGap,
          endGap: row.gapToLeader,
          endPlace: row.position,
          startT,
          pathT,
          raceProgress,
          place: row.position,
          gapToLeader: row.gapToLeader,
        };
      });

    // Recompute live place / gap from continuous race progress while preserving array order.
    const applyLiveOrder = (rows: typeof field) => {
      const epsilon = 1e-6;

      const ranked = [...rows].sort((a, b) => {
        const progressDifference = b.raceProgress - a.raceProgress;

        if (Math.abs(progressDifference) > epsilon) {
          return progressDifference;
        }

        return a.startPlace - b.startPlace || a.endPlace - b.endPlace;
      });

      const leader = ranked[0];
      const placeById = new Map(ranked.map((item, index) => [item.id, index + 1]));

      return rows.map((item) => {
        const place = placeById.get(item.id) ?? item.endPlace;
        const gapToLeader =
          place === 1 || !leader
            ? 0
            : Number(
                (Math.max(0, leader.raceProgress - item.raceProgress) * refLap).toFixed(3),
              );
        return { ...item, place, gapToLeader };
      });
    };

    // At the end, always use the official OpenF1 byLap result.
    if (raceElapsed >= raceLeaderDuration) {
      return field.map((item) => ({
        ...item,
        place: item.endPlace,
        gapToLeader: item.endGap,
      }));
    }

    // During playback, calculate order from continuous race progress.
    if (racePlaying || raceElapsed > 0) {
      return applyLiveOrder(field);
    }

    // Ready at the start of a lap: preserve the official starting order.
    const startOrdered = [...field].sort(
      (a, b) => a.startPlace - b.startPlace || a.endPlace - b.endPlace,
    );
    const placeById = new Map(startOrdered.map((item, index) => [item.id, index + 1]));

    return field.map((item) => ({
      ...item,
      place: placeById.get(item.id) ?? item.endPlace,
      gapToLeader: item.startGap,
    }));
  }, [racePack, raceLapRows, raceStartRows, raceLap, raceLeaderDuration, raceElapsed, racePlaying]);

  // Static lap geometry for imperative playback (not rebuilt every elapsed tick).
  // TrackMap uses these startT / lapDuration values with the shared elapsedRef.
  const raceMotionDriversStable = useMemo(() => {
    if (!racePack || !raceLapRows.length) return [] as RaceMotionDriver[];

    const startByNumber = new Map(raceStartRows.map((row) => [row.driverNumber, row]));
    const refLap =
      raceStartRows[0]?.lapDuration ??
      raceLapRows[0]?.lapDuration ??
      raceLeaderDuration;

    return [...raceLapRows]
      .sort((a, b) => a.driverNumber - b.driverNumber)
      .map((row) => {
        const remote = racePack.drivers.find((driver) => driver.driverNumber === row.driverNumber);
        const matched = remote ? matchRosterToRaceDriver(remote) : null;
        const start = startByNumber.get(row.driverNumber);
        const startGap = raceLap <= 1 ? 0 : (start?.gapToLeader ?? row.gapToLeader);
        const lapDuration = row.lapDuration && row.lapDuration > 0 ? row.lapDuration : raceLeaderDuration;
        const startT = raceLap <= 1 ? 0 : startProgressFromGap(startGap, refLap);

        return {
          id: matched?.driver.id ?? `of1-${row.driverNumber}`,
          startT,
          lapDuration,
        };
      });
  }, [racePack, raceLapRows, raceStartRows, raceLap, raceLeaderDuration]);

  // Only pass raceMotion to the map while playing, so idle markers use React state instead
  const raceMotion = useMemo<RaceMotion | null>(
    () =>
      racePlaying && raceMotionDriversStable.length
        ? { elapsedRef: raceElapsedRef, drivers: raceMotionDriversStable }
        : null,
    [racePlaying, raceMotionDriversStable],
  );

  // Standings list for the telemetry panel, sorted by live place
  const raceStandings = useMemo(
    () =>
      raceField
        .map((item) => ({
        id: item.id,
        short: item.short,
        color: item.color,
        place: item.place,
        gapToLeader: item.gapToLeader,
        lapDuration: item.lapDuration,
        }))
        .sort((a, b) => a.place - b.place),
    [raceField],
  );

  // Historical fastest rows: metric by sector, filter empties, sort ascending, add rank
  const historicalRows = useMemo(() => {
    return fastestSessionDrivers(fastestPack, sessionMode)
      .map((entry) => ({
        entry,
        metric: fastestDriverMetric(entry, sector),
      }))
      .filter((row) => row.metric != null && row.metric > 0)
      .sort((a, b) => (a.metric as number) - (b.metric as number) || a.entry.position - b.entry.position)
      .map((row, index) => ({ ...row, rank: index + 1 }));
  }, [fastestPack, sessionMode, sector]);

  // Markers drawn on the TrackMap. Fastest mode keeps the track clear (overlay only).
  const markers = useMemo(() => {
    // FASTEST uses the overlay list - keep the track clear.
    if (trackViewMode !== "raceLaps") return [] as DriverMarker[];
    if (!raceField.length) return [] as DriverMarker[];

    return raceField.map((item) => ({
      id: item.id,
      name: driverTrackLabel(item.name),
      color: item.color,
      lapSeconds: item.lapDuration,
      place: item.place,
      headshot: item.headshot,
      initials: item.initials,
      pathT: item.pathT,
      liveMotion: racePlaying,
      gapLabel: formatGap(item.gapToLeader),
    }));
  }, [trackViewMode, raceField, racePlaying]);

  // Key that remounts / resets map replay when the session, lap, or selection changes
  const replayKey = useMemo(
    () =>
      trackViewMode === "raceLaps"
        ? `race-${racePack?.sessionMeta.sessionKey ?? "none"}-L${raceLap}`
        : `${pack?.session.session_key ?? "none"}-${sessionMode}-${selectedDriverIds.join(",")}`,
    [trackViewMode, racePack?.sessionMeta.sessionKey, raceLap, pack?.session.session_key, sessionMode, selectedDriverIds],
  );

  // Year shown next to lap times in the telemetry UI
  const lapSourceYear =
    trackViewMode === "raceLaps"
      ? racePack?.year ?? null
      : fastestPack?.year ?? fastestYear ?? pack?.sourceYear ?? null;

  // Keep the elapsed ref in sync for the imperative animation loop
  useEffect(() => {
    raceElapsedRef.current = raceElapsed;
  }, [raceElapsed]);

  // Keep the lap ref in sync so the loop can advance laps without stale state
  useEffect(() => {
    raceLapRef.current = raceLap;
  }, [raceLap]);

  // Keep the lap-count ref in sync for end-of-race detection
  useEffect(() => {
    raceLapCountRef.current = racePack?.lapCount ?? 1;
  }, [racePack?.lapCount]);

  // requestAnimationFrame playback loop for race-laps mode.
  // Advances elapsed by dt * rate, auto-rolls into the next lap, and throttles React UI updates.
  useEffect(() => {
    if (!racePlaying || trackViewMode !== "raceLaps") return;

    let frame = 0;
    let last = performance.now();
    let lastUi = 0;
    const UI_MS = 100;

    const tick = (now: number) => {
      // Convert wall-clock delta into simulated race seconds at the chosen rate
      const dt = ((now - last) / 1000) * racePlayRate;
      last = now;
      const next = raceElapsedRef.current + dt;

      // Reached (or passed) the end of the current lap
      if (next >= raceLeaderDuration) {
        const currentLap = raceLapRef.current;
        const maxLap = raceLapCountRef.current;

        if (currentLap < maxLap) {
          // Keep playing into the next lap; carry tiny overflow so motion stays continuous.
          const overflow = Math.max(0, next - raceLeaderDuration);
          raceElapsedRef.current = overflow;
          setRaceElapsed(overflow);
          setRaceLap(currentLap + 1);
          return;
        }

        // Final lap finished: pin to the end and stop playing
        raceElapsedRef.current = raceLeaderDuration;
        setRaceElapsed(raceLeaderDuration);
        setRacePlaying(false);
        return;
      }

      raceElapsedRef.current = next;

      // Throttle React UI (standings / progress); marker transforms update imperatively.
      if (now - lastUi >= UI_MS) {
        lastUi = now;
        setRaceElapsed(next);
      }

      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(frame);
  }, [racePlaying, racePlayRate, trackViewMode, raceLeaderDuration, raceLap]);

  // Changing the scrubbed lap always pauses and resets elapsed to the start of that lap
  const setRaceLapAndReset = (lap: number) => {
    setRacePlaying(false);
    setRaceElapsed(0);
    raceElapsedRef.current = 0;
    setRaceLap(lap);
  };

  // Play / pause toggle. If we are sitting at the end of a lap, restart from 0 first.
  const toggleRacePlay = () => {
    if (!racePack || !raceLapRows.length) return;

    if (racePlaying) {
      setRacePlaying(false);
      return;
    }

    // At end of a lap (usually the finale): restart from the start of that lap.
    if (raceElapsed >= raceLeaderDuration) {
      setRaceElapsed(0);
      raceElapsedRef.current = 0;
    }

    setRacePlaying(true);
  };

  // Status string shown in the telemetry controls panel
  const telemetryLabel = useMemo(() => {
    if (trackViewMode === "raceLaps") {
      if (telemetryStatus === "loading" && !racePack) return `Loading ${raceLapYear} race laps…`;

      if (!racePack) {
        return raceLapYears.length
          ? `No ${raceLapYear} race laps for ${circuit.shortName}. Try another year.`
          : `No race laps for ${circuit.shortName} yet.`;
      }

      if (racePlaying) {
        return `${racePack.meeting.meetingName} · ${racePack.year} · playing lap ${raceLap} at ${racePlayRate}×`;
      }

      if (telemetryStatus === "loading") {
        return `${circuit.shortName} · ${raceLapYear} · loading…`;
      }

      return `${racePack.meeting.meetingName} · ${racePack.year} · scrub to a lap, then START`;
    }

    if (telemetryStatus === "loading" && !historicalRows.length) {
      return `Loading ${fastestYear} ${sessionMode === "Qualifying" ? "quali" : "race"} times…`;
    }

    if (telemetryStatus === "error" && !historicalRows.length) {
      return telemetryError || "Telemetry unavailable for this circuit.";
    }

    if (!historicalRows.length) {
      return `No ${fastestYear} ${sessionMode === "Qualifying" ? "quali" : "race"} times for ${circuit.shortName} yet.`;
    }

    return `${circuit.shortName} · ${fastestYear} · ${sessionMode === "Qualifying" ? "QUALI" : "RACE"}`;
  }, [
    trackViewMode,
    telemetryStatus,
    racePack,
    circuit.shortName,
    telemetryError,
    historicalRows.length,
    sessionMode,
    fastestYear,
    racePlaying,
    raceLap,
    racePlayRate,
    raceLapYear,
    raceLapYears.length,
  ]);

  // Year picker for fastest mode (no-op if the same year is clicked again)
  const selectFastestYear = (year: number) => {
    if (year === fastestYear) return;
    setFastestYear(year);
  };

  // Step the circuit index forward / backward, clamped to the calendar bounds
  const changeTrack = (direction: number) => setTrackIndex((current) => Math.min(Math.max(current + direction, 0), f1Data.circuits.length - 1));

  // Year picker for race-laps mode: also pause and reset playback
  const selectRaceLapYear = (year: number) => {
    if (year === raceLapYear) return;
    setRaceLapYear(year);
    setRacePlaying(false);
    setRaceElapsed(0);
    raceElapsedRef.current = 0;
  };

  // Switch between fastest overlay and race-lap replay.
  // Opening fastest auto-opens the overlay. Race-laps may jump to a circuit that has packs.
  const selectTrackViewMode = (mode: TrackViewMode) => {
    setTrackViewMode(mode);
    setRacePlaying(false);
    setRaceElapsed(0);
    raceElapsedRef.current = 0;

    if (mode === "fastest") setFastestOverlayOpen(true);

    if (mode === "raceLaps" && !racePack && !raceLapYears.length && raceLapCatalog) {
      const fallback = f1Data.circuits.findIndex((item) => yearsForCircuit(raceLapCatalog, item.id).length > 0);
      if (fallback >= 0) setTrackIndex(fallback);
    }
  };

  // Choosing Quali / Race from telemetry also forces fastest mode and opens the overlay
  const selectFastestSession = (mode: SessionMode) => {
    setTrackViewMode("fastest");
    setSessionMode(mode);
    setFastestOverlayOpen(true);
    setRacePlaying(false);
    setRaceElapsed(0);
    raceElapsedRef.current = 0;
  };

  // Toggle a driver id in / out of the selectedDriverIds list
  const toggleDriver = (driverId: string) => {
    setSelectedDriverIds((current) => (
      current.includes(driverId) ? current.filter((id) => id !== driverId) : [...current, driverId]
    ));
  };

  // Remove a driver from the compare strip (always removes, never adds)
  const removeDriver = (driverId: string) => {
    setSelectedDriverIds((current) => current.filter((id) => id !== driverId));
  };

  // Select a team in the standings rail. toggle=true allows clicking again to collapse.
  const selectTeam = (teamId: string, { toggle = true }: { toggle?: boolean } = {}) => {
    setSelectedTeamId((current) => {
      if (toggle && current === teamId) return null;
      return teamId;
    });
  };

  return (
    <main className="page page--track page--track-landing">
      {/* Full landing composition: map stage + standings / pit-wall rail */}
      <section className="landing-track" aria-label="Interactive circuit landing">
        <div className="landing-track-frame">
          <div className="landing-track-main">
            {/* Overlay chrome sitting above the map: title, selector, zoom / orbit */}
            <div className="landing-track-overlay">
              <div className="landing-track-left">
                <div className="landing-track-title">
                  <span className="eyebrow">
                    {f1Data.season} CALENDAR
                  </span>
                  <span className="eyebrow landing-track-title__round">
                    ROUND {circuit.round.toString().padStart(2, "0")} / {roundTotal}
                    {circuit.status === "next" ? " · NEXT UP" : ""}
                  </span>
                  <h1>{circuit.name}</h1>
                  <p>{circuit.city}, {circuit.country}</p>
                </div>

                {/* Vertical list of circuits for direct selection */}
                <TrackSelector
                  circuits={f1Data.circuits}
                  selectedIndex={trackIndex}
                  onSelect={setTrackIndex}
                  variant="vertical"
                />
              </div>

              <div className="landing-track-actions">
                {/* Previous / next circuit arrows */}
                <div className="track-arrows">
                  <button type="button" aria-label={`Previous circuit: ${previousCircuit.shortName}`} onClick={() => changeTrack(-1)} disabled={trackIndex === 0}>←</button>
                  <button type="button" aria-label={`Next circuit: ${nextCircuit.shortName}`} onClick={() => changeTrack(1)} disabled={trackIndex === f1Data.circuits.length - 1}>→</button>
                </div>

                {/* Zoom out / reset / zoom in / orbit toggle */}
                <div className="stage-controls">
                  <button type="button" onClick={() => setZoom((current) => Math.max(0.86, +(current - 0.08).toFixed(2)))} aria-label="Zoom out">−</button>
                  <button type="button" onClick={() => setZoom(1)} aria-label="Reset zoom">{Math.round(zoom * 100)}%</button>
                  <button type="button" onClick={() => setZoom((current) => Math.min(1.28, +(current + 0.08).toFixed(2)))} aria-label="Zoom in">+</button>
                  <button type="button" className={orbit ? "is-active" : ""} onClick={() => setOrbit((current) => !current)}>{orbit ? "STOP" : "ORBIT"}</button>
                </div>
              </div>
            </div>

            {/* Map stage: circuit SVG / 3D path, markers, and optional fastest overlay */}
            <div className="track-stage track-stage--hero">
              <TrackMap
                circuit={circuit}
                zoom={zoom}
                orbit={orbit}
                markers={markers}
                sector={sector}
                replayKey={replayKey}
                raceMotion={raceMotion}
              />

              {/* Fastest times overlay panel (only in fastest mode while open) */}
              {trackViewMode === "fastest" && fastestOverlayOpen ? (
                <div className="fastest-overlay" aria-label={`${sessionMode} historical fastest times`}>
                  <div className="fastest-overlay__panel">
                    <div className="fastest-overlay__head">
                      <div>
                        <span className="eyebrow">
                          FASTEST · {sessionMode === "Qualifying" ? "QUALI TIME" : "RACE TIME"} · {fastestYear}
                        </span>
                        <strong>{circuit.shortName}</strong>
                      </div>
                      <div className="fastest-overlay__head-meta">
                        <span>
                          {telemetryStatus === "loading"
                            ? "LOADING"
                            : sector === "all"
                              ? "LAP"
                              : `S${sector}`}
                          {" · "}
                          {historicalRows.length ? `${historicalRows.length} DRIVERS` : "NO DATA"}
                        </span>
                        <button
                          type="button"
                          className="fastest-overlay__close"
                          aria-label="Close fastest times"
                          onClick={() => setFastestOverlayOpen(false)}
                        >
                          ×
                        </button>
                      </div>
                    </div>

                    {/* Keep the previous list visible while a soft reload runs */}
                    {historicalRows.length ? (
                      <ol
                        className="fastest-overlay__list"
                        onScroll={(event) => {
                          // Briefly show the scrollbar while the user scrolls the list
                          const el = event.currentTarget;
                          el.classList.add("is-scrolling");

                          if (fastestListScrollTimer.current != null) {
                            window.clearTimeout(fastestListScrollTimer.current);
                          }

                          fastestListScrollTimer.current = window.setTimeout(() => {
                            el.classList.remove("is-scrolling");
                            fastestListScrollTimer.current = null;
                          }, 700);
                        }}
                      >
                        {/* One ranked row per historical fastest entry */}
                        {historicalRows.map(({ entry, metric, rank }) => (
                          <li
                            key={`${fastestPack?.circuitId ?? "pack"}-${fastestPack?.year ?? fastestYear}-${entry.driverNumber}-${rank}`}
                            style={
                              entry.teamColour
                                ? ({ "--team-color": entry.teamColour } as CSSProperties)
                                : undefined
                            }
                          >
                            <span className="fastest-overlay__rank">P{rank}</span>
                            <span className="fastest-overlay__driver">
                              <span className="fastest-overlay__driver-main">
                                <span className="fastest-overlay__year">#{entry.driverNumber}</span>
                                <b style={entry.teamColour ? { color: entry.teamColour } : undefined}>{entry.acronym}</b>
                              </span>
                              <small>{entry.fullName}</small>
                            </span>
                            <span className="fastest-overlay__team">{entry.teamName}</span>
                            <span className="fastest-overlay__time">
                              {sector === "all" ? formatLapTime(metric) : formatSectorTime(metric)}
                            </span>
                          </li>
                        ))}
                      </ol>
                    ) : telemetryStatus === "loading" ? (
                      <p className="fastest-overlay__empty">Loading {fastestYear} times…</p>
                    ) : (
                      <p className="fastest-overlay__empty">
                        {telemetryError || `No ${sessionMode === "Qualifying" ? "quali" : "race"} times for this circuit yet.`}
                      </p>
                    )}
                  </div>
                </div>
              ) : null}
            </div>

            {/* Circuit stats strip under the map: length, turns, when, race start */}
            <div className="landing-stats-bar" aria-label="Circuit stats">
              <div className="landing-stats-bar-inner">
                <div>
                  <small>LENGTH</small>
                  <strong>{circuit.length}</strong>
                </div>
                <div>
                  <small>TURNS</small>
                  <strong>{circuit.turns}</strong>
                </div>
                <div>
                  <small>WHEN</small>
                  <strong>{circuit.when}</strong>
                </div>
                <div>
                  <small>RACE START</small>
                  <strong>{circuit.timeLabel ?? "TBD"}</strong>
                  <span>{circuit.dateLabel || "\u00A0"}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Right rail: standings checkpoints + telemetry / pit-wall controls */}
          <aside className="landing-checkpoint-rail" aria-label="Standings and pit wall">
            <div className="checkpoint-block">
              <div className="checkpoint-heading">
                <span className="eyebrow">{standingsMode === "teams" ? "TEAM CHECKPOINTS" : "DRIVER STANDINGS"}</span>

                {/* Toggle between constructor and driver standings lists */}
                <div className="standings-toggle" role="group" aria-label="Standings mode">
                  <button
                    type="button"
                    className={standingsMode === "teams" ? "is-active" : ""}
                    aria-pressed={standingsMode === "teams"}
                    onClick={() => setStandingsMode("teams")}
                  >
                    TEAMS
                  </button>
                  <button
                    type="button"
                    className={standingsMode === "drivers" ? "is-active" : ""}
                    aria-pressed={standingsMode === "drivers"}
                    onClick={() => setStandingsMode("drivers")}
                  >
                    DRIVERS
                  </button>
                </div>
              </div>

              <div className="checkpoint-list">
                {standingsMode === "teams"
                  ? f1Data.teams.map((team) => {
                      const isSelected = selectedTeamId === team.id;

                      return (
                        <div
                          key={team.id}
                          className={`checkpoint-team ${isSelected ? "is-expanded" : ""}`}
                          style={{ "--team-color": team.color } as CSSProperties}
                        >
                          {/* Clicking a team expands / collapses its driver cards */}
                          <button
                            type="button"
                            className={`checkpoint-item ${isSelected ? "is-selected" : ""}`}
                            onClick={() => selectTeam(team.id)}
                            aria-pressed={isSelected}
                            aria-expanded={isSelected}
                            aria-label={isSelected ? `Collapse ${team.name}` : `Select ${team.name}`}
                          >
                            <i className="checkpoint-dot" />
                            <span className="checkpoint-copy">
                              <strong>{team.shortName}</strong>
                              <small>P{team.position} / {team.points} PTS</small>
                            </span>
                          </button>

                          {/* Expand cards animate in when this team is selected */}
                          <AnimatePresence initial={false}>
                            {isSelected ? (
                              <TeamExpandCards
                                key={`${team.id}-expand`}
                                team={team}
                                selectedDriverIds={selectedDriverIds}
                                onToggleDriver={toggleDriver}
                                driverViews={driverViews}
                                lapSourceYear={lapSourceYear}
                              />
                            ) : null}
                          </AnimatePresence>
                        </div>
                      );
                    })
                  : driverStandings.map((driver) => {
                      const isMapped = selectedDriverIds.includes(driver.id);

                      return (
                        <button
                          type="button"
                          key={driver.id}
                          className={`checkpoint-item checkpoint-item--driver ${isMapped ? "is-on-track" : ""}`}
                          style={{ "--team-color": driver.teamColor } as CSSProperties}
                          onClick={() => {
                            // Selecting a driver also focuses their team (without toggle-collapse)
                            selectTeam(driver.teamId, { toggle: false });
                            toggleDriver(driver.id);
                          }}
                          aria-pressed={isMapped}
                          aria-label={isMapped ? `${driver.name} on track - click to remove` : `Add ${driver.name} to track`}
                        >
                          <span className={`track-status-dot ${isMapped ? "is-live" : ""}`} aria-hidden="true" />
                          <DriverAvatar
                            team={driver.team}
                            initials={driver.initials}
                            headshot={driver.headshot}
                            name={driver.name}
                          />
                          <span className="checkpoint-copy">
                            <strong>{driver.name}</strong>
                            <small>
                              {isMapped ? "ON TRACK" : `P${driver.position} / ${driver.points} PTS`}
                              {" · "}
                              {driver.teamName}
                            </small>
                          </span>
                          <span className={`track-status-flag ${isMapped ? "is-live" : ""}`}>
                            {isMapped ? "ON" : "ADD"}
                          </span>
                        </button>
                      );
                    })}
              </div>
            </div>

            {/* Pit-wall style telemetry controls under the standings list */}
            <div className="landing-rail-quickview">
              <TelemetryControls
                selectedDriverIds={selectedDriverIds}
                onRemoveDriver={removeDriver}
                driverViews={driverViews}
                sessionMode={sessionMode}
                onSessionMode={selectFastestSession}
                sector={sector}
                onSector={setSector}
                telemetryStatus={telemetryStatus}
                telemetryLabel={telemetryLabel}
                lapSourceYear={lapSourceYear}
                trackViewMode={trackViewMode}
                onTrackViewMode={selectTrackViewMode}
                racePack={racePack}
                raceLap={raceLap}
                onRaceLap={setRaceLapAndReset}
                raceLapYear={raceLapYear}
                raceLapYears={raceLapYearsAll}
                onRaceLapYear={selectRaceLapYear}
                fastestYear={fastestYear}
                fastestYears={fastestYearsAll.length ? fastestYearsAll : fastestYears}
                onFastestYear={selectFastestYear}
                raceStandings={raceStandings}
                racePlaying={racePlaying}
                onToggleRacePlay={toggleRacePlay}
                racePlayRate={racePlayRate}
                onRacePlayRate={setRacePlayRate}
                racePlayProgress={racePlayProgress}
              />
            </div>
          </aside>
        </div>
      </section>
    </main>
  );
}
