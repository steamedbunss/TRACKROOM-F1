//FIXED_DT advances the physics simulation at exactly 60 updates per second
export const FIXED_DT = 1 / 60;

//MAX_ACCUM limits how much delayed simulation time can build up after a pause
export const MAX_ACCUM = 0.25;

//clampAccum keeps the pending simulation time inside its safe range
export function clampAccum(accum: number) {
  return Math.min(MAX_ACCUM, Math.max(0, accum));
}
