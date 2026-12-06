import * as THREE from "three";
import type { Finish, ProfileBar, Series, Vec3 } from "../types";
import { SERIES_SIZE } from "../types";
import { add, axisVec, clamp, dist, dot, majorAxis, normalize, orthonormal, scale, sub } from "./math";

const shapeCache = new Map<number, THREE.Shape>();
const geoCache = new Map<string, THREE.ExtrudeGeometry>();

export function seriesSize(series: Series): number {
  return SERIES_SIZE[series];
}

/** T-slot cavity used by 內置角槽 (shape reference only). */
export function slotMetrics(series: Series): {
  size: number;
  opening: number;
  depth: number;
  thickness: number;
  width: number;
  leg: number;
  holeR: number;
  floorFromCenter: number;
} {
  const size = seriesSize(series);
  const k = size / 40;
  const opening = 8.2 * k;
  const tInner = 12.2 * k;
  const lip = 2.2 * k;
  const depth = 10.6 * k;
  // Insert from the profile end into the T-cavity (wider than the mouth).
  const thickness = Math.max(4.2, depth - lip - 0.8 * k);
  return {
    size,
    opening,
    depth,
    thickness,
    width: tInner * 0.92,
    leg: 32 * k,
    holeR: Math.max(1.8, 2.4 * k),
    floorFromCenter: size / 2 - depth,
  };
}

export function closestPointOnBar(bar: ProfileBar, p: Vec3): Vec3 {
  const d = barDir(bar);
  const L = dist(bar.start, bar.end);
  const t = clamp(dot(sub(p, bar.start), d), 0, L);
  return add(bar.start, scale(d, t));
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
  // Euro T-slot proportions (shape reference only; not a vendor section).
  const k = size / 40;
  const opening = 8.2 * k;
  const tInner = 12.2 * k;
  const lip = 2.2 * k;
  const depth = 10.6 * k;
  const corner = 1.1 * k;

  const pts: [number, number][] = [];
  const edges: { from: [number, number]; to: [number, number]; inward: [number, number] }[] = [
    { from: [-h + corner, -h], to: [h - corner, -h], inward: [0, 1] },
    { from: [h, -h + corner], to: [h, h - corner], inward: [-1, 0] },
    { from: [h - corner, h], to: [-h + corner, h], inward: [0, -1] },
    { from: [-h, h - corner], to: [-h, -h + corner], inward: [1, 0] },
  ];

  for (let i = 0; i < edges.length; i++) {
    const edge = edges[i];
    const dx = edge.to[0] - edge.from[0];
    const dy = edge.to[1] - edge.from[1];
    const elen = Math.hypot(dx, dy);
    const dir: [number, number] = [dx / elen, dy / elen];
    const midPt: [number, number] = [(edge.from[0] + edge.to[0]) / 2, (edge.from[1] + edge.to[1]) / 2];
    const oh = opening / 2;
    const th = tInner / 2;
    const inw = edge.inward;

    pts.push(edge.from);
    pts.push([midPt[0] - dir[0] * oh, midPt[1] - dir[1] * oh]);
    pts.push([midPt[0] - dir[0] * oh + inw[0] * lip, midPt[1] - dir[1] * oh + inw[1] * lip]);
    pts.push([midPt[0] - dir[0] * th + inw[0] * lip, midPt[1] - dir[1] * th + inw[1] * lip]);
    pts.push([midPt[0] - dir[0] * th + inw[0] * depth, midPt[1] - dir[1] * th + inw[1] * depth]);
    pts.push([midPt[0] + dir[0] * th + inw[0] * depth, midPt[1] + dir[1] * th + inw[1] * depth]);
    pts.push([midPt[0] + dir[0] * th + inw[0] * lip, midPt[1] + dir[1] * th + inw[1] * lip]);
    pts.push([midPt[0] + dir[0] * oh + inw[0] * lip, midPt[1] + dir[1] * oh + inw[1] * lip]);
    pts.push([midPt[0] + dir[0] * oh, midPt[1] + dir[1] * oh]);
    pts.push(edge.to);
  }

  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();

  const hole = new THREE.Path();
  const bore = Math.max(2.6, 5.5 * k);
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

const bracketCache = new Map<string, THREE.BufferGeometry>();

function plateWithHoles(w: number, h: number, t: number, holes: { x: number; y: number; r: number }[]): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const r = Math.min(3.2, w * 0.12);
  shape.moveTo(r, 0);
  shape.lineTo(w - r, 0);
  shape.quadraticCurveTo(w, 0, w, r);
  shape.lineTo(w, h - r);
  shape.quadraticCurveTo(w, h, w - r, h);
  shape.lineTo(r, h);
  shape.quadraticCurveTo(0, h, 0, h - r);
  shape.lineTo(0, r);
  shape.quadraticCurveTo(0, 0, r, 0);
  for (const hole of holes) {
    const p = new THREE.Path();
    p.absarc(hole.x, hole.y, hole.r, 0, Math.PI * 2, true);
    shape.holes.push(p);
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false, steps: 1, curveSegments: 10 });
  geo.computeVertexNormals();
  return geo;
}

