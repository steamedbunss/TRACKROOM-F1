// OpenF1 free tier: 3 req/s, 30 req/min - stay under both.
const MAX_PER_SEC = 3;

// Leave a little headroom under the official 30/min cap.
const MAX_PER_MIN = 28;

// Cap concurrent in-flight fetches so we do not pile up parallel work.
const MAX_IN_FLIGHT = 3;

// One queued job: the work function plus its Promise settle callbacks.
type QueueItem = {
  run: () => Promise<unknown>;
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
};

// FIFO of waiting requests.
const queue: QueueItem[] = [];

// Timestamps of recent starts, used to enforce per-second / per-minute limits.
const recent: number[] = [];

// How many requests are currently running.
let inFlight = 0;

// Pending setTimeout that will call pump() again after a delay.
let timer: ReturnType<typeof setTimeout> | null = null;

// Drop timestamps older than one minute from the recent list.
function prune(now: number) {
  while (recent.length && now - recent[0] >= 60_000) recent.shift();
}

// How many milliseconds we must wait before starting another request (0 = go now).
function nextDelay(now: number) {
  prune(now);

  // Hit the per-minute ceiling - wait until the oldest stamp ages out.
  if (recent.length >= MAX_PER_MIN) {
    return Math.max(0, 60_000 - (now - recent[0]) + 25);
  }

  // Hit the per-second ceiling - wait until the oldest stamp in the last second ages out.
  const stamped = recent.filter((t) => now - t < 1000);

  if (stamped.length >= MAX_PER_SEC) {
    return Math.max(0, 1000 - (now - stamped[0]) + 25);
  }

  return 0;
}

// Drain the queue as fast as the rate limits and in-flight cap allow.
function pump() {
  // Cancel any previously scheduled wake-up; we will re-arm if needed.
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }

  while (queue.length && inFlight < MAX_IN_FLIGHT) {
    const now = Date.now();
    const delay = nextDelay(now);

    // Need to wait - schedule another pump and stop for now.
    if (delay > 0) {
      timer = setTimeout(pump, delay);
      return;
    }

    const item = queue.shift();
    if (!item) return;

    // Record the start time and bump the in-flight counter.
    recent.push(Date.now());
    inFlight += 1;

    // Run the job, settle the caller's Promise, then pump again when done.
    item
      .run()
      .then(item.resolve, item.reject)
      .finally(() => {
        inFlight -= 1;
        pump();
      });
  }
}

/**
 * Serialize/throttle OpenF1 HTTP calls so we never exceed free-tier limits.
 */
export function enqueueOpenF1<T>(run: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    // Wrap the typed callbacks so they fit the untyped queue item shape.
    queue.push({
      run: run as () => Promise<unknown>,
      resolve: resolve as (value: unknown) => void,
      reject,
    });

    // Try to start work immediately (or after the next allowed delay).
    pump();
  });
}
