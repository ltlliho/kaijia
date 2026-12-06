import * as THREE from "three";
import type { Entity, ProfileBar, Vec3 } from "../types";
import { barAABB, barLength, barMid } from "./geometry";
import { dist, snapTo } from "./math";

export interface SnapPoint {
  position: Vec3;
  kind: "grid" | "end" | "mid" | "corner" | "joint";
}

export function collectSnapPoints(entities: Entity[]): SnapPoint[] {
  const pts: SnapPoint[] = [];
  const seen = new Set<string>();
  const push = (p: Vec3, kind: SnapPoint["kind"]) => {
    const key = `${Math.round(p[0])}:${Math.round(p[1])}:${Math.round(p[2])}:${kind}`;
    if (seen.has(key)) return;
    seen.add(key);
    pts.push({ position: p, kind });
  };

  for (const e of entities) {
    if (e.kind === "profile") {
      push(e.start, "end");
      push(e.end, "end");
      if (barLength(e) > 8) push(barMid(e), "mid");
      const aabb = barAABB(e);
      push(aabb.min, "corner");
      push(aabb.max, "corner");
      push([aabb.min[0], aabb.min[1], aabb.max[2]], "corner");
      push([aabb.max[0], aabb.min[1], aabb.min[2]], "corner");
    } else if (e.kind === "connector" || e.kind === "foot") {
      push(e.position, "joint");
    } else if (e.kind === "panel") {
      push(e.min, "corner");
      push(e.max, "corner");
    }
  }
  return pts;
}

export function nearestSnap(
  point: Vec3,
  snaps: SnapPoint[],
  maxDist: number,
): SnapPoint | null {
  let best: SnapPoint | null = null;
  let bestD = maxDist;
  for (const s of snaps) {
    const d = dist(point, s.position);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}

export function snapWorkPlane(point: Vec3, step: number, workHeight: number): Vec3 {
  return [snapTo(point[0], step), workHeight, snapTo(point[2], step)];
}

export function nearestSnapScreen(
  camera: THREE.Camera,
  width: number,
  height: number,
  offsetX: number,
  offsetY: number,
  snaps: SnapPoint[],
  maxPx: number,
): SnapPoint | null {
  const v = new THREE.Vector3();
  let best: SnapPoint | null = null;
  let bestD = maxPx;
  for (const s of snaps) {
    v.set(s.position[0], s.position[1], s.position[2]).project(camera);
    if (v.z > 1) continue;
    const sx = (v.x * 0.5 + 0.5) * width;
    const sy = (-v.y * 0.5 + 0.5) * height;
    const d = Math.hypot(sx - offsetX, sy - offsetY);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}

export function profileEndpointsAndMids(bars: ProfileBar[]): Vec3[] {
  const out: Vec3[] = [];
  for (const b of bars) {
    out.push(b.start, b.end, barMid(b));
  }
  return out;
}