/**
 * In-slot L plate (內置角槽): narrow enough to sit in both T-slots,
 * centred on the slot, original procedural mesh only.
 */
export function innerSlotGeometry(series: Series): THREE.BufferGeometry {
  const key = `slot3:${series}`;
  const hit = bracketCache.get(key);
  if (hit) return hit.clone();

  const m = slotMetrics(series);
  const { width, thickness: t, leg, holeR } = m;
  const holes = [
    { x: leg * 0.34, y: width / 2, r: holeR },
    { x: leg * 0.72, y: width / 2, r: holeR },
  ];

  // Narrow in-slot L: thickness sits on each slot floor, width centred on the
  // T-cavity so both legs lock 固定在中間 of the two inner slots.
  const g1 = plateWithHoles(leg, width, t, holes);
  g1.rotateX(-Math.PI / 2);
  g1.translate(0, 0, width / 2);

  const g2 = plateWithHoles(leg, width, t, holes);
  g2.rotateX(-Math.PI / 2);
  g2.translate(0, 0, width / 2);
  g2.rotateZ(Math.PI / 2);
  g2.translate(t, 0, 0);

  const merged = mergeGeometries([g1, g2]);
  merged.computeVertexNormals();
  bracketCache.set(key, merged);
  return merged.clone();
}

/** Face-mounted outer L-plate (外角碼). */
export function lBracketGeometry(series: Series): THREE.BufferGeometry {
  const key = `lb:${series}`;
  const hit = bracketCache.get(key);
  if (hit) return hit.clone();

  const S = seriesSize(series);
  const k = S / 40;
  const leg = 34.5 * k;
  const width = 20 * k;
  const t = Math.max(2.6, 3.2 * k);
  const holeR = Math.max(2.4, 4.2 * k);
  const holes = [
    { x: 11 * k, y: width / 2, r: holeR },
    { x: 24 * k, y: width / 2, r: holeR },
  ];

  const g1 = plateWithHoles(leg, width, t, holes);
  g1.rotateX(-Math.PI / 2);
  const g2 = plateWithHoles(leg, width, t, holes);
  g2.rotateX(-Math.PI / 2);
  g2.rotateZ(Math.PI / 2);

  const merged = mergeGeometries([g1, g2]);
  merged.computeVertexNormals();
  bracketCache.set(key, merged);
  return merged.clone();
}

export function endCubeGeometry(series: Series, ways: 2 | 3): THREE.BufferGeometry {
  const key = `end:${series}:${ways}`;
  const hit = bracketCache.get(key);
  if (hit) return hit.clone();

  const S = seriesSize(series);
  const body = new THREE.BoxGeometry(S, S, S);
  const merged = mergeGeometries([body]);
  merged.computeVertexNormals();
  bracketCache.set(key, merged);
  return merged.clone();
}

function mergeGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  const positions: number[] = [];
  const normals: number[] = [];
  for (const g of geos) {
    const p = g.getAttribute("position");
    const n = g.getAttribute("normal");
    const idx = g.index;
    const push = (i: number) => {
      positions.push(p.getX(i), p.getY(i), p.getZ(i));
      if (n) normals.push(n.getX(i), n.getY(i), n.getZ(i));
    };
    if (idx) {
      for (let i = 0; i < idx.count; i++) push(idx.getX(i));
    } else {
      for (let i = 0; i < p.count; i++) push(i);
    }
    g.dispose();
  }
  out.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  if (normals.length) out.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  return out;
}
