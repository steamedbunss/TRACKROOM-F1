import { useEffect, useRef, useState } from "react";
import type { FastestDriverRow } from "../lib/openf1/fastest";
import { SimEngine } from "./engine/Engine";
import type { HudSnapshot } from "./types";
import { formatGap, formatLapTime, writeBestMs } from "./bestTimes";
import { SimMinimap } from "./SimMinimap";

//Props contains the selected circuit, ghost, settings, and lobby callback
type Props = {
  circuitId: string;
  circuitName: string;
  svgUrl: string;
  realTrackLengthMetres: number;
  ghostRow: FastestDriverRow | null;
  initialBestMs: number | null;
  racingLineEnabled: boolean;
  onExit: () => void;
};

//SimApp connects the Three.js simulation engine to the React dashboard
export function SimApp({
  circuitId,
  circuitName,
  svgUrl,
  realTrackLengthMetres,
  ghostRow,
  initialBestMs,
  racingLineEnabled,
  onExit,
}: Props) {
  //canvasRef gives the simulation engine access to the drawing surface
  const canvasRef = useRef<HTMLCanvasElement>(null);

  //engineRef keeps the active engine available to button handlers
  const engineRef = useRef<SimEngine | null>(null);

  //These state values drive the dashboard, loading message, and error message
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [bestMs, setBestMs] = useState<number | null>(initialBestMs);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  //Create the engine when the selected simulation setup changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    //cancelled prevents asynchronous callbacks from updating an unmounted component
    let cancelled = false;

    //Pass the selected setup and React callbacks into the simulation engine
    const engine = new SimEngine(canvas, {
      circuitId,
      svgUrl,
      realTrackLengthMetres,
      ghostRow,
      bestMs: initialBestMs,
      racingLineEnabled,
      onHud: (snap) => {
        if (!cancelled) setHud(snap);
      },
      onBest: (timeMs) => {
        const next = writeBestMs(circuitId, timeMs);
        setBestMs(next);
      },
    });
    engineRef.current = engine;

    //Start loading the circuit and report either success or a readable error
    engine
      .start()
      .then(() => {
        if (!cancelled) setLoading(false);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLoading(false);
          setError(err instanceof Error ? err.message : "Failed to start SIM");
        }
      });

    //Dispose of graphics resources and callbacks before leaving the simulation
    return () => {
      cancelled = true;
      engine.dispose();
      engineRef.current = null;
    };
  }, [circuitId, svgUrl, realTrackLengthMetres, ghostRow, initialBestMs, racingLineEnabled]);

  //togglePause switches between the paused and running states
  const togglePause = () => {
    engineRef.current?.setPaused(!(hud?.paused ?? false));
  };

  //retry resets the engine so the player can attempt another lap
  const retry = () => {
    engineRef.current?.retry();
  };

  //Hide the live lap time until the countdown and start line are complete
  const lapDisplay =
    !hud || hud.phase === "countdown" || hud.phase === "armed" ? "-" : formatLapTime(hud.raceElapsed);

  return (
    <div className="sim-stage">
      {/* The engine renders the 3D circuit and car inside this canvas */}
      <canvas ref={canvasRef} className="sim-canvas" />

      {/* The dashboard is rendered above the canvas as regular React content */}
      <div className="sim-hud">
        <div className="sim-hud__top">
          <div>
            <p className="sim-kicker">SIM</p>
            <h1>{circuitName}</h1>
          </div>
          <div className="sim-hud__actions">
            <button type="button" onClick={togglePause}>
              {hud?.paused ? "Resume" : "Pause"}
            </button>
            <button type="button" onClick={onExit}>
              Lobby
            </button>
          </div>
        </div>

        {/* Show loading and startup errors before live telemetry is available */}
        {loading && <p className="sim-banner">Loading circuit...</p>}
        {error && <p className="sim-banner sim-banner--error">{error}</p>}

        {/* Draw live telemetry only after the engine has produced a valid snapshot */}
        {hud && !error && (
          <>
            <div className="sim-hud__telemetry">
              <div>
                <span>Lap</span>
                <strong>{lapDisplay}</strong>
              </div>
              <div>
                <span>Best</span>
                <strong>{bestMs != null ? formatLapTime(bestMs / 1000) : "-"}</strong>
              </div>
              <div>
                <span>Gap</span>
                <strong className={gapClass(hud.gapSeconds)}>{formatGap(hud.gapSeconds)}</strong>
              </div>
              <div>
                <span>Speed</span>
                <strong>{Math.round(hud.speedMps * 3.6)} km/h</strong>
              </div>
            </div>

            {/* The minimap is optional because it is unavailable during early startup */}
            {hud.minimap && <SimMinimap data={hud.minimap} />}

            {hud.countdown != null && hud.phase === "countdown" && (
              <p className="sim-countdown">{hud.countdown > 0 ? hud.countdown : "GO"}</p>
            )}

            {hud.lapInvalid && <p className="sim-banner sim-banner--warn">Lap invalidated: cut track</p>}
            {hud.paused && <p className="sim-banner">Paused</p>}

            {hud.ghostLabel && (
              <div className="sim-ghost-label">
                <span>
                  Arcade ghost {hud.ghostLabel}
                  {hud.ghostAdjustedLapSeconds != null
                    ? ` · target ${formatLapTime(hud.ghostAdjustedLapSeconds)}`
                    : ""}
                  {hud.ghostFinished ? " · finished" : ""}
                </span>
                {hud.ghostRealLapSeconds != null &&
                  hud.ghostCourseScale != null &&
                  hud.ghostPaceCorrection != null && (
                  <small>
                    Real qualifying {formatLapTime(hud.ghostRealLapSeconds)} · {Math.round(hud.ghostCourseScale * 100)}% course · human pace ×{hud.ghostPaceCorrection.toFixed(2)}
                  </small>
                )}
              </div>
            )}

            <p className="sim-help">W throttle · Space brake · S reverse · A/D steer · R restart · Esc pause</p>

            {/* The finish panel gives the result and actions for the next attempt */}
            {hud.finished && (
              <div className="sim-finish">
                <h2>{hud.lapInvalid ? "Lap invalid" : "Lap complete"}</h2>
                <p className="sim-finish__time">{formatLapTime(hud.raceElapsed)}</p>
                {hud.finishGapSeconds != null && (
                  <p className={gapClass(hud.finishGapSeconds)}>Gap {formatGap(hud.finishGapSeconds)}</p>
                )}
                <div className="sim-hud__actions">
                  <button type="button" onClick={retry}>
                    Retry
                  </button>
                  <button type="button" onClick={onExit}>
                    Change setup
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

//gapClass selects the color that shows whether the player is ahead or behind
function gapClass(gap: number | null) {
  if (gap == null) return "";
  if (gap < 0) return "is-ahead";
  if (gap > 0) return "is-behind";
  return "";
}
