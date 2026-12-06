import type { Connector, ConnectorKind, Entity, Finish, ProfileBar, Series, Vec3 } from "../types";
import { CONNECTOR_LABEL } from "../types";
import { makeConnector } from "./construction";
import { barAABB, barDir, barMid, closestPointOnBar, seriesSize, slotMetrics } from "./geometry";
import { add, dist, dot, isPerpendicular, len, majorAxis, normalize, reject, scale, sub } from "./math";

export interface JointMember {
  barId: string;
  dir: Vec3;
  atStart: boolean;
  isEnd: boolean;
}

export type JointKind = "L" | "T" | "3way";

export interface RichJoint {
  position: Vec3;
  series: Series;
  kind: JointKind;
  members: JointMember[];
  axes: Vec3[];
}

function endEps(series: Series): number {
  return seriesSize(series) + 10;
}

function nearEnd(bar: ProfileBar, point: Vec3): { atStart: boolean; isEnd: boolean } | null {
  const eps = endEps(bar.series);
  const ds = dist(point, bar.start);
  const de = dist(point, bar.end);
  if (ds <= eps && ds <= de) return { atStart: true, isEnd: true };
  if (de <= eps) return { atStart: false, isEnd: true };
  const aabb = barAABB(bar);
  const s = seriesSize(bar.series);
  const inside =
    point[0] >= aabb.min[0] - 4 &&
    point[0] <= aabb.max[0] + 4 &&
    point[1] >= aabb.min[1] - 4 &&
    point[1] <= aabb.max[1] + 4 &&
    point[2] >= aabb.min[2] - 4 &&
    point[2] <= aabb.max[2] + 4;
  if (inside) return { atStart: ds <= de, isEnd: Math.min(ds, de) < s * 0.85 };
  return null;
}

function clusterEndpoints(points: Vec3[], radius: number): Vec3[][] {
  const used = new Array(points.length).fill(false);
  const groups: Vec3[][] = [];
  for (let i = 0; i < points.length; i++) {
    if (used[i]) continue;
    const group = [points[i]];
    used[i] = true;
    for (let j = i + 1; j < points.length; j++) {
      if (used[j]) continue;
      if (dist(points[i], points[j]) <= radius) {
        group.push(points[j]);
        used[j] = true;
      }
    }
    groups.push(group);
  }
  return groups;
}

