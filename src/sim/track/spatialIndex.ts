import type { TrackSegment } from "../types";

//SpatialIndex divides the circuit into cells for faster nearby-segment searches
export type SpatialIndex = {
  cellSize: number;
  minX: number;
  minZ: number;
  cols: number;
  rows: number;
  cells: Map<number, number[]>;
};

//cellKey converts a grid column and row into one array index
function cellKey(col: number, row: number, cols: number) {
  return row * cols + col;
}

//buildSpatialIndex places every track segment into each grid cell it overlaps
export function buildSpatialIndex(segments: TrackSegment[], cellSize: number): SpatialIndex {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  //Find the outside bounds of the entire track
  for (const seg of segments) {
    minX = Math.min(minX, seg.ax, seg.bx);
    maxX = Math.max(maxX, seg.ax, seg.bx);
    minZ = Math.min(minZ, seg.az, seg.bz);
    maxZ = Math.max(maxZ, seg.az, seg.bz);
  }

  if (!Number.isFinite(minX)) {
    return { cellSize, minX: 0, minZ: 0, cols: 1, rows: 1, cells: new Map() };
  }

  const pad = cellSize;
  minX -= pad;
  minZ -= pad;
  maxX += pad;
  maxZ += pad;

  const cols = Math.max(1, Math.ceil((maxX - minX) / cellSize));
  const rows = Math.max(1, Math.ceil((maxZ - minZ) / cellSize));
  const cells = new Map<number, number[]>();

  for (const seg of segments) {
    const c0 = Math.floor((Math.min(seg.ax, seg.bx) - minX) / cellSize);
    const c1 = Math.floor((Math.max(seg.ax, seg.bx) - minX) / cellSize);
    const r0 = Math.floor((Math.min(seg.az, seg.bz) - minZ) / cellSize);
    const r1 = Math.floor((Math.max(seg.az, seg.bz) - minZ) / cellSize);

    for (let r = r0; r <= r1; r += 1) {
      for (let c = c0; c <= c1; c += 1) {
        if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
        const key = cellKey(c, r, cols);
        const list = cells.get(key);
        if (list) list.push(seg.index);
        else cells.set(key, [seg.index]);
      }
    }
  }

  return { cellSize, minX, minZ, cols, rows, cells };
}

//querySegmentCandidates returns nearby segment indexes around a world position
export function querySegmentCandidates(index: SpatialIndex, x: number, z: number, radiusCells = 1): number[] {
  const col = Math.floor((x - index.minX) / index.cellSize);
  const row = Math.floor((z - index.minZ) / index.cellSize);
  const out: number[] = [];
  const seen = new Set<number>();

  for (let r = row - radiusCells; r <= row + radiusCells; r += 1) {
    for (let c = col - radiusCells; c <= col + radiusCells; c += 1) {
      if (c < 0 || r < 0 || c >= index.cols || r >= index.rows) continue;
      const list = index.cells.get(cellKey(c, r, index.cols));
      if (!list) continue;
      for (const idx of list) {
        if (seen.has(idx)) continue;
        seen.add(idx);
        out.push(idx);
      }
    }
  }

  return out;
}
