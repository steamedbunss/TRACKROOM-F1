import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { f1Data } from "../lib/api/f1Data";
import {
  fastestSessionDrivers,
  fastestYearsForCircuit,
  loadFastestRacePack,
  loadFastestYearCatalog,
  type FastestDriverRow,
  type FastestYearCatalog,
} from "../lib/openf1/fastest";
import { readBestMs } from "../sim/bestTimes";
import { validateGhostData } from "../sim/ghost/validateGhost";
import { resolveTrackConfig } from "../sim/track/TrackGameConfig";

//Load the large 3D simulation bundle only after the player starts a lap
const SimApp = lazy(() => import("../sim/SimApp").then((m) => ({ default: m.SimApp })));

//SessionSetup stores the three choices made in the simulation lobby
type SessionSetup = {
  circuitId: string;
  year: number | null;
  driverNumber: number | null;
};

//This key stores the player's racing-line preference in the browser
const RACING_LINE_STORAGE_KEY = "trackroom:sim:racing-line";

//SimPage displays the setup lobby and launches the selected flying lap
export default function SimPage() {
  //Only circuits with an SVG path can be used by the simulation engine
  const circuits = f1Data.circuits.filter((c) => Boolean(c.svg));
  const defaultCircuit = circuits.find((c) => c.id === "austria") ?? circuits[0];

  //setup contains the current circuit, year, and optional ghost driver
  const [setup, setSetup] = useState<SessionSetup>({
    circuitId: defaultCircuit?.id ?? "austria",
    year: null,
    driverNumber: null,
  });

  //These values control the lobby, downloaded timing data, and status messages
  const [playing, setPlaying] = useState(false);
  const [catalog, setCatalog] = useState<FastestYearCatalog | null>(null);
  const [drivers, setDrivers] = useState<FastestDriverRow[]>([]);
  const [packError, setPackError] = useState<string | null>(null);
  const [loadingPack, setLoadingPack] = useState(false);
  //Read the saved racing-line preference when the page first loads
  const [racingLineEnabled, setRacingLineEnabled] = useState(() =>
    typeof window === "undefined" ? true : window.localStorage.getItem(RACING_LINE_STORAGE_KEY) !== "off",
  );

  //Save racing-line changes so the preference survives a page refresh
  useEffect(() => {
    window.localStorage.setItem(RACING_LINE_STORAGE_KEY, racingLineEnabled ? "on" : "off");
  }, [racingLineEnabled]);

  //Resolve the selected circuit, its available years, and simulation configuration
  const circuit = circuits.find((c) => c.id === setup.circuitId) ?? defaultCircuit;
  const years = useMemo(() => fastestYearsForCircuit(catalog, setup.circuitId), [catalog, setup.circuitId]);
  const config = resolveTrackConfig(setup.circuitId);

  //Load the lightweight catalog that lists available fastest-lap files
  useEffect(() => {
    let cancelled = false;
    loadFastestYearCatalog().then((cat) => {
      if (!cancelled) setCatalog(cat);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  //Choose a valid default year whenever the selected circuit changes
  useEffect(() => {
    if (!years.length) {
      setSetup((s) => ({ ...s, year: null, driverNumber: null }));
      setDrivers([]);
      return;
    }
    setSetup((s) => ({
      ...s,
      year: s.year && years.includes(s.year) ? s.year : years[0],
      driverNumber: null,
    }));
  }, [setup.circuitId, years]);

  //Download the qualifying driver pack for the selected circuit and year
  useEffect(() => {
    if (!setup.year) {
      setDrivers([]);
      return;
    }

    //AbortController cancels the old request when the user changes the setup
    const controller = new AbortController();
    setLoadingPack(true);
    setPackError(null);

    loadFastestRacePack(setup.circuitId, setup.year, controller.signal)
      .then((pack) => {
        const rows = fastestSessionDrivers(pack, "Qualifying");
        setDrivers(rows);
        if (!rows.length) setPackError("No qualifying fastest data for this circuit/year.");
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setDrivers([]);
        setPackError("Failed to load ghost pack.");
      })
      .finally(() => setLoadingPack(false));

    return () => controller.abort();
  }, [setup.circuitId, setup.year]);

  //Find the complete timing row for the selected ghost driver
  const ghostRow =
    setup.driverNumber == null
      ? null
      : (drivers.find((d) => d.driverNumber === setup.driverNumber) ?? null);

  //Validate each driver so unavailable timing rows can be disabled in the menu
  const ghostSelectable = drivers.map((row) => {
    const validation = validateGhostData(row, config.sectorPathT);
    return { row, validation };
  });

  //Replace the lobby with the lazily loaded simulation after Start is selected
  if (playing && circuit) {
    return (
      <Suspense
        fallback={
          <div className="sim-lobby">
            <p className="sim-banner">Starting SIM...</p>
          </div>
        }
      >
        <SimApp
          circuitId={circuit.id}
          circuitName={circuit.name}
          svgUrl={circuit.svg}
          realTrackLengthMetres={parseCircuitLengthMetres(circuit.length)}
          ghostRow={
            ghostRow && validateGhostData(ghostRow, config.sectorPathT).mode !== "disabled" ? ghostRow : null
          }
          initialBestMs={readBestMs(circuit.id)}
          racingLineEnabled={racingLineEnabled}
          onExit={() => setPlaying(false)}
        />
      </Suspense>
    );
  }

  return (
    <div className="sim-lobby page-inset">
      {/* Introduce the simulation and explain the setup process */}
      <header className="sim-lobby__header">
        <p className="sim-kicker">SIM 04</p>
        <h1>Flying lap</h1>
        <p className="sim-lobby__deck">
          Chase-cam arcade laps on real F1 layouts. Pick a circuit, then optionally choose a qualifying
          driver to race against as a ghost before you start.
        </p>
      </header>

      {/* These menus define the circuit, ghost, and driving assistance */}
      <div className="sim-lobby__grid">
        <label className="sim-field">
          <span>Circuit</span>
          <select
            value={setup.circuitId}
            onChange={(e) => setSetup((s) => ({ ...s, circuitId: e.target.value, driverNumber: null }))}
          >
            {circuits.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>

        <label className="sim-field">
          <span>Race against · year</span>
          <select
            value={setup.year ?? ""}
            disabled={!years.length}
            onChange={(e) =>
              setSetup((s) => ({
                ...s,
                year: e.target.value ? Number(e.target.value) : null,
                driverNumber: null,
              }))
            }
          >
            {!years.length && <option value="">No quali packs</option>}
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>

        <label className="sim-field">
          <span>Race against · driver</span>
          <select
            value={setup.driverNumber ?? ""}
            disabled={loadingPack || !drivers.length}
            onChange={(e) =>
              setSetup((s) => ({
                ...s,
                driverNumber: e.target.value ? Number(e.target.value) : null,
              }))
            }
          >
            <option value="">None - solo lap</option>
            {ghostSelectable.map(({ row, validation }) => (
              <option key={row.driverNumber} value={row.driverNumber} disabled={validation.mode === "disabled"}>
                #{row.driverNumber} {row.acronym} · {row.lapSeconds.toFixed(3)}s
                {validation.mode === "sector" ? " (pace)" : validation.mode === "lap" ? " (lap-time)" : " (unavailable)"}
              </option>
            ))}
          </select>
        </label>

        <label className="sim-field">
          <span>Racing line</span>
          <select
            value={racingLineEnabled ? "on" : "off"}
            onChange={(event) => setRacingLineEnabled(event.target.value === "on")}
          >
            <option value="on">On · dynamic braking guide</option>
            <option value="off">Off</option>
          </select>
        </label>
      </div>

      {/* Report timing-data status without preventing a solo lap */}
      {packError && <p className="sim-banner sim-banner--warn">{packError}</p>}
      {loadingPack && <p className="sim-banner">Loading ghost pack…</p>}
      {ghostRow && (
        <p className="sim-pace-note">
          Arcade ghost pace uses the shortened SIM course plus a human-driving allowance. Relative qualifying pace is preserved. Real time: {ghostRow.lapSeconds.toFixed(3)}s.
        </p>
      )}

      {/* Start the selected session and show controls and model attribution */}
      <div className="sim-lobby__cta">
        <button type="button" className="sim-start" disabled={!circuit?.svg} onClick={() => setPlaying(true)}>
          Start flying lap
        </button>
        <p className="sim-help">Desktop keyboard only · local best times · no multiplayer</p>
        <p className="sim-model-credit">
          Car model based on{" "}
          <a href="https://skfb.ly/pFqGv" target="_blank" rel="noreferrer">
            “low poly f1”
          </a>{" "}
          by{" "}
          <a href="https://sketchfab.com/malik-alqarasinih" target="_blank" rel="noreferrer">
            malik-alqarasinih
          </a>
          , licensed under{" "}
          <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
            CC BY 4.0
          </a>
          . Modified for Trackroom.
        </p>
      </div>
    </div>
  );
}

//parseCircuitLengthMetres converts a displayed kilometre value into metres
function parseCircuitLengthMetres(length: string) {
  const kilometres = Number.parseFloat(length);
  return Number.isFinite(kilometres) && kilometres > 0 ? kilometres * 1000 : 0;
}
