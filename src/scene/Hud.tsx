import { useFrame, useThree } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import type { DimSpec } from "../lib/dimensions";
import { heightDim, lengthDim, profileReferenceDims, segmentDims } from "../lib/dimensions";
import { entityAnchor } from "../lib/align";
import { add, dist, mid, scale } from "../lib/math";
import { useAppStore } from "../store";
import type { ProfileBar, Vec3 } from "../types";
import { useOverlay, type OverlayItem } from "./overlay";

export function HudProjector({
  dragOffset,
}: {
  dragOffset: number | null;
}) {
  const { camera, size } = useThree();
  const v = useRef(new THREE.Vector3());
  const last = useRef("");

  const entities = useAppStore((s) => s.entities);
  const selectedIds = useAppStore((s) => s.selectedIds);
  const tool = useAppStore((s) => s.tool);
  const draft = useAppStore((s) => s.draft);
  const hover = useAppStore((s) => s.hoverPoint);
  const params = useAppStore((s) => s.params);

  const specs = useMemo(() => {
    const out: DimSpec[] = [];
    const bars = entities.filter((e): e is ProfileBar => e.kind === "profile");
    const selected = new Set(selectedIds);

    for (const e of entities) {
      if (e.kind === "measure") {
        const d = lengthDim(`m-${e.id}`, e.start, e.end, 28);
        if (d) out.push(d);
      }
    }

    if (tool === "select" || tool === "measure") {
      for (const bar of bars) {
        if (!selected.has(bar.id)) continue;
        out.push(...profileReferenceDims(bar, bars));
      }
    }

    if (draft?.tool === "measure" && draft.start) {
      const b = hover ?? draft.start;
      out.push(...segmentDims("draft-measure", draft.start, b));
    }

    if (tool === "length" && params.lengthMode === "axis" && hover) {
      const dir: Vec3 = params.axis === "x" ? [1, 0, 0] : params.axis === "y" ? [0, 1, 0] : [0, 0, 1];
      const end = add(hover, scale(dir, params.length * (params.negative ? -1 : 1)));
      const L = lengthDim("place-L", hover, end, 36);
      if (L) out.push(L);
      const y = Math.min(hover[1], end[1]);
      const h = heightDim("place-H", hover[0], hover[2], y, 36);
      if (h) out.push(h);
    }

    if (tool === "length" && params.lengthMode === "points" && draft?.tool === "length" && draft.start && hover) {
      out.push(...segmentDims("place-pts", draft.start, hover));
    }

    if (tool === "free" && draft?.tool === "free" && draft.points.length > 0 && hover) {
      const lastPt = draft.points[draft.points.length - 1];
      out.push(...segmentDims("free", lastPt, hover));
    }

    return out;
  }, [entities, selectedIds, tool, draft, hover, params]);

  useFrame(() => {
    const items: OverlayItem[] = [];
    const project = (p: Vec3): { x: number; y: number } | null => {
      v.current.set(p[0], p[1], p[2]).project(camera);
      if (v.current.z > 1) return null;
      return {
        x: (v.current.x * 0.5 + 0.5) * size.width,
        y: (-v.current.y * 0.5 + 0.5) * size.height,
      };
    };

    for (const spec of specs) {
      const a = add(spec.a, spec.offset);
      const b = add(spec.b, spec.offset);
      if (dist(a, b) < 0.5) continue;
      const at = project(mid(a, b));
      if (!at) continue;
      items.push({ id: spec.id, x: at.x, y: at.y, text: spec.label, kind: "dim" });
    }

    if (tool === "select" && selectedIds.length > 0) {
      const picked = entities.filter((e) => selectedIds.includes(e.id));
      const anchors = picked.map(entityAnchor);
      const cx = anchors.reduce((s, p) => s + p[0], 0) / anchors.length;
      const cy = anchors.reduce((s, p) => s + p[1], 0) / anchors.length;
      const cz = anchors.reduce((s, p) => s + p[2], 0) / anchors.length;
      const at = project([cx, cy, cz]);
      if (at) {
        items.push({ id: "toolbar", x: at.x + 86, y: at.y - 52, text: "", kind: "toolbar" });
      }
    }

    if (dragOffset != null) {
      const picked = entities.filter((e) => selectedIds.includes(e.id));
      if (picked.length) {
        const p = entityAnchor(picked[0]);
        const at = project(p);
        if (at) {
          items.push({
            id: "offset",
            x: at.x,
            y: at.y + 22,
            text: `偏移 ${Math.abs(dragOffset).toFixed(1)} mm`,
            kind: "offset",
          });
        }
      }
    }

    const key = items.map((i) => `${i.id}:${Math.round(i.x)}:${Math.round(i.y)}:${i.text}`).join("|");
    if (key !== last.current) {
      last.current = key;
      useOverlay.getState().setItems(items);
    }
  });

  return null;
}

export function HudOverlay() {
  const items = useOverlay((s) => s.items);
  return (
    <div className="hud-layer" aria-hidden={false}>
      {items.map((item) => {
        if (item.kind === "toolbar") {
          return (
            <div
              key={item.id}
              className="sel-toolbar"
              style={{ left: item.x, top: item.y }}
            >
              <button type="button" onClick={() => useAppStore.getState().duplicateSelected()}>
                複製
              </button>
              <button type="button" className="danger" onClick={() => useAppStore.getState().removeSelected()}>
                刪除
              </button>
            </div>
          );
        }
        return (
          <div
            key={item.id}
            className={item.kind === "offset" ? "dim-tag offset-tag" : "dim-tag"}
            style={{ left: item.x, top: item.y }}
          >
            {item.text}
          </div>
        );
      })}
    </div>
  );
}

export function DrawFields() {
  const tool = useAppStore((s) => s.tool);
  const params = useAppStore((s) => s.params);
  const setParams = useAppStore((s) => s.setParams);
  const draft = useAppStore((s) => s.draft);
  const hover = useAppStore((s) => s.hoverPoint);

  if (tool !== "length" && tool !== "free") return null;

  let live: number | null = null;
  if (tool === "length" && params.lengthMode === "axis") live = params.length;
  if (tool === "length" && params.lengthMode === "points" && draft?.tool === "length" && draft.start && hover) {
    live = dist(draft.start, hover);
  }
  if (tool === "free" && draft?.tool === "free" && draft.points.length > 0 && hover) {
    live = dist(draft.points[draft.points.length - 1], hover);
  }

  return (
    <div className="draw-fields">
      <label>
        長度
        <input
          id="kaijia-field-length"
          type="number"
          step={0.1}
          min={1}
          value={params.length}
          onChange={(e) => setParams({ length: Number(e.target.value) || 0 })}
        />
        mm
      </label>
      <label>
        標高
        <input
          id="kaijia-field-height"
          type="number"
          step={0.1}
          min={0}
          value={params.workHeight}
          onChange={(e) => setParams({ workHeight: Number(e.target.value) || 0 })}
        />
        mm
      </label>
      {live != null && <span className="live-len">目前 {live.toFixed(1)} mm</span>}
      <span className="hint-inline">Tab 切換欄位</span>
    </div>
  );
}
