import type { Vec3 } from "../types";

export const EPS = 0.51;

export function add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function scale(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}

export function mid(a: Vec3, b: Vec3): Vec3 {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
}

export function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function len(a: Vec3): number {
  return Math.hypot(a[0], a[1], a[2]);
}

export function dist(a: Vec3, b: Vec3): number {
  return len(sub(a, b));
}

/** Ray vs the y = `y` plane. */
export function intersectYPlane(origin: Vec3, dir: Vec3, y: number): Vec3 | null {
  if (Math.abs(dir[1]) < 1e-9) return null;
  const t = (y - origin[1]) / dir[1];
  if (t < 0.2) return null;
  return add(origin, scale(dir, t));
}

export function normalize(a: Vec3): Vec3 {
  const l = len(a);
  if (l < 1e-9) return [0, 0, 0];
  return [a[0] / l, a[1] / l, a[2] / l];
}

/** Component of `v` perpendicular to `axis`. */
export function reject(v: Vec3, axis: Vec3): Vec3 {
  const n = normalize(axis);
  return sub(v, scale(n, dot(v, n)));
}

export function roundMm(n: number): number {
  return Math.round(n);
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function snapTo(n: number, step: number): number {
  if (step <= 0) return n;
  return Math.round(n / step) * step;
}

export function vEq(a: Vec3, b: Vec3, eps = EPS): boolean {
  return dist(a, b) <= eps;
}

export function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

export function majorAxis(d: Vec3): 0 | 1 | 2 {
  const ax = Math.abs(d[0]);
  const ay = Math.abs(d[1]);
  const az = Math.abs(d[2]);
  if (ax >= ay && ax >= az) return 0;
  if (ay >= ax && ay >= az) return 1;
  return 2;
}

export function axisVec(axis: 0 | 1 | 2, sign = 1): Vec3 {
  const v: Vec3 = [0, 0, 0];
  v[axis] = sign;
  return v;
}

export function isPerpendicular(a: Vec3, b: Vec3, eps = 0.08): boolean {
  return Math.abs(dot(normalize(a), normalize(b))) < eps;
}

export function isParallel(a: Vec3, b: Vec3, eps = 0.08): boolean {
  return Math.abs(Math.abs(dot(normalize(a), normalize(b))) - 1) < eps;
}

export function lerp(a: Vec3, b: Vec3, t: number): Vec3 {
  return add(a, scale(sub(b, a), t));
}

export function quantize(p: Vec3, step = 0.1): Vec3 {
  return [roundTo(p[0], step), roundTo(p[1], step), roundTo(p[2], step)];
}

function roundTo(n: number, step: number): number {
  return Math.round(n / step) * step;
}

export function uniqueId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

export function orthonormal(dir: Vec3): [Vec3, Vec3] {
  const n = normalize(dir);
  const up: Vec3 = Math.abs(n[1]) < 0.92 ? [0, 1, 0] : [1, 0, 0];
  const a = normalize(cross(n, up));
  const b = normalize(cross(n, a));
  return [a, b];
}

export function aabbCorners(min: Vec3, max: Vec3): Vec3[] {
  return [
    [min[0], min[1], min[2]],
    [max[0], min[1], min[2]],
    [min[0], max[1], min[2]],
    [max[0], max[1], min[2]],
    [min[0], min[1], max[2]],
    [max[0], min[1], max[2]],
    [min[0], max[1], max[2]],
    [max[0], max[1], max[2]],
  ];
}
