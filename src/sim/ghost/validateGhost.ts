import type { FastestDriverRow } from "../../lib/openf1/fastest";

//GhostValidation reports which timing strategy can safely be used
export type GhostValidation = {
  validLap: boolean;
  validSectors: boolean;
  mode: "lap" | "sector" | "disabled";
};

const SECTOR_SUM_TOLERANCE = 0.35; // seconds

//validateGhostData checks whether lap and sector timing values are usable
export function validateGhostData(
  row: Pick<FastestDriverRow, "lapSeconds" | "sector1" | "sector2" | "sector3">,
  sectorPathT?: [number, number],
): GhostValidation {
  //A valid lap time must be a positive, finite number
  const lapSeconds = row.lapSeconds;
  const validLap = Number.isFinite(lapSeconds) && lapSeconds > 0;

  //Store the three sector times locally so the checks below are easier to read
  const s1 = row.sector1;
  const s2 = row.sector2;
  const s3 = row.sector3;

  //All three sectors must exist and contain positive, finite values
  const validSectors =
    s1 != null &&
    s2 != null &&
    s3 != null &&
    [s1, s2, s3].every((value) => Number.isFinite(value) && (value as number) > 0);

  //The two sector markers must appear in order and stay inside the full lap path
  const pathOk =
    !!sectorPathT &&
    sectorPathT.length === 2 &&
    sectorPathT[0] > 0 &&
    sectorPathT[1] < 1 &&
    sectorPathT[0] < sectorPathT[1];

  //Disable the ghost completely when there is no trustworthy lap time
  if (!validLap) return { validLap: false, validSectors: false, mode: "disabled" };

  //Use sector pacing only when the sector sum closely matches the recorded lap
  if (validSectors && pathOk) {
    const sum = (s1 as number) + (s2 as number) + (s3 as number);
    if (Math.abs(sum - lapSeconds) <= SECTOR_SUM_TOLERANCE) {
      return { validLap: true, validSectors: true, mode: "sector" };
    }
  }

  //Fall back to even lap pacing when detailed sector pacing is unavailable
  return { validLap: true, validSectors: validSectors && pathOk, mode: "lap" };
}