export function findRichJoints(bars: ProfileBar[]): RichJoint[] {
  const seeds: Vec3[] = [];
  let maxS = 40;
  for (const bar of bars) {
    seeds.push(bar.start, bar.end);
    maxS = Math.max(maxS, seriesSize(bar.series));
  }
  const groups = clusterEndpoints(seeds, maxS + 12);

  const joints: RichJoint[] = [];
  const seen = new Set<string>();

  for (const pts of groups) {
    const pos: Vec3 = [
      pts.reduce((s, p) => s + p[0], 0) / pts.length,
      pts.reduce((s, p) => s + p[1], 0) / pts.length,
      pts.reduce((s, p) => s + p[2], 0) / pts.length,
    ];
    const members: JointMember[] = [];
    let series: Series | null = null;
    for (const bar of bars) {
      const hit = nearEnd(bar, pos);
      if (!hit) continue;
      if (!series) series = bar.series;
      if (bar.series !== series) continue;
      const dir = hit.atStart ? barDir(bar) : scale(barDir(bar), -1);
      members.push({ barId: bar.id, dir: normalize(dir), atStart: hit.atStart, isEnd: hit.isEnd });
    }
    if (members.length < 2 || !series) continue;

    const ends = members.filter((m) => m.isEnd);
    let parallelEnds = false;
    for (let i = 0; i < ends.length; i++) {
      for (let j = i + 1; j < ends.length; j++) {
        if (Math.abs(dot(ends[i].dir, ends[j].dir)) > 0.85) parallelEnds = true;
      }
    }
    // Opposite-face 正向/反向 rails cluster together; handle them pairwise below.
    if (parallelEnds) continue;

    let kind: JointKind | null = null;
    if (ends.length >= 3) {
      const dirs = uniqueAxes(ends.map((m) => m.dir));
      if (dirs.length >= 3) kind = "3way";
      else if (dirs.length === 2 && isPerpendicular(dirs[0], dirs[1])) kind = "L";
    } else if (ends.length === 2) {
      if (isPerpendicular(ends[0].dir, ends[1].dir)) kind = "L";
    } else if (ends.length === 1 && members.length >= 2) {
      const side = members.find((m) => !m.isEnd);
      if (side && isPerpendicular(ends[0].dir, barDirFromId(bars, side.barId))) kind = "T";
    }
    if (!kind) continue;

    const key = `${Math.round(pos[0] / 8)}:${Math.round(pos[1] / 8)}:${Math.round(pos[2] / 8)}:${kind}:${members
      .map((m) => m.barId)
      .sort()
      .join("/")}`;
    if (seen.has(key)) continue;
    seen.add(key);

    joints.push({
      position: pos,
      series,
      kind,
      members,
      axes: uniqueAxes(members.map((m) => m.dir)).slice(0, 3),
    });
  }

  // Endpoint sitting on another bar's body (T on a 立柱, including 反向).
  for (const bar of bars) {
    for (const endPt of [bar.start, bar.end]) {
      const atStart = dist(endPt, bar.start) <= dist(endPt, bar.end);
      for (const other of bars) {
        if (other.id === bar.id) continue;
        if (other.series !== bar.series) continue;
        if (!isPerpendicular(barDir(bar), barDir(other))) continue;
        const aabb = barAABB(other);
        const pad = seriesSize(other.series) * 0.6 + 14;
        const inside =
          endPt[0] >= aabb.min[0] - pad &&
          endPt[0] <= aabb.max[0] + pad &&
          endPt[1] >= aabb.min[1] - pad &&
          endPt[1] <= aabb.max[1] + pad &&
          endPt[2] >= aabb.min[2] - pad &&
          endPt[2] <= aabb.max[2] + pad;
        if (!inside) continue;
        const ds = dist(endPt, other.start);
        const de = dist(endPt, other.end);
        const otherIsEnd = Math.min(ds, de) <= endEps(other.series);
        const kind: JointKind = otherIsEnd ? "L" : "T";
        const pos: Vec3 = endPt;
        const members: JointMember[] = [
          {
            barId: bar.id,
            dir: atStart ? barDir(bar) : scale(barDir(bar), -1),
            atStart,
            isEnd: true,
          },
          {
            barId: other.id,
            dir: ds <= de ? barDir(other) : scale(barDir(other), -1),
            atStart: ds <= de,
            isEnd: otherIsEnd,
          },
        ];
        const key = `${Math.round(pos[0] / 8)}:${Math.round(pos[1] / 8)}:${Math.round(pos[2] / 8)}:${kind}:${[bar.id, other.id]
          .sort()
          .join("/")}`;
        if (seen.has(key)) continue;
        seen.add(key);
        joints.push({
          position: pos,
          series: bar.series,
          kind,
          members,
          axes: uniqueAxes(members.map((m) => m.dir)).slice(0, 2),
        });
      }
    }
  }

  return joints;
}

function barDirFromId(bars: ProfileBar[], id: string): Vec3 {
  const b = bars.find((x) => x.id === id);
  return b ? barDir(b) : [1, 0, 0];
}

function uniqueAxes(dirs: Vec3[]): Vec3[] {
  const out: Vec3[] = [];
  for (const d of dirs) {
    const n = normalize(d);
    if (out.some((o) => Math.abs(o[0] * n[0] + o[1] * n[1] + o[2] * n[2]) > 0.85)) continue;
    out.push(n);
  }
  return out;
}

export interface ContactSite {
  id: string;
  joint: RichJoint;
  occupied: boolean;
  connectorId: string | null;
  /** Outer inner-corner of this side — where the orange/blue band sits. */
  position: Vec3;
  axes: Vec3[];
  series: Series;
  /** In-slot pose of 內置角槽 on this side only. */
  slotPosition: Vec3;
  slotAxes: Vec3[];
  pickPoints: Vec3[];
}

