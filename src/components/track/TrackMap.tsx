import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { SectorFilter } from "../../lib/api/openf1";
import { playbackProgress } from "../../lib/openf1/raceLaps";
import { samplePath } from "../../lib/openf1/project";
import type { Circuit } from "../../types/f1";
import type { DriverMarker, RaceMotion } from "../../types/track";
import {
  extractCircuitPath,
  LABEL_VIEW_SIZE,
  LABEL_Y_ABOVE,
  pathCache,
  pointAtProgress,
  resolvePlaceLabelOffsets,
} from "../../utils/trackGeometry";

// TrackMap draws the circuit SVG path, sector highlight, start/finish mark,
// and driver markers (parked, looping, or live race playback via rAF).

export function TrackMap({
  circuit,
  zoom,
  orbit,
  markers,
  sector,
  replayKey,
  raceMotion,
}: {
  circuit: Circuit;
  zoom: number;
  orbit: boolean;
  markers: DriverMarker[];
  sector: SectorFilter;
  replayKey: string;
  raceMotion?: RaceMotion | null;
}) {
  // Path `d` string for the circuit - start from cache when we already fetched it.

  const [pathD, setPathD] = useState(() => pathCache.get(circuit.svg) ?? "");

  // SVG root so the live race loop can query marker groups by data attribute.

  const svgRef = useRef<SVGSVGElement | null>(null);

  // Dense sample of the path used for parked positions and sector bands.

  const pathPoints = useMemo(() => samplePath(pathD, 480), [pathD]);

  // True when we have race-lap drivers that should be moved by requestAnimationFrame.

  const liveMotion = Boolean(raceMotion?.drivers.length);

  // Slice of pathPoints covering the selected sector (or null for "all").

  const sectorBand = useMemo(() => {
    if (sector === "all" || !pathPoints.length) return null;
    const start = sector === 1 ? 0 : sector === 2 ? 1 / 3 : 2 / 3;
    const end = sector === 1 ? 1 / 3 : sector === 2 ? 2 / 3 : 1;
    return pathPoints.filter((point) => point.t >= start && point.t <= end);
  }, [pathPoints, sector]);

  // SVG path origin ~ start/finish (F1DB has direction only, not S/F coords).

  const startFinish = pathPoints[0] ?? null;

  // Build a short tick line perpendicular to the first path segment for the S/F mark.

  const startFinishTick = useMemo(() => {
    if (!pathPoints[0] || !pathPoints[1]) return null;
    const a = pathPoints[0];
    const b = pathPoints[1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * 14;
    const ny = (dx / len) * 14;
    return {
      x1: a.x - nx,
      y1: a.y - ny,
      x2: a.x + nx,
      y2: a.y + ny,
      labelX: a.x + nx * 1.55,
      labelY: a.y + ny * 1.55,
    };
  }, [pathPoints]);

  // Fetch and cache the circuit SVG path when the selected circuit changes.

  useEffect(() => {
    let cancelled = false;
    const cached = pathCache.get(circuit.svg);

    if (cached) {
      setPathD(cached);
      return;
    }

    // Keep the previous path on screen until the next SVG is ready - avoids layout jump.

    fetch(circuit.svg)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load ${circuit.svg}`);
        return res.text();
      })
      .then((text) => {
        const next = extractCircuitPath(text);
        if (!next) throw new Error(`No path in ${circuit.svg}`);
        pathCache.set(circuit.svg, next);
        if (!cancelled) setPathD(next);
      })
      .catch(() => {
        // Leave the prior path in place on failure.
      });

    return () => {
      cancelled = true;
    };
  }, [circuit.svg]);

  // For parked (non-live) markers, precompute label offsets so place names do not overlap.

  const parkedPlaceOffsets = useMemo(() => {
    const items = markers
      .filter((marker) => !marker.liveMotion && marker.pathT != null)
      .map((marker) => {
        const point = pointAtProgress(pathPoints, marker.pathT as number);
        return {
          id: marker.id,
          t: marker.pathT as number,
          x: point?.x ?? LABEL_VIEW_SIZE / 2,
          y: point?.y ?? LABEL_VIEW_SIZE / 2,
        };
      });
    return resolvePlaceLabelOffsets(items);
  }, [markers, pathPoints]);

  // Smooth race playback: move markers via rAF + getPointAtLength (no React per frame).

  useEffect(() => {
    if (!liveMotion || !raceMotion || !pathD) return;
    const svg = svgRef.current;
    if (!svg) return;

    // Off-DOM path element used only for length / point sampling.

    const pathEl = document.createElementNS("http://www.w3.org/2000/svg", "path");
    pathEl.setAttribute("d", pathD);
    const length = pathEl.getTotalLength();
    if (!Number.isFinite(length) || length <= 0) return;

    // Look up each driver's marker group and place-label group once.

    const nodes = new Map<string, SVGGElement>();
    const placeNodes = new Map<string, SVGGElement>();
    const placeTexts = new Map<string, SVGTextElement>();

    for (const driver of raceMotion.drivers) {
      const id = CSS.escape(driver.id);
      const node = svg.querySelector(`[data-race-marker="${id}"]`) as SVGGElement | null;
      if (node) nodes.set(driver.id, node);
      const placeNode = svg.querySelector(`[data-race-place="${id}"]`) as SVGGElement | null;
      if (placeNode) {
        placeNodes.set(driver.id, placeNode);
        const text = placeNode.querySelector("text");
        if (text) placeTexts.set(driver.id, text);
      }
    }

    let frame = 0;

    // Each frame: read elapsed time, place markers along the path, nudge labels apart.

    const tick = () => {
      const elapsed = raceMotion.elapsedRef.current;
      const progress: Array<{ id: string; t: number; x: number; y: number }> = [];

      for (const driver of raceMotion.drivers) {
        const node = nodes.get(driver.id);
        if (!node) continue;
        const t = playbackProgress(driver.startT, elapsed, driver.lapDuration);
        const point = pathEl.getPointAtLength(length * t);
        progress.push({ id: driver.id, t, x: point.x, y: point.y });
        node.setAttribute("transform", `translate(${point.x} ${point.y})`);
      }

      const placeOffsets = resolvePlaceLabelOffsets(progress);

      for (const driver of raceMotion.drivers) {
        const placeNode = placeNodes.get(driver.id);
        if (!placeNode) continue;
        const offset = placeOffsets.get(driver.id) ?? { dx: 0, dy: 0, labelY: LABEL_Y_ABOVE };
        placeNode.setAttribute("transform", `translate(${offset.dx} ${offset.dy})`);
        const text = placeTexts.get(driver.id);
        if (text) text.setAttribute("y", String(offset.labelY));
      }

      frame = requestAnimationFrame(tick);
    };

    tick();
    return () => cancelAnimationFrame(frame);
  }, [liveMotion, raceMotion, pathD, replayKey, markers.length]);

  return (
    <div className={`track-map ${orbit ? "track-map--orbit" : ""}`} style={{ "--map-scale": zoom } as CSSProperties}>
      <div className="track-stage-canvas">
        {pathD ? (
          <svg
            key={circuit.id}
            ref={svgRef}
            className="track-telemetry"
            viewBox="0 0 500 500"
            fill="none"
            role="img"
            aria-label={`${circuit.name} circuit telemetry trace`}
          >
            {/* Base track strokes: border, solid line, and animated dash */}

            <path className="track-telemetry__border" d={pathD} strokeLinecap="round" strokeLinejoin="round" />
            <path className="track-telemetry__line" d={pathD} strokeLinecap="round" strokeLinejoin="round" />
            <path className="track-telemetry__dash" d={pathD} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="4 20">
              <animate attributeName="stroke-dashoffset" from="0" to="-96" dur="2.4s" repeatCount="indefinite" />
            </path>

            {/* Highlight the selected sector as a polyline over the path samples */}

            {sectorBand && sectorBand.length > 1 ? (
              <polyline
                className="track-telemetry__sector"
                points={sectorBand.map((point) => `${point.x},${point.y}`).join(" ")}
              />
            ) : null}

            {/* Start / finish tick near path origin */}

            {startFinish && startFinishTick ? (
              <g className="track-start-finish" aria-label="Start finish line">
                <line
                  x1={startFinishTick.x1}
                  y1={startFinishTick.y1}
                  x2={startFinishTick.x2}
                  y2={startFinishTick.y2}
                  className="track-start-finish__line"
                />
                <circle cx={startFinish.x} cy={startFinish.y} r="5" className="track-start-finish__dot" />
                <text
                  x={startFinishTick.labelX}
                  y={startFinishTick.labelY}
                  className="track-start-finish__label"
                  textAnchor="middle"
                  dominantBaseline="middle"
                >
                  S/F
                </text>
              </g>
            ) : null}

            {/* Clip paths so headshot images stay circular inside markers */}

            {markers.length > 0 ? (
              <defs>
                {markers.map((marker) => (
                  <clipPath key={`clip-${marker.id}`} id={`track-headshot-${marker.id}`}>
                    <circle r="11" cx="0" cy="0" />
                  </clipPath>
                ))}
              </defs>
            ) : null}

            {markers.length === 0 ? (
              // Decorative solo dot when nobody is selected yet.

              <>
                <circle className="track-telemetry__dot" r="9">
                  <animateMotion path={pathD} dur="5.5s" repeatCount="indefinite" />
                </circle>
                <circle className="track-telemetry__halo" r="18" fill="none">
                  <animateMotion path={pathD} dur="5.5s" repeatCount="indefinite" />
                  <animate attributeName="r" values="10;24;10" dur="1.2s" repeatCount="indefinite" />
                  <animate attributeName="opacity" values="0.8;0;0.8" dur="1.2s" repeatCount="indefinite" />
                </circle>
              </>
            ) : (
              // One marker group per driver: parked, live (rAF), or SVG animateMotion.

              markers.map((marker) => {
                const live = Boolean(marker.liveMotion);
                const parked = !live && marker.pathT != null ? pointAtProgress(pathPoints, marker.pathT) : null;
                const placeOffset = parkedPlaceOffsets.get(marker.id) ?? {
                  dx: 0,
                  dy: 0,
                  labelY: LABEL_Y_ABOVE,
                };

                // Shared marker body: ring, photo/initials, rim, and place label.

                const body = (
                  <>
                    <circle r="13" className="track-driver-marker__ring" fill={marker.color} />
                    {marker.headshot ? (
                      <image
                        href={marker.headshot}
                        x="-11"
                        y="-11"
                        width="22"
                        height="22"
                        preserveAspectRatio="xMidYMid slice"
                        clipPath={`url(#track-headshot-${marker.id})`}
                        className="track-driver-marker__photo"
                      />
                    ) : (
                      <>
                        <circle r="11" className="track-driver-marker__fallback" fill={marker.color} />
                        <text y="3.5" className="track-driver-marker__initials" textAnchor="middle">
                          {marker.initials}
                        </text>
                      </>
                    )}
                    <circle r="11.5" className="track-driver-marker__rim" />
                    <g
                      data-race-place={live ? marker.id : undefined}
                      transform={live ? undefined : `translate(${placeOffset.dx} ${placeOffset.dy})`}
                    >
                      <text
                        y={live ? LABEL_Y_ABOVE : placeOffset.labelY}
                        className={`track-driver-marker__label${marker.place === 1 ? " is-leader" : ""}`}
                        textAnchor="middle"
                      >
                        P {marker.place} {marker.name}
                      </text>
                    </g>
                  </>
                );

                return (
                  <g
                    key={`${replayKey}-${marker.id}`}
                    className={`track-driver-marker ${parked || live ? "is-parked" : ""}`}
                    style={{ color: marker.color }}
                  >
                    {parked ? (
                      // Fixed position at pathT for end-of-lap / compare views.

                      <g transform={`translate(${parked.x} ${parked.y})`}>{body}</g>
                    ) : live ? (
                      // transform is owned by the rAF loop - do not set it from React.

                      <g data-race-marker={marker.id}>{body}</g>
                    ) : (
                      <g>
                        {/* No rotate=auto - keeps the name upright and readable */}

                        <animateMotion path={pathD} dur={`${marker.lapSeconds}s`} repeatCount="indefinite" />
                        {body}
                      </g>
                    )}
                  </g>
                );
              })
            )}
          </svg>
        ) : (
          // Fallback while the path is loading: show the raw circuit SVG image.

          <img className="track-svg-img" src={circuit.svg} alt={`${circuit.name} circuit map`} />
        )}
      </div>
    </div>
  );
}
