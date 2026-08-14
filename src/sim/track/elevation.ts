import type { TrackElevationZone } from "../types";

//smoothstep creates a gentle transition between zero and one
function smoothstep(value: number) {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
}

//elevationAtPathT calculates visual road height while physics remains on XZ
export function elevationAtPathT(pathT: number, zones?: TrackElevationZone[]) {
  if (!zones?.length) return 0;

  const t = Math.min(1, Math.max(0, pathT));
  let elevation = 0;

  //Add the contribution from every elevation zone that contains this point
  for (const zone of zones) {
    const { startT, peakT, endT, height } = zone;
    if (!(startT < peakT && peakT < endT) || height <= 0 || t < startT || t > endT) {
      continue;
    }

    const value =
      t <= peakT
        ? smoothstep((t - startT) / (peakT - startT)) * height
        : smoothstep((endT - t) / (endT - peakT)) * height;

    elevation = Math.max(elevation, value);
  }

  return elevation;
}