/** Inner-corner wrap pose sitting on the facing outer surfaces. */
export function contactBandPose(
  joint: RichJoint,
  bars: ProfileBar[],
): { position: Vec3; axes: Vec3[] } {
  const mA = joint.members[0];
  const mB = joint.members[1] ?? joint.members[0];
  const barA = bars.find((b) => b.id === mA.barId);
  const barB = bars.find((b) => b.id === mB.barId);
  if (!barA || !barB) {
    return { position: joint.position, axes: joint.axes.slice(0, 2) };
  }
  const S = seriesSize(joint.series);
  const alongA = closestPointOnBar(barA, joint.position);
  const alongB = closestPointOnBar(barB, joint.position);
  const nA = slotFaceNormal(barA, barB, joint.position);
  let nB = slotFaceNormal(barB, barA, joint.position);
  if (Math.abs(dot(nA, nB)) > 0.85) {
    nB = alongBarInside(barA, alongB);
    nB = normalize(reject(nB, barDir(barB)));
  }
  const origin: Vec3 = [0, 0, 0];
  for (const i of [0, 1, 2] as const) {
    const aFace = Math.abs(nA[i]) > 0.75;
    const bFace = Math.abs(nB[i]) > 0.75;
    if (aFace) origin[i] = alongA[i] + nA[i] * (S / 2);
    else if (bFace) origin[i] = alongB[i] + nB[i] * (S / 2);
    else origin[i] = (alongA[i] + alongB[i]) / 2;
  }
  const ax0 = alongBarInside(barA, origin);
  const ax1 = alongBarInside(barB, origin);
  return { position: origin, axes: [ax0, ax1] };
}

function isUprightBar(bar: ProfileBar): boolean {
  return Math.abs(barDir(bar)[1]) > 0.75;
}

function guestAndHost(
  joint: RichJoint,
  bars: ProfileBar[],
): { guest: ProfileBar; host: ProfileBar } | null {
  const mA = joint.members[0];
  const mB = joint.members[1];
  if (!mA || !mB) return null;
  const barA = bars.find((b) => b.id === mA.barId);
  const barB = bars.find((b) => b.id === mB.barId);
  if (!barA || !barB) return null;
  const upA = isUprightBar(barA);
  const upB = isUprightBar(barB);
  // Contact bands follow 圖二: a level rail against a 立柱, above and below.
  if (upA === upB) return null;
  const guest = upA ? barB : barA;
  const host = upA ? barA : barB;
  return { guest, host };
}

function hostFaceTowardGuest(host: ProfileBar, guest: ProfileBar, jointPos: Vec3): Vec3 {
  const pH = closestPointOnBar(host, jointPos);
  const pG = closestPointOnBar(guest, jointPos);
  let n = reject(sub(pG, pH), barDir(host));
  if (len(n) < 1) n = reject(sub(barMid(guest), pH), barDir(host));
  if (len(n) < 0.1) n = reject(alongBarInside(guest, pH), barDir(host));
  if (len(n) < 0.1) n = reject([1, 0, 0], barDir(host));
  return normalize(n);
}

/** Distinct inner-corner sides around a joint (top/bottom of a rail, not one shared pose). */
function guestSideNormals(guest: ProfileBar, host: ProfileBar): Vec3[] {
  const dG = barDir(guest);
  const dH = barDir(host);
  const out: Vec3[] = [];
  const push = (raw: Vec3) => {
    const n = normalize(reject(raw, dG));
    if (len(n) < 0.5) return;
    if (out.some((s) => dot(s, n) > 0.85)) return;
    out.push(n);
  };
  push([0, 1, 0]);
  push([0, -1, 0]);
  push(dH);
  push(scale(dH, -1));
  return out;
}

