//BEST_PREFIX separates simulation records from other local-storage values
const BEST_PREFIX = "trackroom.game.best.v1.";

//bestStorageKey creates a unique record key for one circuit
export function bestStorageKey(circuitId: string) {
  return `${BEST_PREFIX}${circuitId}`;
}

//readBestMs loads and validates the saved best lap for a circuit
export function readBestMs(circuitId: string): number | null {
  try {
    const raw = localStorage.getItem(bestStorageKey(circuitId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { timeMs?: number };
    return Number.isFinite(parsed.timeMs) ? (parsed.timeMs as number) : null;
  } catch {
    return null;
  }
}

//writeBestMs saves a new record only when it beats the previous valid time
export function writeBestMs(circuitId: string, timeMs: number): number {
  const prev = readBestMs(circuitId);
  const next = prev == null ? timeMs : Math.min(prev, timeMs);
  try {
    localStorage.setItem(bestStorageKey(circuitId), JSON.stringify({ timeMs: next, at: new Date().toISOString() }));
  } catch {
    // ignore quota / private mode
  }
  return next;
}

//formatLapTime converts seconds into the compact simulation timer format
export function formatLapTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "-";
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  if (m > 0) return `${m}:${s.toFixed(3).padStart(6, "0")}`;
  return s.toFixed(3);
}

//formatGap formats a signed difference between the player and ghost
export function formatGap(seconds: number | null): string {
  if (seconds == null || !Number.isFinite(seconds)) return "-";
  const sign = seconds > 0 ? "+" : "";
  return `${sign}${seconds.toFixed(3)}s`;
}
