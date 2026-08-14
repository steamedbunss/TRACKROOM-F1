import type { FastestDriverRow } from "../../lib/openf1/fastest";
import type { PaceGhost } from "../types";
import { validateGhostData } from "./validateGhost";

//createPaceGhost converts a fastest-lap record into a moving simulation ghost
export function createPaceGhost(
  row: FastestDriverRow,
  sectorPathT?: [number, number],
  timeScale = 1,
): PaceGhost | null {
  //Check which timing mode is safe before building the ghost object
  const validation = validateGhostData(row, sectorPathT);
  if (validation.mode === "disabled") return null;

  //Protect the simulation from invalid speed multipliers
  const safeTimeScale = Number.isFinite(timeScale) && timeScale > 0 ? timeScale : 1;

  //Scale the recorded lap time and prepare the label and display color
  const realLapSeconds = row.lapSeconds;
  const lapSeconds = realLapSeconds * safeTimeScale;
  const label = row.acronym;
  const color = row.teamColour?.startsWith("#") ? row.teamColour : `#${row.teamColour || "888888"}`;

  //Lap mode moves the ghost at one even rate around the entire circuit
  if (validation.mode === "lap" || !sectorPathT) {
    return {
      mode: "lap",
      realLapSeconds,
      lapSeconds,
      timeScale: safeTimeScale,
      label,
      color,
      //Convert elapsed race time into a normalized position around the lap
      progressAt(raceElapsed: number) {
        const progress = raceElapsed / lapSeconds;
        return { pathT: Math.min(1, progress), finished: progress >= 1 };
      },
      //Convert a normalized path position back into the expected ghost time
      expectedTimeAt(pathT: number) {
        const t = Math.min(1, Math.max(0, pathT));
        return t * lapSeconds;
      },
    };
  }

  //Read the two sector boundaries and scale each recorded sector duration
  const [p1, p2] = sectorPathT;
  const d1 = (row.sector1 as number) * safeTimeScale;
  const d2 = (row.sector2 as number) * safeTimeScale;
  const d3 = (row.sector3 as number) * safeTimeScale;

  //Sector mode changes the ghost's pace independently inside each sector
  return {
    mode: "sector",
    realLapSeconds,
    lapSeconds,
    timeScale: safeTimeScale,
    label,
    color,
    //Choose the active sector and interpolate the path position inside it
    progressAt(raceElapsed: number) {
      if (raceElapsed <= 0) return { pathT: 0, finished: false };
      if (raceElapsed >= lapSeconds) return { pathT: 1, finished: true };

      if (raceElapsed <= d1) {
        const u = raceElapsed / d1;
        return { pathT: u * p1, finished: false };
      }
      if (raceElapsed <= d1 + d2) {
        const u = (raceElapsed - d1) / d2;
        return { pathT: p1 + u * (p2 - p1), finished: false };
      }
      const u = (raceElapsed - d1 - d2) / d3;
      return { pathT: p2 + u * (1 - p2), finished: false };
    },
    //Choose the active sector and calculate the expected arrival time
    expectedTimeAt(pathT: number) {
      const t = Math.min(1, Math.max(0, pathT));
      if (t <= p1) return (t / p1) * d1;
      if (t <= p2) return d1 + ((t - p1) / (p2 - p1)) * d2;
      return d1 + d2 + ((t - p2) / (1 - p2)) * d3;
    },
  };
}
