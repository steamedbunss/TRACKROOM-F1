import type { TrackGate } from "../types";
import type { CarState } from "./car";
import { sampleAtPathT, type TrackModelRef } from "../track/progress";

//respawnAtGate resets an existing car just beyond the selected track gate
export function respawnAtGate(
  car: CarState,
  track: TrackModelRef,
  gate: TrackGate,
): { segmentIndex: number; pathT: number } {
  //Look up the exact track position and heading stored by the gate
  const pose = sampleAtPathT(track, gate.t);

  //Nudge slightly forward so the car is not sitting on the gate line
  const nudge = 2.5;
  car.x = pose.x + Math.sin(pose.heading) * nudge;
  car.z = pose.z + Math.cos(pose.heading) * nudge;
  car.heading = pose.heading;
  car.speed = 0;
  return { segmentIndex: pose.segmentIndex, pathT: gate.t };
}
