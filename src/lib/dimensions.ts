import type { ProfileBar, Vec3 } from "../types";
import { barAABB, barDir, barMid, seriesSize } from "./geometry";
import { cross, dist, len, mid, normalize, roundMm, scale, sub } from "./math";

export interface DimSpec {
  id: string;
  a: Vec3;
  b: Vec3;
  offset: Vec3;
  label: string;
}

function perpOnGround(dir: Vec3): Vec3 {
  const n = normalize(dir);
  if (Math.abs(n[1]) > 0.85) return [1, 0, 0];
  const p = normalize(cross(n, [0, 1, 0]));
  return len(p) < 0.2 ? [1, 0, 0] : p;
}

export function lengthDim(id: string, a: Vec3, b: Vec3, standoff = 42): DimSpec | null {
  if (dist(a, b) < 1) return null;
  return {
    id,
    a,
    b,
    offset: scale(perpOnGround(sub(b, a)), standoff),
    label: `${roundMm(dist(a, b))} mm`,
  };
}

export function heightDim(id: string, x: number, z: number, y: number, standoff = 42): DimSpec | null {
  const h = roundMm(y);
  if (h < 1) return null;
  return {
    id,
    a: [x, 0, z],
    b: [x, y, z],
    offset: [standoff, 0, 0],
    label: `${h} mm`,
  };
}

export function segmentDims(id: string, a: Vec3, b: Vec3): DimSpec[] {
  const out: DimSpec[] = [];
  const length = lengthDim(`${id}-L`, a, b);
  if (length) out.push(length);
  const y = Math.min(a[1], b[1]);
  const foot = y < Math.max(a[1], b[1]) - 2 ? (a[1] <= b[1] ? a : b) : mid(a, b);
  const height = heightDim(`${id}-H`, foot[0], foot[2], y);
  if (height) out.push(height);
  return out;
}

function sharesEnd(a: ProfileBar, b: ProfileBar): boolean {
  const pts = [a.start, a.end];
  return pts.some((p) => dist(p, b.start) < 8 || dist(p, b.end) < 8);
}

/** Length of the bar, height above Y=0, and a connected upright/rail if one meets it. */
export function profileReferenceDims(bar: ProfileBar, others: ProfileBar[]): DimSpec[] {
  const dims: DimSpec[] = [];
  const length = lengthDim(`${bar.id}-L`, bar.start, bar.end, seriesSize(bar.series) + 28);
  if (length) dims.push(length);

  const aabb = barAABB(bar);
  const d = barDir(bar);
  const vertical = Math.abs(d[1]) > 0.85;
  const yRef = vertical ? aabb.min[1] : (aabb.min[1] + aabb.max[1]) / 2;
  const anchor = vertical
    ? (bar.start[1] <= bar.end[1] ? bar.start : bar.end)
    : barMid(bar);
  const height = heightDim(`${bar.id}-H`, anchor[0], anchor[2], yRef, seriesSize(bar.series) + 28);
  if (height) dims.push(height);

  const neighbor = others.find((o) => o.id !== bar.id && sharesEnd(bar, o));
  if (neighbor) {
    const nLen = lengthDim(`${bar.id}-N`, neighbor.start, neighbor.end, seriesSize(neighbor.series) + 52);
    if (nLen) dims.push(nLen);
  }
  return dims;
}
