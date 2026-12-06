import type { Axis, Entity, ProfileBar, ProfileFace, Vec3 } from "../types";
import { axisDirFromFace, translateSelectionWithFollowers } from "./align";
import { barAABB, barDir, barMid, seriesSize } from "./geometry";
import { add, cross, dist, len, majorAxis, mid, normalize, round1, scale, sub } from "./math";

export interface DimEdit {
  kind: "length" | "ground" | "clearance" | "gap";
  barId: string;
  otherId?: string;
  /** For clearance: selected is above the other bar when "down". */
  sense?: "up" | "down" | "along";
  axis?: 0 | 1 | 2;
}

export interface DimSpec {
  id: string;
  a: Vec3;
  b: Vec3;
  offset: Vec3;
  label: string;
  dashed?: boolean;
  edit?: DimEdit;
}

function perpOnGround(dir: Vec3): Vec3 {
  const n = normalize(dir);
  if (Math.abs(n[1]) > 0.85) return [1, 0, 0];
  const p = normalize(cross(n, [0, 1, 0]));
  return len(p) < 0.2 ? [1, 0, 0] : p;
}

export function lengthDim(id: string, a: Vec3, b: Vec3, standoff = 42, edit?: DimEdit): DimSpec | null {
  if (dist(a, b) < 1) return null;
  return {
    id,
    a,
    b,
    offset: scale(perpOnGround(sub(b, a)), standoff),
    label: `${round1(dist(a, b))} mm`,
    edit,
  };
}

export function heightDim(id: string, x: number, z: number, y: number, standoff = 42, edit?: DimEdit): DimSpec | null {
  const h = round1(y);
  if (h < 1) return null;
  return {
    id,
    a: [x, 0, z],
    b: [x, y, z],
    offset: [standoff, 0, 0],
    label: `${h} mm`,
    edit,
  };
}

