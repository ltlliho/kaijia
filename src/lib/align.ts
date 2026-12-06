import type { ProfileBar, Series, Vec3 } from "../types";
import { barAABB, barDir, barLength, barMid, seriesSize } from "./geometry";
import { add, dot, majorAxis, orthonormal, scale, sub } from "./math";

export interface ProfileFace {
  barId: string;
  series: Series;
  origin: Vec3;
  normal: Vec3;
  u: Vec3;
  v: Vec3;
  halfU: number;
  halfV: number;
}

export interface FaceSnap {
  start: Vec3;
  face: ProfileFace;
  nearby: ProfileFace[];
}

const FACE_COLORS = [
  "#C45C5C",
  "#3F6F5B",
  "#4A6FA5",
  "#C47A3A",
  "#7A5EA8",
  "#2A8F8A",
];

export function faceColor(face: ProfileFace, index: number): string {
  const axis = majorAxis(face.normal);
  return FACE_COLORS[(axis * 2 + (face.normal[axis] >= 0 ? 0 : 1) + index) % FACE_COLORS.length];
}

export function collectFaces(bars: ProfileBar[]): ProfileFace[] {
  const faces: ProfileFace[] = [];
  for (const bar of bars) {
    const dir = barDir(bar);
    const [a, b] = orthonormal(dir);
    const s = seriesSize(bar.series);
    const h = s / 2;
    const L = barLength(bar);
    if (L < 1) continue;
    const midPt = barMid(bar);
    const sides: { normal: Vec3; along: Vec3 }[] = [
      { normal: a, along: b },
      { normal: scale(a, -1), along: b },
      { normal: b, along: a },
      { normal: scale(b, -1), along: a },
    ];
    for (const side of sides) {
      faces.push({
        barId: bar.id,
        series: bar.series,
        origin: add(midPt, scale(side.normal, h)),
        normal: side.normal,
        u: dir,
        v: side.along,
        halfU: L / 2,
        halfV: h,
      });
    }
  }
  return faces;
}

function onFace(face: ProfileFace, point: Vec3, marginU: number, marginV: number): boolean {
  const d = sub(point, face.origin);
  return Math.abs(dot(d, face.u)) <= face.halfU + marginU && Math.abs(dot(d, face.v)) <= face.halfV + marginV;
}

export function facesNear(faces: ProfileFace[], point: Vec3, maxDist: number): ProfileFace[] {
  const out: ProfileFace[] = [];
  for (const face of faces) {
    const planeDist = Math.abs(dot(sub(point, face.origin), face.normal));
    if (planeDist > maxDist) continue;
    const onPlane = add(point, scale(face.normal, -dot(sub(point, face.origin), face.normal)));
    if (!onFace(face, onPlane, 48, seriesSize(face.series))) continue;
    out.push(face);
  }
  out.sort((a, b) => {
    const da = Math.abs(dot(sub(point, a.origin), a.normal));
    const db = Math.abs(dot(sub(point, b.origin), b.normal));
    return da - db;
  });
  return out;
}

function alignStartOnFace(
  point: Vec3,
  dir: Vec3,
  series: Series,
  face: ProfileFace,
  host: ProfileBar,
  outer: boolean,
): Vec3 {
  const start: Vec3 = [point[0], point[1], point[2]];
  const placeAxis = majorAxis(dir);
  const hostAxis = majorAxis(barDir(host));
  const aabb = barAABB(host);
  const sNew = seriesSize(series);

  start[placeAxis] = face.origin[placeAxis];

  for (const i of [0, 1, 2] as const) {
    if (i === placeAxis) continue;
    if (i === hostAxis) {
      const lo = aabb.min[i] + sNew / 2;
      const hi = aabb.max[i] - sNew / 2;
      start[i] = Math.min(hi, Math.max(lo, point[i]));
      continue;
    }
    if (outer) {
      const toMin = Math.abs(point[i] - aabb.min[i]);
      const toMax = Math.abs(point[i] - aabb.max[i]);
      start[i] = toMin <= toMax ? aabb.min[i] + sNew / 2 : aabb.max[i] - sNew / 2;
    } else {
      start[i] = (aabb.min[i] + aabb.max[i]) / 2;
    }
  }
  return start;
}

export function snapToMatingFace(
  point: Vec3,
  dir: Vec3,
  series: Series,
  bars: ProfileBar[],
  outer: boolean,
  maxDist = 56,
): FaceSnap | null {
  if (bars.length === 0) return null;
  const faces = collectFaces(bars);
  const nearby = facesNear(faces, point, Math.max(maxDist, 80));
  const dirN = dir;
  let best: ProfileFace | null = null;
  let bestD = maxDist;

  for (const face of faces) {
    if (Math.abs(dot(face.normal, dirN)) < 0.85) continue;
    const planeDist = Math.abs(dot(sub(point, face.origin), face.normal));
    if (planeDist > bestD) continue;
    const onPlane = add(point, scale(face.normal, -dot(sub(point, face.origin), face.normal)));
    if (!onFace(face, onPlane, 56, seriesSize(face.series) + 8)) continue;
    bestD = planeDist;
    best = face;
  }

  if (!best) return null;
  const host = bars.find((b) => b.id === best.barId);
  if (!host) return null;
  return {
    start: alignStartOnFace(point, dirN, series, best, host, outer),
    face: best,
    nearby: nearby.length ? nearby : [best],
  };
}

