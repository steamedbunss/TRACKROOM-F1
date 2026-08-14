// Format a lap duration in seconds as m:ss.sss (or "-" when missing).
export function formatLapTime(seconds: number | null) {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return "-";

  const mins = Math.floor(seconds / 60);
  const rest = seconds - mins * 60;

  // padStart keeps the fractional seconds aligned (e.g. 1:05.230).
  return `${mins}:${rest.toFixed(3).padStart(6, "0")}`;
}

// Format an ISO date string as an uppercase en-GB race date with year.
export function formatRaceDateWithYear(isoDate: string) {
  // Noon UTC avoids off-by-one day shifts near time-zone boundaries.
  const parsed = new Date(`${isoDate}T12:00:00Z`);

  if (Number.isNaN(parsed.getTime())) return isoDate;

  return parsed
    .toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
    .toUpperCase();
}

// Format a gap-to-leader in seconds ("LEADER", "+1.234", or "-").
export function formatGap(seconds: number | null | undefined) {
  if (seconds == null || !Number.isFinite(seconds)) return "-";
  if (seconds <= 0) return "LEADER";
  return `+${seconds.toFixed(3)}`;
}

// Format a sector time that is already in seconds-ish numeric form.
export function formatSectorTime(ms: number | null) {
  if (ms == null || !Number.isFinite(ms)) return "-";
  return `${ms.toFixed(3)}s`;
}
