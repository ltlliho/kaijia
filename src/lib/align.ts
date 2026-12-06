import type { Axis, Connector, Entity, ProfileBar, ProfileFace, Series, Vec3 } from "../types";
import { alignedAxis, barAABB, barDir, barLength, barMid, closestPointOnBar, seriesSize } from "./geometry";
import { add, dist, dot, majorAxis, orthonormal, scale, sub } from "./math";

export type { ProfileFace };

export interface FaceHit {
  point: Vec3;
  face: ProfileFace;
  t: number;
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
    faces.push({
      barId: bar.id,
      series: bar.series,
      origin: bar.start,
      normal: scale(dir, -1),
      u: a,
      v: b,
      halfU: h,
      halfV: h,
    });
    faces.push({
      barId: bar.id,
      series: bar.series,
      origin: bar.end,
      normal: dir,
      u: a,
      v: b,
      halfU: h,
      halfV: h,
    });
  }
  return faces;
}

/** Ray vs the six faces of every profile. Closest front-facing hit wins. */
export function raycastProfileFaces(
  origin: Vec3,
  direction: Vec3,
  faces: ProfileFace[],
  pad = 0.6,
): FaceHit | null {
  let best: FaceHit | null = null;
  for (const face of faces) {
    const denom = dot(direction, face.normal);
    if (Math.abs(denom) < 1e-8) continue;
    const t = dot(sub(face.origin, origin), face.normal) / denom;
    if (t < 0.5) continue;
    const point = add(origin, scale(direction, t));
    const d = sub(point, face.origin);
    if (Math.abs(dot(d, face.u)) > face.halfU + pad) continue;
    if (Math.abs(dot(d, face.v)) > face.halfV + pad) continue;
    const front = denom < 0;
    if (
      !best ||
      t < best.t - 0.05 ||
      (Math.abs(t - best.t) < 0.05 && front && dot(direction, best.face.normal) >= 0)
    ) {
      best = { point, face, t };
    }
  }
  return best;
}

/**
 * Extrusion for 單支 along an axis. On a profile face whose normal is along
 * that axis, go outward from the face so 反向 is automatic.
 */
export function axisDirFromFace(axis: Axis, negative: boolean, faceNormal?: Vec3 | null): Vec3 {
  const base = alignedAxis(axis);
  if (faceNormal && Math.abs(dot(base, faceNormal)) > 0.7) {
    return scale(base, Math.sign(dot(base, faceNormal)) || 1);
  }
  return negative ? scale(base, -1) : base;
}

export function negativeFromFace(axis: Axis, faceNormal: Vec3 | null | undefined, fallback: boolean): boolean {
  const base = alignedAxis(axis);
  if (!faceNormal || Math.abs(dot(base, faceNormal)) < 0.7) return fallback;
  return dot(base, faceNormal) < 0;
}

/**
 * Place a new bar flush on the hovered face at the exact hit.
 * Point snaps must not run after this — the hit location is the attachment.
 */
export function placementOnFace(
  hit: Vec3,
  face: ProfileFace,
  host: ProfileBar,
  series: Series,
  dir: Vec3,
  outer: boolean,
): Vec3 {
  const sNew = seriesSize(series);
  const placeAxis = majorAxis(dir);
  const faceAxis = majorAxis(face.normal);
  const hostAxis = majorAxis(barDir(host));
  const start: Vec3 = [hit[0], hit[1], hit[2]];
  const nSign = face.normal[faceAxis] >= 0 ? 1 : -1;
  const alongNormal = Math.abs(dot(dir, face.normal)) > 0.7;

  if (alongNormal) {
    start[faceAxis] = face.origin[faceAxis];
  } else {
    start[faceAxis] = face.origin[faceAxis] + nSign * (sNew / 2);
  }

  if (outer) {
    const aabb = barAABB(host);
    for (const i of [0, 1, 2] as const) {
      if (i === placeAxis || i === faceAxis || i === hostAxis) continue;
      const hostSpan = aabb.max[i] - aabb.min[i];
      const hostCenter = (aabb.min[i] + aabb.max[i]) / 2;
      if (Math.abs(sNew - hostSpan) < 0.6) {
        start[i] = hostCenter;
      } else {
        const toMin = Math.abs(hit[i] - aabb.min[i]);
        const toMax = Math.abs(hit[i] - aabb.max[i]);
        start[i] = toMin <= toMax ? aabb.min[i] + sNew / 2 : aabb.max[i] - sNew / 2;
      }
    }
  }
  return start;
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

export function connectorTouchesBar(connector: Connector, bar: ProfileBar): boolean {
  const p = closestPointOnBar(bar, connector.position);
  return dist(p, connector.position) <= seriesSize(bar.series) * 0.8 + 10;
}

/** Move selected bars (and any connectors seated on them) by `delta`. */
export function translateSelectionWithFollowers(
  entities: Entity[],
  selectedIds: Iterable<string>,
  delta: Vec3,
): Entity[] {
  const ids = new Set(selectedIds);
  if (Math.abs(delta[0]) + Math.abs(delta[1]) + Math.abs(delta[2]) < 1e-9) return entities;
  const movingBars = entities.filter((e): e is ProfileBar => e.kind === "profile" && ids.has(e.id));
  const follow = new Set(ids);
  for (const e of entities) {
    if (e.kind !== "connector") continue;
    if (ids.has(e.id)) continue;
    if (movingBars.some((b) => connectorTouchesBar(e, b))) follow.add(e.id);
  }
  return entities.map((e) => (follow.has(e.id) ? translateEntityDelta(e, delta) : e));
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
  let bestErr = Math.max(24, step > 0 ? step * 0.85 : 24);
  const targets: number[] = [];
  for (const o of others) {
    const ob = barAABB(o);
    targets.push(ob.min[axis], ob.max[axis]);
  }
  for (const bar of moving) {
    const aabb = barAABB(bar);
    const movingFaces = [aabb.min[axis], aabb.max[axis]];
    for (const mf of movingFaces) {
      for (const t of targets) {
        const need = t - mf;
        const err = Math.abs(need - delta[axis]);
        if (err < bestErr) {
          bestErr = err;
          best = need;
        }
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

