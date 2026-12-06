import * as THREE from "three";
import type { Finish, ProfileBar, Series, Vec3 } from "../types";
import { SERIES_SIZE } from "../types";
import { add, axisVec, dist, majorAxis, normalize, orthonormal, scale, sub } from "./math";

const shapeCache = new Map<number, THREE.Shape>();
const geoCache = new Map<string, THREE.ExtrudeGeometry>();

export function seriesSize(series: Series): number {
  return SERIES_SIZE[series];
}

export function finishParams(finish: Finish): {
  color: string;
  metalness: number;
  roughness: number;
} {
  if (finish === "black") {
    return { color: "#3F3F3F", metalness: 0.38, roughness: 0.42 };
  }
  if (finish === "white") {
    return { color: "#F7F7F4", metalness: 0.04, roughness: 0.62 };
  }
  return { color: "#D8D3C6", metalness: 0.22, roughness: 0.4 };
}

export function tSlotShape(size: number): THREE.Shape {
  const cached = shapeCache.get(size);
  if (cached) return cached;

  const h = size / 2;
  const opening = size * 0.22;
  const tInner = size * 0.36;
  const lip = size * 0.07;
  const depth = size * 0.17;

  const pts: [number, number][] = [];
  const edges: { from: [number, number]; to: [number, number]; inward: [number, number] }[] = [
    { from: [-h, -h], to: [h, -h], inward: [0, 1] },
    { from: [h, -h], to: [h, h], inward: [-1, 0] },
    { from: [h, h], to: [-h, h], inward: [0, -1] },
    { from: [-h, h], to: [-h, -h], inward: [1, 0] },
  ];

  for (const edge of edges) {
    const dx = edge.to[0] - edge.from[0];
    const dy = edge.to[1] - edge.from[1];
    const elen = Math.hypot(dx, dy);
    const dir: [number, number] = [dx / elen, dy / elen];
    const mid: [number, number] = [(edge.from[0] + edge.to[0]) / 2, (edge.from[1] + edge.to[1]) / 2];
    const oh = opening / 2;
    const th = tInner / 2;
    const inw = edge.inward;

    pts.push(edge.from);
    pts.push([mid[0] - dir[0] * oh, mid[1] - dir[1] * oh]);
    pts.push([mid[0] - dir[0] * oh + inw[0] * lip, mid[1] - dir[1] * oh + inw[1] * lip]);
    pts.push([mid[0] - dir[0] * th + inw[0] * lip, mid[1] - dir[1] * th + inw[1] * lip]);
    pts.push([mid[0] - dir[0] * th + inw[0] * depth, mid[1] - dir[1] * th + inw[1] * depth]);
    pts.push([mid[0] + dir[0] * th + inw[0] * depth, mid[1] + dir[1] * th + inw[1] * depth]);
    pts.push([mid[0] + dir[0] * th + inw[0] * lip, mid[1] + dir[1] * th + inw[1] * lip]);
    pts.push([mid[0] + dir[0] * oh + inw[0] * lip, mid[1] + dir[1] * oh + inw[1] * lip]);
    pts.push([mid[0] + dir[0] * oh, mid[1] + dir[1] * oh]);
  }

  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();

  const hole = new THREE.Path();
  const bore = Math.max(2.4, size * 0.11);
  hole.absarc(0, 0, bore, 0, Math.PI * 2, true);
  shape.holes.push(hole);

  shapeCache.set(size, shape);
  return shape;
}

export function profileGeometry(series: Series, length: number): THREE.ExtrudeGeometry {
  const L = Math.max(1, Math.round(length * 10) / 10);
  const key = `${series}:${L}`;
  const hit = geoCache.get(key);
  if (hit) return hit;

  const shape = tSlotShape(seriesSize(series));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: L,
    bevelEnabled: false,
    steps: 1,
    curveSegments: 10,
  });
  geo.translate(0, 0, -L / 2);
  geo.computeVertexNormals();
  geoCache.set(key, geo);
  return geo.clone();
}

