import type { Vec3 } from "./types";
import { barMid, snapAngle } from "./lib/geometry";
import { dist } from "./lib/math";
import {
  findJoints,
  makeConnector,
  makeMeasure,
  makePanel,
  nearestJoint,
  parseNumberList,
  placeAxisBar,
  placeBoxFrame,
  placeRectFrame,
  placeTwoPointBar,
} from "./lib/construction";
import { useAppStore } from "./store";

export function handleSceneClick(point: Vec3, hitId: string | null, additive: boolean): void {
  const s = useAppStore.getState();
  const { tool, params, series, finish } = s;

  if (hitId && tool !== "select") {
    const hit = s.entities.find((e) => e.id === hitId);
    if (hit?.kind === "profile") {
      const candidates = [hit.start, hit.end, barMid(hit)];
      let best = point;
      let bestD = 36;
      for (const c of candidates) {
        const d = dist(point, c);
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      point = best;
    }
  }

  if (tool === "select") {
    if (hitId) s.setSelected([hitId], additive);
    else if (!additive) s.clearSelected();
    return;
  }

  if (tool === "corner-cut") {
    s.setToast("角切割稍後推出，現階段請用斜角型材與單支長度組合。");
    return;
  }

  if (tool === "connector") {
    const bars = s.entities.filter((e) => e.kind === "profile");
    const joints = findJoints(bars);
    const joint = nearestJoint(joints, point, 55);
    if (!joint) {
      s.setToast("靠近兩支垂直相交的型材接點再點一次。");
      return;
    }
    s.addEntities([makeConnector(joint.series, finish, joint.position, joint.axes)]);
    s.setToast("已放置內置角槽");
    return;
  }

  if (tool === "length") {
    if (params.lengthMode === "axis") {
      const bar = placeAxisBar({
        series,
        finish,
        origin: point,
        axis: params.axis,
        length: params.length,
        outer: params.outerAlign,
        negative: params.negative,
      });
      s.addEntities([bar]);
      return;
    }
    if (!s.draft || s.draft.tool !== "length" || !s.draft.start) {
      s.setDraft({ tool: "length", start: point });
      return;
    }
    const bar = placeTwoPointBar({ series, finish, start: s.draft.start, end: point });
    s.setDraft(null);
    if (bar) s.addEntities([bar]);
    return;
  }

  if (tool === "frame") {
    const bars = placeRectFrame({
      series,
      finish,
      origin: point,
      width: params.frameW,
      height: params.frameH,
      plane: params.framePlane,
    });
    s.addEntities(bars);
    return;
  }

  if (tool === "box") {
    const extraColXs = parseNumberList(params.extraCols);
    const extraRails = parseNumberList(params.extraRails);
    const list = placeBoxFrame({
      series,
      finish,
      origin: point,
      width: params.boxW,
      height: params.boxH,
      depth: params.boxD,
      extraColXs,
      railBottoms: extraRails,
      feetHeight: params.feetHeight,
    });
    s.addEntities(list);
    return;
  }

  if (tool === "free") {
    const draft = s.draft?.tool === "free" ? s.draft : { tool: "free" as const, points: [] as Vec3[] };
    const points = [...draft.points, point];
    if (points.length >= 2) {
      const bar = placeTwoPointBar({
        series,
        finish,
        start: points[points.length - 2],
        end: points[points.length - 1],
      });
      if (bar) s.addEntities([bar]);
    }
    s.setDraft({ tool: "free", points });
    return;
  }

  if (tool === "angle") {
    if (!s.draft || s.draft.tool !== "angle" || !s.draft.start) {
      s.setDraft({ tool: "angle", start: point });
      return;
    }
    const end = snapAngle(s.draft.start, point, params.angleStep);
    const bar = placeTwoPointBar({ series, finish, start: s.draft.start, end });
    s.setDraft(null);
    if (bar) s.addEntities([bar]);
    return;
  }

  if (tool === "panel") {
    if (params.panelMode === "size") {
      const min: Vec3 = [point[0], point[1] + params.panelT, point[2]];
      const max: Vec3 = [point[0] + params.panelW, point[1] + params.panelT, point[2] + params.panelD];
      s.addEntities([
        makePanel({
          material: params.panelMaterial,
          thickness: params.panelT,
          min,
          max,
          notches: params.panelNotches,
        }),
      ]);
      return;
    }
    if (!s.draft || s.draft.tool !== "panel" || !s.draft.start) {
      s.setDraft({ tool: "panel", start: point });
      return;
    }
    const a = s.draft.start;
    const y = Math.max(a[1], point[1]) + (Math.abs(a[1] - point[1]) < 1 ? params.panelT : 0);
    s.setDraft(null);
    s.addEntities([
      makePanel({
        material: params.panelMaterial,
        thickness: params.panelT,
        min: [a[0], y, a[2]],
        max: [point[0], y, point[2]],
        notches: params.panelNotches,
      }),
    ]);
    return;
  }

  if (tool === "measure") {
    if (!s.draft || s.draft.tool !== "measure" || !s.draft.start) {
      s.setDraft({ tool: "measure", start: point });
      return;
    }
    s.addEntities([makeMeasure(s.draft.start, point)]);
    s.setDraft(null);
  }
}

export function finishFreeDraw(): void {
  const s = useAppStore.getState();
  if (s.draft?.tool === "free") s.setDraft(null);
}

export function placeBoxAtOrigin(): void {
  handleSceneClick([0, 0, 0], null, false);
}
