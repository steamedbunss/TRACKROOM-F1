import type { MinimapSnapshot } from "./types";

//Props describes the simulation data that the minimap needs to draw
type Props = {
  data: MinimapSnapshot;
};

//SIZE is the width and height of the square SVG in pixels
const SIZE = 148;

//PAD keeps the track drawing away from the edges of the SVG
const PAD = 12;

//SimMinimap draws the circuit, player car, direction, and optional ghost car
export function SimMinimap({ data }: Props) {
  //Read the track geometry and car positions from the latest simulation snapshot
  const { path, bounds, player, ghost } = data;

  //Calculate a safe track width and height so division by zero cannot occur
  const w = Math.max(1e-3, bounds.maxX - bounds.minX);
  const h = Math.max(1e-3, bounds.maxZ - bounds.minZ);

  //Use the smaller scale so the entire circuit fits inside the square minimap
  const scale = Math.min((SIZE - PAD * 2) / w, (SIZE - PAD * 2) / h);

  //Convert a point in the Three.js world into a point inside the SVG
  const toXy = (x: number, z: number) => {
    const cx = (bounds.minX + bounds.maxX) * 0.5;
    const cz = (bounds.minZ + bounds.maxZ) * 0.5;
    return {
      x: SIZE / 2 + (x - cx) * scale,
      y: SIZE / 2 + (z - cz) * scale,
    };
  };

  //Build the SVG path string from every sampled point around the circuit
  const d =
    path.length > 1
      ? path
          .map((p, i) => {
            const { x, y } = toXy(p.x, p.z);
            return `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
          })
          .join(" ") + " Z"
      : "";

  //Convert the player and ghost positions into SVG coordinates
  const you = toXy(player.x, player.z);
  const ghostPt = ghost ? toXy(ghost.x, ghost.z) : null;

  //Create a short point in front of the player to show the car's heading
  const tip = toXy(
    player.x + Math.sin(player.heading) * (6 / scale) * 0.35,
    player.z + Math.cos(player.heading) * (6 / scale) * 0.35,
  );

  return (
    //The wrapper gives assistive technology a useful name for the graphic
    <div className="sim-minimap" aria-label="Track map">
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`}>
        {/* Draw the background and circuit before placing the cars on top */}
        <rect x="0" y="0" width={SIZE} height={SIZE} className="sim-minimap__bg" rx="2" />
        {d && <path d={d} className="sim-minimap__track" />}
        {ghostPt && <circle cx={ghostPt.x} cy={ghostPt.y} r="3.5" className="sim-minimap__ghost" />}
        <circle cx={you.x} cy={you.y} r="4.5" className="sim-minimap__you" />
        <line x1={you.x} y1={you.y} x2={tip.x} y2={tip.y} className="sim-minimap__heading" />
      </svg>
    </div>
  );
}