function sidePoses(
  guest: ProfileBar,
  host: ProfileBar,
  guestFace: Vec3,
  hostFace: Vec3,
  jointPos: Vec3,
  series: Series,
): { band: { position: Vec3; axes: Vec3[] }; slot: { position: Vec3; axes: Vec3[] }; pickPoints: Vec3[] } {
  const S = seriesSize(series);
  const pG = closestPointOnBar(guest, jointPos);
  const pH = closestPointOnBar(host, jointPos);
  const floor = slotMetrics(series).floorFromCenter;
  const alongG = alongBarInside(guest, pG);
  const slotOrigin = slotFloorOrigin(pG, pH, guestFace, hostFace, floor);
  const bandOrigin = slotFloorOrigin(pG, pH, guestFace, hostFace, S / 2 + 1.2);
  const axes: Vec3[] = [alongG, guestFace];
  const along = S * 1.15;
  return {
    band: { position: bandOrigin, axes },
    slot: { position: slotOrigin, axes: [alongBarInside(guest, slotOrigin), guestFace] },
    pickPoints: [
      bandOrigin,
      add(bandOrigin, scale(alongG, along / 2)),
      add(bandOrigin, scale(guestFace, along / 2)),
    ],
  };
}

export function findContactSites(bars: ProfileBar[], connectors: Connector[]): ContactSite[] {
  const joints = findRichJoints(bars);
  const out: ContactSite[] = [];
  const seen = new Set<string>();
  for (const joint of joints) {
    if (joint.kind !== "L" && joint.kind !== "T") continue;
    const pair = guestAndHost(joint, bars);
    if (!pair) continue;
    const { guest, host } = pair;
    if (!isPerpendicular(barDir(guest), barDir(host))) continue;
    const pG = closestPointOnBar(guest, joint.position);
    const pH = closestPointOnBar(host, joint.position);
    if (dist(pG, pH) > seriesSize(joint.series) * 1.25) continue;
    const hostFace = hostFaceTowardGuest(host, guest, joint.position);
    for (const guestFace of guestSideNormals(guest, host)) {
      if (Math.abs(dot(guestFace, hostFace)) > 0.5) continue;
      const poses = sidePoses(guest, host, guestFace, hostFace, joint.position, joint.series);
      const key = `${Math.round(poses.slot.position[0] / 4)}:${Math.round(poses.slot.position[1] / 4)}:${Math.round(
        poses.slot.position[2] / 4,
      )}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        id: `cband-${key}`,
        joint,
        occupied: false,
        connectorId: null,
        position: poses.band.position,
        axes: poses.band.axes,
        series: joint.series,
        slotPosition: poses.slot.position,
        slotAxes: poses.slot.axes,
        pickPoints: poses.pickPoints,
      });
    }
  }

  for (const c of connectors) {
    if (c.type !== "inner-corner" && c.type !== "outer-corner") continue;
    let best: ContactSite | null = null;
    let bestD = seriesSize(c.series) * 0.55;
    for (const site of out) {
      if (site.occupied) continue;
      const d = dist(c.position, site.slotPosition);
      if (d < bestD) {
        bestD = d;
        best = site;
      }
    }
    if (best) {
      best.occupied = true;
      best.connectorId = c.id;
    }
  }
  return out;
}

export function nearestRichJoint(joints: RichJoint[], point: Vec3, maxDist = 55): RichJoint | null {
  let best: RichJoint | null = null;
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

export function connectorFits(kind: ConnectorKind, joint: RichJoint): boolean {
  if (kind === "inner-corner" || kind === "outer-corner") {
    return joint.kind === "L" || joint.kind === "T" || joint.kind === "3way";
  }
  if (kind === "end-2way") return joint.kind === "L";
  if (kind === "end-3way") return joint.kind === "3way";
  return false;
}

export function mismatchMessage(kind: ConnectorKind, joint: RichJoint | null): string {
  const name = CONNECTOR_LABEL[kind];
  if (!joint) return `此面不能放置${name}。請點兩支垂直相交的接點。`;
  if (kind === "end-3way" && joint.kind !== "3way") {
    return `此面不能放置三通端面（需要三支型材的端面接頭，現為 ${joint.kind === "L" ? "兩支 L 形" : "T 形"} 接點）。`;
  }
  if (kind === "end-2way" && joint.kind !== "L") {
    return "此面不能放置雙通端面（需要兩支型材的 L 形端面接頭）。";
  }
  return `此面不能放置${name}。`;
}

function inwardFromMember(bar: ProfileBar, member: JointMember): Vec3 {
  return member.atStart ? barDir(bar) : scale(barDir(bar), -1);
}

function alongBarInside(bar: ProfileBar, origin: Vec3): Vec3 {
  const d = barDir(bar);
  return dot(sub(barMid(bar), origin), d) >= 0 ? d : scale(d, -1);
}

/**
 * Outward normal of the T-slot face on `bar` that looks toward the other
 * member's body (the inner 90°), so the plate sits 固定在中間 of both slots.
 */
function slotFaceNormal(bar: ProfileBar, other: ProfileBar, jointPos: Vec3): Vec3 {
  const d = barDir(bar);
  const p = closestPointOnBar(bar, jointPos);
  let n = reject(sub(barMid(other), p), d);
  if (len(n) < 1) n = reject(sub(closestPointOnBar(other, jointPos), p), d);
  if (len(n) < 0.1) n = reject([0, 1, 0], d);
  if (len(n) < 0.1) n = reject([1, 0, 0], d);
  return normalize(n);
}

function slotFloorOrigin(alongA: Vec3, alongB: Vec3, nA: Vec3, nB: Vec3, floor: number): Vec3 {
  const origin: Vec3 = [0, 0, 0];
  for (const i of [0, 1, 2] as const) {
    const aFace = Math.abs(nA[i]) > 0.75;
    const bFace = Math.abs(nB[i]) > 0.75;
    if (aFace) origin[i] = alongA[i] + nA[i] * floor;
    else if (bFace) origin[i] = alongB[i] + nB[i] * floor;
    else origin[i] = (alongA[i] + alongB[i]) / 2;
  }
  return origin;
}

function innerSlotPose(
  joint: RichJoint,
  bars: ProfileBar[],
): { position: Vec3; axes: Vec3[] } {
  const mA = joint.members[0];
  const mB = joint.members[1] ?? joint.members[0];
  const barA = bars.find((b) => b.id === mA.barId);
  const barB = bars.find((b) => b.id === mB.barId);
  if (!barA || !barB) {
    return { position: joint.position, axes: joint.axes.slice(0, 2) };
  }

  const floor = slotMetrics(joint.series).floorFromCenter;
  const alongA = closestPointOnBar(barA, joint.position);
  const alongB = closestPointOnBar(barB, joint.position);
  const nA = slotFaceNormal(barA, barB, joint.position);
  let nB = slotFaceNormal(barB, barA, joint.position);

  // If both normals ended up parallel (T-joint end-on), take ± the other bar dir.
  if (Math.abs(dot(nA, nB)) > 0.85) {
    nB = alongBarInside(barA, alongB);
    nB = reject(nB, barDir(barB));
    nB = normalize(nB);
  }

  const origin = slotFloorOrigin(alongA, alongB, nA, nB, floor);

  // Leg along bar A, thickness along nA (into A's slot toward B) so the L
  // sits on both inner slot floors, centred on the slot, not on an outer face.
  const ax0 = alongBarInside(barA, origin);
  const ax1 = Math.abs(dot(nA, ax0)) > 0.7 ? alongBarInside(barB, origin) : nA;
  return { position: origin, axes: [ax0, ax1] };
}

export function connectorPose(
  kind: ConnectorKind,
  joint: RichJoint,
  bars: ProfileBar[],
): { position: Vec3; axes: Vec3[] } {
  const S = seriesSize(joint.series);
  const members = joint.members.filter((m) => (kind.startsWith("end") ? m.isEnd : true)).slice(0, 3);
  const axes: Vec3[] = [];
  for (const m of members) {
    const bar = bars.find((b) => b.id === m.barId);
    if (!bar) continue;
    axes.push(inwardFromMember(bar, m));
  }
  while (axes.length < 2) axes.push(joint.axes[axes.length] ?? [1, 0, 0]);

  if (kind === "inner-corner") {
    return innerSlotPose(joint, bars);
  }

  if (kind === "outer-corner") {
    const a = axes[0];
    const b = axes[1];
    const inset = S * 0.22;
    const position = add(joint.position, scale(add(a, b), -inset));
    return { position, axes: [scale(a, -1), scale(b, -1)] };
  }

  return { position: joint.position, axes };
}

export function trimBarForEnd(bar: ProfileBar, jointPos: Vec3, size: number): ProfileBar | null {
  const dStart = dist(bar.start, jointPos);
  const dEnd = dist(bar.end, jointPos);
  const dir = barDir(bar);
  const lim = endEps(bar.series) + 8;
  if (dStart <= dEnd && dStart < lim) {
    const start = add(bar.start, scale(dir, size));
    if (dist(start, bar.end) < 2) return null;
    return { ...bar, start };
  }
  if (dEnd < lim) {
    const end = add(bar.end, scale(dir, -size));
    if (dist(bar.start, end) < 2) return null;
    return { ...bar, end };
  }
  return bar;
}

export function placeConnectorAtJoint(
  kind: ConnectorKind,
  joint: RichJoint,
  bars: ProfileBar[],
  finish: Finish,
  existing: Entity[],
): { ok: true; connector: Connector; entities: Entity[] } | { ok: false; error: string } {
  if (!connectorFits(kind, joint)) {
    return { ok: false, error: mismatchMessage(kind, joint) };
  }
  const pose = connectorPose(kind, joint, bars);
  const connector = makeConnector(joint.series, finish, pose.position, pose.axes, kind);

  let next = existing.filter((e) => {
    if (e.kind !== "connector") return true;
    return dist(e.position, pose.position) > 8;
  });

  if (kind === "end-2way" || kind === "end-3way") {
    const size = seriesSize(joint.series);
    const ids = new Set(joint.members.filter((m) => m.isEnd).map((m) => m.barId));
    const trimmed: Entity[] = [];
    for (const e of next) {
      if (e.kind !== "profile" || !ids.has(e.id)) {
        trimmed.push(e);
        continue;
      }
      const t = trimBarForEnd(e, joint.position, size);
      if (!t) return { ok: false, error: "型材過短，無法再讓出端面連接件的位置。" };
      trimmed.push(t);
    }
    next = trimmed;
  }

  return { ok: true, connector, entities: [...next, connector] };
}

export function placeConnectorAtSite(
  kind: ConnectorKind,
  site: ContactSite,
  bars: ProfileBar[],
  finish: Finish,
  existing: Entity[],
): { ok: true; connector: Connector; entities: Entity[] } | { ok: false; error: string } {
  if (kind === "end-2way" || kind === "end-3way") {
    return placeConnectorAtJoint(kind, site.joint, bars, finish, existing);
  }
  if (!connectorFits(kind, site.joint)) {
    return { ok: false, error: mismatchMessage(kind, site.joint) };
  }
  const pose =
    kind === "inner-corner"
      ? { position: site.slotPosition, axes: site.slotAxes }
      : connectorPose(kind, site.joint, bars);
  const connector = makeConnector(site.series, finish, pose.position, pose.axes, kind);
  const next = existing.filter((e) => {
    if (e.kind !== "connector") return true;
    return dist(e.position, pose.position) > 8;
  });
  return { ok: true, connector, entities: [...next, connector] };
}

export function autoInnerConnectors(
  newBarIds: string[],
  entities: Entity[],
  finish: Finish,
): Connector[] {
  const bars = entities.filter((e): e is ProfileBar => e.kind === "profile");
  const joints = findRichJoints(bars);
  const idSet = new Set(newBarIds);
  const existing = entities.filter((e): e is Connector => e.kind === "connector");
  const out: Connector[] = [];

  for (const joint of joints) {
    if (joint.kind !== "L" && joint.kind !== "T") continue;
    if (!joint.members.some((m) => idSet.has(m.barId))) continue;
    const pose = connectorPose("inner-corner", joint, bars);
    const taken = (c: { position: Vec3 }) => dist(c.position, pose.position) < 10;
    if (existing.some(taken) || out.some(taken)) continue;
    out.push(makeConnector(joint.series, finish, pose.position, pose.axes, "inner-corner"));
  }
  return out;
}

export function jointHint(kind: ConnectorKind, joint: RichJoint | null): "ok" | "bad" | "none" {
  if (!joint) return "none";
  return connectorFits(kind, joint) ? "ok" : "bad";
}

export function axisMajor(v: Vec3): 0 | 1 | 2 {
  return majorAxis(v);
}

export function memberCountLabel(joint: RichJoint): string {
  if (joint.kind === "3way") return "三通";
  if (joint.kind === "T") return "T 形";
  return "L 形";
}