export function barLength(bar: Pick<ProfileBar, "start" | "end">): number {
  return dist(bar.start, bar.end);
}

export function barDir(bar: Pick<ProfileBar, "start" | "end">): Vec3 {
  return normalize(sub(bar.end, bar.start));
}

export function barQuaternion(bar: Pick<ProfileBar, "start" | "end">): THREE.Quaternion {
  const dir = new THREE.Vector3(...barDir(bar));
  if (dir.lengthSq() < 1e-10) return new THREE.Quaternion();
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
  return quat;
}

export function barMid(bar: Pick<ProfileBar, "start" | "end">): Vec3 {
  return [
    (bar.start[0] + bar.end[0]) / 2,
    (bar.start[1] + bar.end[1]) / 2,
    (bar.start[2] + bar.end[2]) / 2,
  ];
}

export function barAABB(bar: ProfileBar): { min: Vec3; max: Vec3 } {
  const s = seriesSize(bar.series) / 2;
  const d = barDir(bar);
  const [a, b] = orthonormal(d);
  const corners: Vec3[] = [];
  for (const p of [bar.start, bar.end]) {
    for (const sa of [-s, s]) {
      for (const sb of [-s, s]) {
        corners.push(add(add(p, scale(a, sa)), scale(b, sb)));
      }
    }
  }
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const c of corners) {
    min[0] = Math.min(min[0], c[0]);
    min[1] = Math.min(min[1], c[1]);
    min[2] = Math.min(min[2], c[2]);
    max[0] = Math.max(max[0], c[0]);
    max[1] = Math.max(max[1], c[1]);
    max[2] = Math.max(max[2], c[2]);
  }
  return { min, max };
}

/** Offset from an outer-min click so the bar's AABB min sits on that click. */
export function outerOffset(series: Series, axis: Vec3): Vec3 {
  const s = seriesSize(series) / 2;
  const i = majorAxis(normalize(axis));
  const off: Vec3 = [s, s, s];
  off[i] = 0;
  return off;
}

export function alignedAxis(name: "x" | "y" | "z"): Vec3 {
  if (name === "x") return [1, 0, 0];
  if (name === "y") return [0, 1, 0];
  return [0, 0, 1];
}

export function snapAngle(from: Vec3, to: Vec3, stepDeg: number): Vec3 {
  const delta = sub(to, from);
  const L = dist(from, to);
  if (L < 1e-6) return to;
  const axis = majorAxis(delta);
  const rest = [0, 1, 2].filter((i) => i !== axis) as (0 | 1 | 2)[];
  const primary = axisVec(axis, delta[axis] >= 0 ? 1 : -1);
  if (stepDeg <= 0) return to;

  const horiz = [0, 0, 0] as Vec3;
  horiz[rest[0]] = delta[rest[0]];
  horiz[rest[1]] = delta[rest[1]];
  const hlen = Math.hypot(horiz[rest[0]], horiz[rest[1]]);
  const pitch = Math.atan2(delta[axis], hlen || 0);
  const yaw = Math.atan2(delta[rest[1]], delta[rest[0]] || 0);

  const step = (stepDeg * Math.PI) / 180;
  const yawS = Math.round(yaw / step) * step;
  const pitchS = Math.round(pitch / step) * step;

  const dir: Vec3 = [0, 0, 0];
  dir[axis] = Math.sin(pitchS);
  const ch = Math.cos(pitchS);
  dir[rest[0]] = Math.cos(yawS) * ch;
  dir[rest[1]] = Math.sin(yawS) * ch;
  const n = normalize(dir);
  if (lenSafe(n) < 0.2) return add(from, scale(primary, L));
  return add(from, scale(n, L));
}

function lenSafe(a: Vec3): number {
  return Math.hypot(a[0], a[1], a[2]);
}
