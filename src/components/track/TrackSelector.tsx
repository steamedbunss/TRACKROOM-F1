import { f1Data } from "../../lib/api/f1Data";
import type { Circuit } from "../../types/f1";
import { formatRaceDateWithYear } from "../../utils/format";

// TrackSelector is the season calendar rail.
// Clicking a node selects that round for the track map / telemetry view.

export function TrackSelector({
  circuits,
  selectedIndex,
  onSelect,
  variant = "horizontal",
}: {
  circuits: readonly Circuit[];
  selectedIndex: number;
  onSelect: (index: number) => void;
  variant?: "horizontal" | "vertical";
}) {
  return (
    <div className={`track-selector track-selector--${variant}`}>
      {/* Tablist of circuit nodes - one button per round */}

      <div className="selector-rail" role="tablist" aria-label={`${f1Data.season} circuits`}>
        {circuits.map((circuit, index) => {
          const isNext = circuit.status === "next";

          return (
            <button
              type="button"
              role="tab"
              aria-selected={index === selectedIndex}
              className={[
                "circuit-node",
                index === selectedIndex ? "is-active" : "",
                circuit.status === "complete" ? "is-complete" : "",
                isNext ? "is-next" : "",
              ].filter(Boolean).join(" ")}
              key={circuit.id}
              onClick={() => onSelect(index)}
            >
              {variant === "vertical" ? (
                // Compact inline layout for the vertical rail variant.

                <span className="node-copy node-copy--inline">
                  <span className="node-round">{circuit.round}</span>
                  <span className="node-sep" aria-hidden="true">|</span>
                  <span className="node-label">
                    {circuit.shortName}
                    {isNext ? <em className="node-next-badge">NEXT</em> : null}
                  </span>
                  <span className="node-sep" aria-hidden="true">|</span>
                  <span className="node-date">{formatRaceDateWithYear(circuit.date)}</span>
                </span>
              ) : (
                // Default horizontal layout: round dot + name / date stack.

                <>
                  <span className="node-dot">{circuit.round}</span>
                  <span className="node-copy">
                    <span className="node-label">
                      {circuit.shortName}
                      {isNext ? <em className="node-next-badge">NEXT</em> : null}
                    </span>
                    <span className="node-date">{formatRaceDateWithYear(circuit.date)}</span>
                  </span>
                </>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
