import type {
  Axis,
  Connector,
  ConnectorKind,
  Entity,
  Finish,
  Foot,
  Measure,
  Panel,
  PanelMaterial,
  Plane,
  ProfileBar,
  Series,
  Vec3,
} from "../types";
import { CONNECTOR_LABEL } from "../types";
import { add, dist, isPerpendicular, mid, normalize, quantize, scale, uniqueId } from "./math";
import { alignedAxis, barAABB, barDir, barLength, outerOffset, seriesSize } from "./geometry";

export function makeBar(
  series: Series,
  finish: Finish,
  start: Vec3,
  end: Vec3,
): ProfileBar {
  return {
    id: uniqueId("p"),
    kind: "profile",
    series,
    finish,
    start: quantize(start),
    end: quantize(end),
  };
}

export function makeFoot(series: Series, position: Vec3, height: number): Foot {
  return {
    id: uniqueId("ft"),
    kind: "foot",
    series,
    position: quantize(position),
    height,
  };
}

export function makeConnector(
  series: Series,
  finish: Finish,
  position: Vec3,
  axes: Vec3[],
  type: ConnectorKind = "inner-corner",
): Connector {
  const n = axes.map((a) => normalize(a)).filter((a) => a[0] || a[1] || a[2]);
  while (n.length < 2) n.push(n.length === 0 ? [1, 0, 0] : [0, 1, 0]);
  return {
    id: uniqueId("c"),
    kind: "connector",
    type,
    series,
    finish,
    position: quantize(position),
    axes: n,
  };
}

export function makePanel(opts: {
  material: PanelMaterial;
  thickness: number;
  min: Vec3;
  max: Vec3;
  notches: boolean;
}): Panel {
  const min: Vec3 = [
    Math.min(opts.min[0], opts.max[0]),
    opts.min[1],
    Math.min(opts.min[2], opts.max[2]),
  ];
  const max: Vec3 = [
    Math.max(opts.min[0], opts.max[0]),
    opts.min[1],
    Math.max(opts.min[2], opts.max[2]),
  ];
  return {
    id: uniqueId("pn"),
    kind: "panel",
    material: opts.material,
    thickness: opts.thickness,
    min: quantize(min),
    max: quantize(max),
    notches: opts.notches,
  };
}

export function makeMeasure(start: Vec3, end: Vec3): Measure {
  return {
    id: uniqueId("m"),
    kind: "measure",
    start: quantize(start),
    end: quantize(end),
  };
}

export function placeAxisBar(opts: {
  series: Series;
  finish: Finish;
  origin: Vec3;
  axis: Axis;
  length: number;
  outer: boolean;
  negative?: boolean;
  /** Origin is already the centreline start (face-snapped). Skip outerOffset. */
  prealigned?: boolean;
}): ProfileBar {
  const dir = alignedAxis(opts.axis);
  const signed = opts.negative ? scale(dir, -1) : dir;
  const start =
    opts.prealigned || !opts.outer ? opts.origin : add(opts.origin, outerOffset(opts.series, signed));
  const end = add(start, scale(signed, opts.length));
  return makeBar(opts.series, opts.finish, start, end);
}

export function placeTwoPointBar(opts: {
  series: Series;
  finish: Finish;
  start: Vec3;
  end: Vec3;
}): ProfileBar | null {
  if (dist(opts.start, opts.end) < 2) return null;
  return makeBar(opts.series, opts.finish, opts.start, opts.end);
}

export function placeRectFrame(opts: {
  series: Series;
  finish: Finish;
  origin: Vec3;
  width: number;
  height: number;
  plane: Plane;
}): ProfileBar[] {
  const S = seriesSize(opts.series);
  const { origin: o, width: W, height: H, series, finish, plane } = opts;
  const bars: ProfileBar[] = [];
  const uIndex = plane === "yz" ? 2 : 0;
  const vIndex = plane === "xz" ? 2 : 1;
  const tIndex = (3 - uIndex - vIndex) as 0 | 1 | 2;
  const s2 = S / 2;

  const pt = (u: number, v: number): Vec3 => {
    const p: Vec3 = [o[0], o[1], o[2]];
    p[uIndex] += u;
    p[vIndex] += v;
    p[tIndex] += s2;
    return p;
  };

  bars.push(makeBar(series, finish, pt(s2, 0), pt(s2, H)));
  bars.push(makeBar(series, finish, pt(W - s2, 0), pt(W - s2, H)));
  if (W > 2 * S + 1) {
    bars.push(makeBar(series, finish, pt(S, s2), pt(W - S, s2)));
    bars.push(makeBar(series, finish, pt(S, H - s2), pt(W - S, H - s2)));
  }
  return bars.filter((b) => barLength(b) > 2);
}