export function clearanceDim(
  id: string,
  a: Vec3,
  b: Vec3,
  standoff: Vec3,
  edit?: DimEdit,
): DimSpec | null {
  if (dist(a, b) < 0.8) return null;
  return {
    id,
    a,
    b,
    offset: standoff,
    label: `${round1(dist(a, b))} mm`,
    dashed: true,
    edit,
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

function xzNear(a: ProfileBar, b: ProfileBar, pad = 6): boolean {
  const A = barAABB(a);
  const B = barAABB(b);
  const ox = Math.min(A.max[0], B.max[0]) - Math.max(A.min[0], B.min[0]);
  const oz = Math.min(A.max[2], B.max[2]) - Math.max(A.min[2], B.min[2]);
  return ox > -pad && oz > -pad;
}

function isUpright(bar: ProfileBar): boolean {
  return Math.abs(barDir(bar)[1]) > 0.75;
}

function isLevel(bar: ProfileBar): boolean {
  return Math.abs(barDir(bar)[1]) < 0.35;
}

function sameVerticalStack(a: ProfileBar, b: ProfileBar): boolean {
  const A = barAABB(a);
  const B = barAABB(b);
  const s = Math.max(seriesSize(a.series), seriesSize(b.series));
  const ox = Math.min(A.max[0], B.max[0]) - Math.max(A.min[0], B.min[0]);
  const oz = Math.min(A.max[2], B.max[2]) - Math.max(A.min[2], B.min[2]);
  const cxA = (A.min[0] + A.max[0]) / 2;
  const czA = (A.min[2] + A.max[2]) / 2;
  const cxB = (B.min[0] + B.max[0]) / 2;
  const czB = (B.min[2] + B.max[2]) / 2;
  if (ox > 8 && oz > 8) return true;
  if (ox > 8 && Math.abs(czA - czB) < s + 16) return true;
  if (oz > 8 && Math.abs(cxA - cxB) < s + 16) return true;
  return false;
}

/** Horizontal bars that occupy the same vertical column. */
function stackPeers(bar: ProfileBar, others: ProfileBar[]): ProfileBar[] {
  if (!isLevel(bar)) return [];
  return others.filter((o) => o.id !== bar.id && isLevel(o) && sameVerticalStack(bar, o));
}

function collinearNeighbor(bar: ProfileBar, others: ProfileBar[]): { other: ProfileBar; gap: number; a: Vec3; b: Vec3 } | null {
  const d = barDir(bar);
  const axis = majorAxis(d);
  if (axis === 1) return null;
  let best: { other: ProfileBar; gap: number; a: Vec3; b: Vec3 } | null = null;
  const aabb = barAABB(bar);
  for (const o of others) {
    if (o.id === bar.id) continue;
    if (majorAxis(barDir(o)) !== axis) continue;
    const ob = barAABB(o);
    if (Math.abs((aabb.min[1] + aabb.max[1]) / 2 - (ob.min[1] + ob.max[1]) / 2) > seriesSize(bar.series) + 8) continue;
    const track = axis === 0 ? 2 : 0;
    if (Math.abs((aabb.min[track] + aabb.max[track]) / 2 - (ob.min[track] + ob.max[track]) / 2) > seriesSize(bar.series)) {
      continue;
    }
    const gapRight = ob.min[axis] - aabb.max[axis];
    const gapLeft = aabb.min[axis] - ob.max[axis];
    const y = (aabb.min[1] + aabb.max[1]) / 2;
    const t = track;
    const mk = (from: number, to: number): Vec3[] => {
      const a: Vec3 = [0, y, 0];
      const b: Vec3 = [0, y, 0];
      a[axis] = from;
      b[axis] = to;
      a[t] = (aabb.min[t] + aabb.max[t]) / 2;
      b[t] = a[t];
      return [a, b];
    };
    if (gapRight > 0.8 && (best == null || gapRight < best.gap)) {
      const [a, b] = mk(aabb.max[axis], ob.min[axis]);
      best = { other: o, gap: gapRight, a, b };
    }
    if (gapLeft > 0.8 && (best == null || gapLeft < best.gap)) {
      const [a, b] = mk(aabb.min[axis], ob.max[axis]);
      best = { other: o, gap: gapLeft, a, b };
    }
  }
  return best;
}

function stackXzAnchor(bar: ProfileBar): { x: number; z: number } {
  const aabb = barAABB(bar);
  const midPt = barMid(bar);
  return { x: midPt[0], z: (aabb.min[2] + aabb.max[2]) / 2 };
}

function postSideAnchor(bar: ProfileBar, others: ProfileBar[]): { x: number; z: number } | null {
  const post = others.find((o) => isUpright(o) && xzNear(bar, o, 8));
  if (!post) return null;
  const p = barAABB(post);
  return { x: (p.min[0] + p.max[0]) / 2, z: (p.min[2] + p.max[2]) / 2 };
}

/** Length of the bar plus face-to-face / ground / collinear 參考量度. */
export function profileReferenceDims(bar: ProfileBar, others: ProfileBar[]): DimSpec[] {
  const dims: DimSpec[] = [];
  const aabb = barAABB(bar);
  const s = seriesSize(bar.series);
  const length = lengthDim(`${bar.id}-L`, bar.start, bar.end, s + 28, {
    kind: "length",
    barId: bar.id,
  });
  if (length) dims.push(length);

  if (isLevel(bar)) {
    const peers = stackPeers(bar, others).sort((a, b) => barAABB(a).min[1] - barAABB(b).min[1]);
    const below = [...peers].reverse().find((p) => barAABB(p).max[1] <= aabb.min[1] + 1);
    const above = peers.find((p) => barAABB(p).min[1] >= aabb.max[1] - 1);
    const highest = peers.length ? peers[peers.length - 1] : null;
    const onGround = aabb.min[1] <= 3;
    const span = stackXzAnchor(bar);
    const postA = postSideAnchor(bar, others);
    const postOff: Vec3 = [-(s + 22), 0, 0];
    const midOff: Vec3 = [s + 8, 0, 0];

    if (!onGround) {
      const gx = postA?.x ?? span.x;
      const gz = postA?.z ?? span.z;
      const gh = heightDim(`${bar.id}-G`, gx, gz, aabb.min[1], postA ? -(s + 22) : s + 36, {
        kind: "ground",
        barId: bar.id,
      });
      if (gh) {
        if (postA) gh.offset = postOff;
        gh.dashed = true;
        dims.push(gh);
      }
    }

    if (below) {
      const bb = barAABB(below);
      const gap = aabb.min[1] - bb.max[1];
      const c = clearanceDim(
        `${bar.id}-Dn`,
        [span.x, aabb.min[1], span.z],
        [span.x, bb.max[1], span.z],
        midOff,
        { kind: "clearance", barId: bar.id, otherId: below.id, sense: "down", axis: 1 },
      );
      if (c && gap > 0.8) dims.push(c);
    }

    if (above) {
      const ab = barAABB(above);
      const c = clearanceDim(
        `${bar.id}-Up`,
        [span.x, aabb.max[1], span.z],
        [span.x, ab.min[1], span.z],
        midOff,
        { kind: "clearance", barId: bar.id, otherId: above.id, sense: "up", axis: 1 },
      );
      if (c) dims.push(c);
    }

    if (onGround && highest && above && highest.id !== above.id) {
      const hb = barAABB(highest);
      const hx = postA?.x ?? span.x;
      const hz = postA?.z ?? span.z;
      const extra = clearanceDim(
        `${bar.id}-Hi`,
        [hx, aabb.max[1], hz],
        [hx, hb.min[1], hz],
        postOff,
        { kind: "clearance", barId: bar.id, otherId: highest.id, sense: "up", axis: 1 },
      );
      if (extra) dims.push(extra);
    }

    if (postA && above && !onGround) {
      const ab = barAABB(above);
      const along = clearanceDim(
        `${bar.id}-Pa`,
        [postA.x, aabb.max[1], postA.z],
        [postA.x, ab.max[1], postA.z],
        postOff,
      );
      if (along) dims.push(along);
    }

    const col = collinearNeighbor(bar, others);
    if (col) {
      const g = clearanceDim(
        `${bar.id}-Hz`,
        col.a,
        col.b,
        scale(perpOnGround(sub(col.b, col.a)), 18),
        { kind: "gap", barId: bar.id, otherId: col.other.id, sense: "along", axis: majorAxis(barDir(bar)) },
      );
      if (g) dims.push(g);
    }
  } else if (isUpright(bar)) {
    const h = heightDim(`${bar.id}-H`, barMid(bar)[0], barMid(bar)[2], aabb.min[1], s + 28, {
      kind: "ground",
      barId: bar.id,
    });
    if (h) dims.push(h);
  }

  return uniqueDims(dims);
}

function uniqueDims(dims: DimSpec[]): DimSpec[] {
  const seen = new Set<string>();
  const out: DimSpec[] = [];
  for (const d of dims) {
    const key = `${d.label}:${Math.round(d.a[0])}:${Math.round(d.a[1])}:${Math.round(d.a[2])}:${Math.round(d.b[1])}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(d);
  }
  return out;
}

export function applyReferenceEdit(entities: Entity[], edit: DimEdit, value: number): Entity[] {
  const n = edit.kind === "length" ? Math.max(1, value) : Math.max(0, value);
  const bar = entities.find((e): e is ProfileBar => e.kind === "profile" && e.id === edit.barId);
  if (!bar) return entities;

  if (edit.kind === "length") {
    const d = barDir(bar);
    const next = { ...bar, end: add(bar.start, scale(d, n)) };
    return entities.map((e) => (e.id === bar.id ? next : e));
  }

  if (edit.kind === "ground") {
    const aabb = barAABB(bar);
    const dy = n - aabb.min[1];
    if (Math.abs(dy) < 0.05) return entities;
    return translateSelectionWithFollowers(entities, [bar.id], [0, dy, 0]);
  }

  if (edit.kind === "clearance" && edit.otherId) {
    const other = entities.find((e): e is ProfileBar => e.kind === "profile" && e.id === edit.otherId);
    if (!other) return entities;
    const A = barAABB(bar);
    const B = barAABB(other);
    let dy = 0;
    if (edit.sense === "up") {
      dy = B.min[1] - n - A.max[1];
    } else {
      dy = B.max[1] + n - A.min[1];
    }
    if (Math.abs(dy) < 0.05) return entities;
    return translateSelectionWithFollowers(entities, [bar.id], [0, dy, 0]);
  }

  if (edit.kind === "gap" && edit.otherId && edit.axis != null) {
    const other = entities.find((e): e is ProfileBar => e.kind === "profile" && e.id === edit.otherId);
    if (!other) return entities;
    const axis = edit.axis;
    const A = barAABB(bar);
    const B = barAABB(other);
    const delta: Vec3 = [0, 0, 0];
    if (A.max[axis] <= B.min[axis] + 1) {
      delta[axis] = B.min[axis] - n - A.max[axis];
    } else {
      delta[axis] = B.max[axis] + n - A.min[axis];
    }
    if (Math.abs(delta[axis]) < 0.05) return entities;
    return translateSelectionWithFollowers(entities, [bar.id], delta);
  }

  return entities;
}

export function collectSceneDims(opts: {
  entities: Entity[];
  selectedIds: string[];
  tool: string;
  draft: { tool: string; start?: Vec3; points?: Vec3[] } | null;
  hover: Vec3 | null;
  hoverFace: ProfileFace | null;
  axis: Axis;
  negative: boolean;
  length: number;
  lengthMode: "axis" | "points";
}): DimSpec[] {
  const out: DimSpec[] = [];
  const bars = opts.entities.filter((e): e is ProfileBar => e.kind === "profile");
  const selected = new Set(opts.selectedIds);

  for (const e of opts.entities) {
    if (e.kind === "measure") {
      const d = lengthDim(`m-${e.id}`, e.start, e.end, 28);
      if (d) out.push(d);
    }
  }

  for (const bar of bars) {
    if (!selected.has(bar.id)) continue;
    out.push(...profileReferenceDims(bar, bars));
  }

  if (opts.draft?.tool === "measure" && opts.draft.start) {
    const b = opts.hover ?? opts.draft.start;
    out.push(...segmentDims("draft-measure", opts.draft.start, b));
  }

  if (opts.tool === "length" && opts.lengthMode === "axis" && opts.hover) {
    const dir = axisDirFromFace(opts.axis, opts.negative, opts.hoverFace?.normal);
    const end = add(opts.hover, scale(dir, opts.length));
    const L = lengthDim("place-L", opts.hover, end, 36);
    if (L) out.push(L);
    const y = Math.min(opts.hover[1], end[1]);
    const h = heightDim("place-H", opts.hover[0], opts.hover[2], y, 36);
    if (h) out.push(h);
  }

  if (opts.tool === "length" && opts.lengthMode === "points" && opts.draft?.tool === "length" && opts.draft.start && opts.hover) {
    out.push(...segmentDims("place-pts", opts.draft.start, opts.hover));
  }

  if (opts.tool === "free" && opts.draft?.tool === "free" && opts.draft.points && opts.draft.points.length > 0 && opts.hover) {
    out.push(...segmentDims("free", opts.draft.points[opts.draft.points.length - 1], opts.hover));
  }

  return out;
}
