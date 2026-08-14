import type { HudSnapshot } from "../types";

//HudListener describes the callback that receives updated dashboard data
export type HudListener = (snap: HudSnapshot) => void;

//HudBridge limits how often the fast simulation loop updates the React interface
export class HudBridge {
  //listener is null until the interface subscribes to simulation updates
  private listener: HudListener | null = null;

  //lastFlush stores the simulation time of the most recent interface update
  private lastFlush = 0;

  //The dashboard refreshes at 15 frames per second instead of every physics step
  private readonly intervalSec = 1 / 15;

  //setListener adds or removes the current dashboard subscriber
  setListener(listener: HudListener | null) {
    this.listener = listener;
  }

  //maybeFlush sends a snapshot only when enough time has passed or force is true
  maybeFlush(nowSec: number, snap: HudSnapshot, force = false) {
    if (!this.listener) return;
    if (!force && nowSec - this.lastFlush < this.intervalSec) return;
    this.lastFlush = nowSec;
    this.listener(snap);
  }
}