export function snapPointToNearestFace(
  point: Vec3,
  series: Series,
  bars: ProfileBar[],
  outer: boolean,
  maxDist = 48,
): FaceSnap | null {
  if (bars.length === 0) return null;
  const faces = collectFaces(bars);
  const nearby = facesNear(faces, point, Math.max(maxDist, 80));
  if (nearby.length === 0) return null;
  const face = nearby[0];
  const host = bars.find((b) => b.id === face.barId);
  if (!host) return null;
  const dir = face.normal;
  return {
    start: alignStartOnFace(point, dir, series, face, host, outer),
    face,
    nearby,
  };
}

export function snapEndToFace(
  start: Vec3,
  end: Vec3,
  series: Series,
  bars: ProfileBar[],
  outer: boolean,
  ignoreBarId?: string,
): FaceSnap | null {
  const dir = sub(end, start);
  const L = Math.hypot(dir[0], dir[1], dir[2]);
  if (L < 2) return snapPointToNearestFace(end, series, bars, outer);
  const n: Vec3 = [dir[0] / L, dir[1] / L, dir[2] / L];
  const others = ignoreBarId ? bars.filter((b) => b.id !== ignoreBarId) : bars;
  const hit = snapToMatingFace(end, n, series, others, outer, 64);
  if (!hit) return null;
  const axis = majorAxis(n);
  const snapped: Vec3 = [start[0], start[1], start[2]];
  snapped[axis] = hit.start[axis];
  const along = snapped[axis] - start[axis];
  if (Math.abs(along) < 2) return null;
  return { start: snapped, face: hit.face, nearby: hit.nearby };
}

export function facePreviewSize(face: ProfileFace): { w: number; h: number } {
  return { w: Math.max(24, face.halfU * 2), h: Math.max(seriesSize(face.series), face.halfV * 2) };
}

export function translateEntityDelta<T extends { kind: string }>(
  entity: T,
  delta: Vec3,
): T {
  const addP = (p: Vec3): Vec3 => [p[0] + delta[0], p[1] + delta[1], p[2] + delta[2]];
  const e = entity as T & {
    start?: Vec3;
    end?: Vec3;
    position?: Vec3;
    min?: Vec3;
    max?: Vec3;
  };
  if (e.kind === "profile" || e.kind === "measure") {
    return { ...e, start: addP(e.start!), end: addP(e.end!) };
  }
  if (e.kind === "panel") {
    return { ...e, min: addP(e.min!), max: addP(e.max!) };
  }
  if (e.kind === "connector" || e.kind === "foot") {
    return { ...e, position: addP(e.position!) };
  }
  return entity;
}

export function snapMoveDelta(
  delta: Vec3,
  axis: 0 | 1 | 2,
  step: number,
  moving: ProfileBar[],
  others: ProfileBar[],
): Vec3 {
  const out: Vec3 = [0, 0, 0];
  out[axis] = step > 0 ? Math.round(delta[axis] / step) * step : delta[axis];

  if (moving.length === 0 || others.length === 0) return out;

  let best = out[axis];
  let bestErr = 12;
  for (const bar of moving) {
    const aabb = barAABB(bar);
    const faces = collectFaces(others);
    for (const face of faces) {
      if (majorAxis(face.normal) !== axis) continue;
      const movingFace = delta[axis] >= 0 ? aabb.max[axis] : aabb.min[axis];
      const need = face.origin[axis] - movingFace;
      const err = Math.abs(need - out[axis]);
      if (err < bestErr) {
        bestErr = err;
        best = need;
      }
    }
  }
  out[axis] = best;
  return out;
}

export function centroidOf(points: Vec3[]): Vec3 {
  if (points.length === 0) return [0, 0, 0];
  const s: Vec3 = [0, 0, 0];
  for (const p of points) {
    s[0] += p[0];
    s[1] += p[1];
    s[2] += p[2];
  }
  const n = points.length;
  return [s[0] / n, s[1] / n, s[2] / n];
}

export function entityAnchor(entity: {
  kind: string;
  start?: Vec3;
  end?: Vec3;
  position?: Vec3;
  min?: Vec3;
  max?: Vec3;
}): Vec3 {
  if (entity.kind === "profile" || entity.kind === "measure") {
    return [
      ((entity.start?.[0] ?? 0) + (entity.end?.[0] ?? 0)) / 2,
      ((entity.start?.[1] ?? 0) + (entity.end?.[1] ?? 0)) / 2,
      ((entity.start?.[2] ?? 0) + (entity.end?.[2] ?? 0)) / 2,
    ];
  }
  if (entity.kind === "panel" && entity.min && entity.max) {
    return [(entity.min[0] + entity.max[0]) / 2, entity.min[1], (entity.min[2] + entity.max[2]) / 2];
  }
  return entity.position ?? [0, 0, 0];
}