export function placeBoxFrame(opts: {
  series: Series;
  finish: Finish;
  origin: Vec3;
  width: number;
  height: number;
  depth: number;
  extraColXs: number[];
  railBottoms: number[];
  feetHeight: number;
}): Entity[] {
  const S = seriesSize(opts.series);
  const { origin: o, width: W, height: H, depth: D, series, finish } = opts;
  const feetH = Math.max(0, opts.feetHeight);
  const entities: Entity[] = [];

  const colSet = new Set<number>([0, Math.max(0, W - S), ...opts.extraColXs]);
  const colXs = [...colSet].filter((x) => x >= 0 && x <= W - S + 0.01).sort((a, b) => a - b);
  const zFaces = [0, Math.max(0, D - S)];

  const postLen = H - feetH;
  if (postLen < 2) return entities;

  for (const lx of colXs) {
    for (const lz of zFaces) {
      const x = o[0] + lx + S / 2;
      const z = o[2] + lz + S / 2;
      const y0 = o[1] + feetH;
      const y1 = o[1] + H;
      entities.push(makeBar(series, finish, [x, y0, z], [x, y1, z]));
      if (feetH > 0) {
        entities.push(makeFoot(series, [x, o[1] + feetH / 2, z], feetH));
      }
    }
  }

  const rails = new Set<number>([feetH, H - S, ...opts.railBottoms]);
  const railYs = [...rails].filter((y) => y >= feetH - 0.01 && y <= H - S + 0.01).sort((a, b) => a - b);

  for (const ry of railYs) {
    const y = o[1] + ry + S / 2;
    for (const lz of zFaces) {
      const z = o[2] + lz + S / 2;
      for (let i = 0; i < colXs.length - 1; i++) {
        const a = colXs[i];
        const b = colXs[i + 1];
        const x0 = o[0] + a + S;
        const x1 = o[0] + b;
        if (x1 - x0 > 2) {
          entities.push(makeBar(series, finish, [x0, y, z], [x1, y, z]));
        }
      }
    }
    for (const lx of colXs) {
      const x = o[0] + lx + S / 2;
      const z0 = o[2] + S;
      const z1 = o[2] + D - S;
      if (z1 - z0 > 2) {
        entities.push(makeBar(series, finish, [x, y, z0], [x, y, z1]));
      }
    }
  }

  return entities;
}

export interface Joint {
  position: Vec3;
  axes: [Vec3, Vec3];
  series: Series;
  barIds: [string, string];
}

export function findJoints(bars: ProfileBar[]): Joint[] {
  const joints: Joint[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < bars.length; i++) {
    for (let j = i + 1; j < bars.length; j++) {
      const a = bars[i];
      const b = bars[j];
      if (a.series !== b.series) continue;
      const da = barDir(a);
      const db = barDir(b);
      if (!isPerpendicular(da, db)) continue;

      const aa = barAABB(a);
      const bb = barAABB(b);
      const ovMin: Vec3 = [
        Math.max(aa.min[0], bb.min[0]),
        Math.max(aa.min[1], bb.min[1]),
        Math.max(aa.min[2], bb.min[2]),
      ];
      const ovMax: Vec3 = [
        Math.min(aa.max[0], bb.max[0]),
        Math.min(aa.max[1], bb.max[1]),
        Math.min(aa.max[2], bb.max[2]),
      ];
      const dx = ovMax[0] - ovMin[0];
      const dy = ovMax[1] - ovMin[1];
      const dz = ovMax[2] - ovMin[2];
      if (dx < -1.2 || dy < -1.2 || dz < -1.2) continue;
      if (dx < 0.2 && dy < 0.2 && dz < 0.2) continue;

      const pos = mid(
        [Math.min(ovMin[0], ovMax[0]), Math.min(ovMin[1], ovMax[1]), Math.min(ovMin[2], ovMax[2])],
        [Math.max(ovMin[0], ovMax[0]), Math.max(ovMin[1], ovMax[1]), Math.max(ovMin[2], ovMax[2])],
      );
      const key = `${Math.round(pos[0])}:${Math.round(pos[1])}:${Math.round(pos[2])}:${[a.id, b.id].sort().join("/")}`;
      if (seen.has(key)) continue;
      seen.add(key);
      joints.push({
        position: pos,
        axes: [da, db],
        series: a.series,
        barIds: [a.id, b.id],
      });
    }
  }
  return joints;
}

