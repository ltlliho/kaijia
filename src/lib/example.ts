import type { Entity } from "../types";
import { connectorPose, findRichJoints, nearestRichJoint } from "./connectors";
import { makeBar, makeConnector, makeFoot, makePanel } from "./construction";
import { seriesSize } from "./geometry";

/**
 * A comparable open cabinet: 1250 × 1800 × 400 mm, six 4040 posts,
 * stepped shelves, and a wall-switch bay on the upper right.
 * Dimensions follow Harry's draft; this is original geometry, not a vendor file.
 */
export function buildOpenCabinetExample(): { name: string; entities: Entity[] } {
  const series = "4040" as const;
  const finish = "natural" as const;
  const S = seriesSize(series);
  const W = 1250;
  const H = 1800;
  const D = 400;
  const feetH = 40;
  const cols = [0, 560, 1210];
  const zFaces = [0, D - S];
  const entities: Entity[] = [];

  const post = (lx: number, lz: number) => {
    const x = lx + S / 2;
    const z = lz + S / 2;
    entities.push(makeBar(series, finish, [x, feetH, z], [x, H, z]));
    entities.push(makeFoot(series, [x, feetH / 2, z], feetH));
  };

  for (const lx of cols) {
    for (const lz of zFaces) post(lx, lz);
  }

  const xRail = (yBottom: number, x0: number, x1: number, lz: number) => {
    const y = yBottom + S / 2;
    const z = lz + S / 2;
    const a = x0 + S;
    const b = x1;
    if (b - a > 2) entities.push(makeBar(series, finish, [a, y, z], [b, y, z]));
  };

  const zRail = (yBottom: number, lx: number) => {
    const y = yBottom + S / 2;
    const x = lx + S / 2;
    entities.push(makeBar(series, finish, [x, y, S], [x, y, D - S]));
  };

  const fullX = (y: number, left = true, right = true) => {
    for (const lz of zFaces) {
      if (left) xRail(y, cols[0], cols[1], lz);
      if (right) xRail(y, cols[1], cols[2], lz);
    }
  };

  const fullZ = (y: number, which: number[] = cols) => {
    for (const lx of which) zRail(y, lx);
  };

  // Bottom, lower shelves, mid, top — matching the elevation labels.
  for (const y of [40, 400, 800]) {
    fullX(y, true, y !== 800);
    fullZ(y, y === 800 ? [cols[0], cols[1]] : cols);
  }
  fullX(1300, true, true);
  fullZ(1300, cols);
  fullX(1760, true, true);
  fullZ(1760, cols);

  // Switch / cubby rail at 1450 on the right bay only.
  fullX(1450, false, true);
  fullZ(1450, [cols[1], cols[2]]);

  // Short hanger posts for the upper-right cubby (between 1450 and 1760).
  const hangX = 910;
  for (const lz of zFaces) {
    const x = hangX + S / 2;
    const z = lz + S / 2;
    entities.push(makeBar(series, finish, [x, 1450, z], [x, 1760, z]));
  }

  const shelf = (x0: number, x1: number, yTop: number, notches = true) => {
    entities.push(
      makePanel({
        material: "wood",
        thickness: 18,
        min: [x0, yTop, 0],
        max: [x1, yTop, D],
        notches,
      }),
    );
  };

  // Boards sit on top of the 40 mm rails.
  shelf(0, 600, 400 + S + 18);
  shelf(600, 1250, 400 + S + 18);
  shelf(0, 600, 800 + S + 18);
  shelf(0, 600, 1300 + S + 18);
  shelf(600, 1250, 1300 + S + 18);
  shelf(910, 1250, 1450 + S + 18);

  // A handful of 內置角槽 at the outer box corners, seated in both T-slots.
  const bars = entities.filter((e): e is Extract<Entity, { kind: "profile" }> => e.kind === "profile");
  const joints = findRichJoints(bars);
  const corners: Vec3[] = [
    [S, 40 + S, S],
    [W - S, 40 + S, S],
    [S, 40 + S, D - S],
    [W - S, 40 + S, D - S],
    [S, H - S, S],
    [W - S, H - S, S],
    [S, H - S, D - S],
    [W - S, H - S, D - S],
  ];
  for (const p of corners) {
    const joint = nearestRichJoint(joints, p, 90);
    if (!joint) continue;
    const pose = connectorPose("inner-corner", joint, bars);
    entities.push(makeConnector(series, finish, pose.position, pose.axes, "inner-corner"));
  }

  return { name: "開放鋁櫃 初稿", entities };
}

type Vec3 = [number, number, number];
