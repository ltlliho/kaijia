import type { ConnectorKind, Entity, Vec3 } from "./types";
import { CONNECTOR_LABEL } from "./types";
import { barMid, snapAngle } from "./lib/geometry";
import { dist } from "./lib/math";
import { negativeFromFace, snapEndToFace, snapToMatingFace } from "./lib/align";
import {
  autoInnerConnectors,
  findRichJoints,
  nearestRichJoint,
  placeConnectorAtJoint,
  type ContactSite,
} from "./lib/connectors";
import {
  findJoints,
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

function profileBars() {
  return useAppStore.getState().entities.filter((e) => e.kind === "profile");
}

function commitWithAutos(newIds: string[], added: Entity[]) {
  const s = useAppStore.getState();
  const after = [...s.entities, ...added];
  const autos = autoInnerConnectors(newIds, after, s.finish);
  s.addEntities([...added, ...autos]);
}

export function handleSceneClick(point: Vec3, hitId: string | null, additive: boolean): void {
  const s = useAppStore.getState();
  const { tool, params, series, finish } = s;

  if (
    hitId &&
    tool !== "select" &&
    tool !== "connector" &&
    tool !== "length" &&
    tool !== "free" &&
    tool !== "measure"
  ) {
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
    if (s.gizmoActive) return;
    if (hitId) s.setSelected([hitId], additive);
    else if (!additive) s.clearSelected();
    return;
  }

  if (tool === "corner-cut") {
    s.setToast("角切割稍後推出，現階段請用斜角型材與單支長度組合。");
    return;
  }

  if (tool === "connector") {
    const bars = profileBars();
    const joints = findRichJoints(bars);
    let target = point;
    if (hitId) {
      const hit = s.entities.find((e) => e.id === hitId);
      if (hit?.kind === "connector") target = hit.position;
    }
    let site = nearestRichJoint(joints, target, 96);
    if (hitId) {
      const onBar = joints.filter((j) => j.members.some((m) => m.barId === hitId));
      site = nearestRichJoint(onBar, target, 140) ?? site;
    }
    if (!site) {
      const legacy = nearestJoint(findJoints(bars), target, 80);
      if (!legacy) {
        s.setToast("此面不能放置該連接件。請點兩支垂直相交的接點。");
        return;
      }
      site = {
        position: legacy.position,
        series: legacy.series,
        kind: "L",
        members: [],
        axes: [...legacy.axes],
      };
    }
    const result = placeConnectorAtJoint(params.connectorKind, site, bars, finish, s.entities);
    if (!result.ok) {
      s.setToast(result.error);
      return;
    }
    s.replaceEntities(result.entities, [result.connector.id]);
    s.setToast(`已放置${site.series} ${labelKind(params.connectorKind)}`);
    return;
  }

  if (tool === "length") {
    const fromFace = !!s.hoverFace;
    if (params.lengthMode === "axis") {
      const negative = negativeFromFace(params.axis, s.hoverFace?.normal, params.negative);
      if (negative !== params.negative) s.setParams({ negative });
      const bar = placeAxisBar({
        series,
        finish,
        origin: point,
        axis: params.axis,
        length: params.length,
        outer: params.outerAlign,
        negative,
        prealigned: fromFace,
      });
      commitWithAutos([bar.id], [bar]);
      return;
    }
    if (!s.draft || s.draft.tool !== "length" || !s.draft.start) {
      s.setDraft({ tool: "length", start: point });
      return;
    }
    const endSnap = fromFace ? null : snapEndToFace(s.draft.start, point, series, profileBars(), params.outerAlign);
    const end = endSnap ? endSnap.start : point;
    const bar = placeTwoPointBar({ series, finish, start: s.draft.start, end });
    s.setDraft(null);
    if (bar) commitWithAutos([bar.id], [bar]);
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
    const barsNow = profileBars();
    let next = point;
    if (!s.hoverFace) {
      if (draft.points.length === 0) {
        const snap =
          snapToMatingFace(point, [1, 0, 0], series, barsNow, params.outerAlign) ??
          snapToMatingFace(point, [0, 0, 1], series, barsNow, params.outerAlign) ??
          snapToMatingFace(point, [0, 1, 0], series, barsNow, params.outerAlign);
        if (snap) next = snap.start;
      } else {
        const endSnap = snapEndToFace(draft.points[draft.points.length - 1], point, series, barsNow, params.outerAlign);
        if (endSnap) next = endSnap.start;
      }
    }
    const points = [...draft.points, next];
    if (points.length >= 2) {
      const bar = placeTwoPointBar({
        series,
        finish,
        start: points[points.length - 2],
        end: points[points.length - 1],
      });
      if (bar) commitWithAutos([bar.id], [bar]);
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
    if (bar) commitWithAutos([bar.id], [bar]);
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

export function handleContactSite(site: ContactSite): void {
  const s = useAppStore.getState();
  if (site.occupied && site.connectorId) {
    s.setSelected([site.connectorId]);
    s.setToast("已選取此連接件。可刪除或改放另一種。");
    return;
  }
  const bars = profileBars();
  const result = placeConnectorAtJoint(s.params.connectorKind, site.joint, bars, s.finish, s.entities);
  if (!result.ok) {
    s.setToast(result.error);
    return;
  }
  s.replaceEntities(result.entities, [result.connector.id]);
  s.setToast(`已放置${site.series} ${labelKind(s.params.connectorKind)}`);
}

export function finishFreeDraw(): void {
  const s = useAppStore.getState();
  if (s.draft?.tool === "free") s.setDraft(null);
}

export function placeBoxAtOrigin(): void {
  handleSceneClick([0, 0, 0], null, false);
}

function labelKind(kind: ConnectorKind): string {
  return CONNECTOR_LABEL[kind];
}