export function nearestJoint(joints: Joint[], point: Vec3, maxDist = 48): Joint | null {
  let best: Joint | null = null;
  let bestD = maxDist;
  for (const j of joints) {
    const d = dist(j.position, point);
    if (d < bestD) {
      bestD = d;
      best = j;
    }
  }
  return best;
}

export function verticalPosts(entities: Entity[]): ProfileBar[] {
  return entities.filter((e): e is ProfileBar => {
    if (e.kind !== "profile") return false;
    const d = barDir(e);
    return Math.abs(d[1]) > 0.92;
  });
}

export function panelNotchPosts(panel: Panel, entities: Entity[]): { x: number; z: number; s: number }[] {
  const posts = verticalPosts(entities);
  const holes: { x: number; z: number; s: number }[] = [];
  for (const p of posts) {
    const s = seriesSize(p.series);
    const aabb = barAABB(p);
    const px = aabb.min[0];
    const pz = aabb.min[2];
    const overlapX = Math.min(panel.max[0], aabb.max[0]) - Math.max(panel.min[0], aabb.min[0]);
    const overlapZ = Math.min(panel.max[2], aabb.max[2]) - Math.max(panel.min[2], aabb.min[2]);
    const yTop = Math.max(p.start[1], p.end[1]);
    const yBot = Math.min(p.start[1], p.end[1]);
    const y = panel.min[1] - panel.thickness / 2;
    if (overlapX > s * 0.4 && overlapZ > s * 0.4 && y <= yTop + 1 && y >= yBot - 1) {
      holes.push({ x: px, z: pz, s });
    }
  }
  return holes;
}

export function replaceBarLength(bar: ProfileBar, length: number): ProfileBar {
  const d = barDir(bar);
  const L = Math.max(1, length);
  return { ...bar, end: add(bar.start, scale(d, L)) };
}

export function entityLabel(entity: Entity): string {
  switch (entity.kind) {
    case "profile":
      return `型材 ${entity.series} · ${Math.round(barLength(entity))} mm`;
    case "connector":
      return `${entity.series} ${CONNECTOR_LABEL[entity.type] ?? "內置角槽"}`;
    case "panel":
      return `層板 ${Math.round(entity.max[0] - entity.min[0])}×${Math.round(entity.max[2] - entity.min[2])}`;
    case "foot":
      return `腳墊 ${entity.height} mm`;
    case "measure":
      return `量度 ${Math.round(dist(entity.start, entity.end))} mm`;
  }
}

export function designBounds(entities: Entity[]): { min: Vec3; max: Vec3 } | null {
  let min: Vec3 = [Infinity, Infinity, Infinity];
  let max: Vec3 = [-Infinity, -Infinity, -Infinity];
  let any = false;

  const absorb = (p: Vec3) => {
    any = true;
    min = [Math.min(min[0], p[0]), Math.min(min[1], p[1]), Math.min(min[2], p[2])];
    max = [Math.max(max[0], p[0]), Math.max(max[1], p[1]), Math.max(max[2], p[2])];
  };

  for (const e of entities) {
    if (e.kind === "profile") {
      const a = barAABB(e);
      absorb(a.min);
      absorb(a.max);
    } else if (e.kind === "panel") {
      absorb(e.min);
      absorb([e.max[0], e.min[1] - e.thickness, e.max[2]]);
    } else if (e.kind === "connector" || e.kind === "foot") {
      absorb(e.position);
    } else {
      absorb(e.start);
      absorb(e.end);
    }
  }
  if (!any) return null;
  return { min, max };
}

export function cloneEntities(entities: Entity[], offset: Vec3): Entity[] {
  const map = new Map<string, string>();
  for (const e of entities) map.set(e.id, uniqueId(e.kind.slice(0, 2)));

  return entities.map((e) => {
    const id = map.get(e.id)!;
    if (e.kind === "profile") {
      return { ...e, id, start: add(e.start, offset), end: add(e.end, offset) };
    }
    if (e.kind === "panel") {
      return { ...e, id, min: add(e.min, offset), max: add(e.max, offset) };
    }
    if (e.kind === "connector" || e.kind === "foot") {
      return { ...e, id, position: add(e.position, offset) };
    }
    return { ...e, id, start: add(e.start, offset), end: add(e.end, offset) };
  });
}

export function parseNumberList(raw: string): number[] {
  return raw
    .split(/[,，\s]+/)
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n) && n >= 0);
}

export function barsOf(entities: Entity[]): ProfileBar[] {
  return entities.filter((e): e is ProfileBar => e.kind === "profile");
}
