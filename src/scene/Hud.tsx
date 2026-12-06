import { useFrame, useThree } from "@react-three/fiber";
import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import * as THREE from "three";
import { applyReferenceEdit, collectSceneDims, type DimEdit } from "../lib/dimensions";
import { entityAnchor } from "../lib/align";
import { add, dist, mid } from "../lib/math";
import { useAppStore } from "../store";
import type { Vec3 } from "../types";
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
  const hoverFace = useAppStore((s) => s.hoverFace);
  const params = useAppStore((s) => s.params);

  const specs = useMemo(
    () =>
      collectSceneDims({
        entities,
        selectedIds,
        tool,
        draft,
        hover,
        hoverFace,
        axis: params.axis,
        negative: params.negative,
        length: params.length,
        lengthMode: params.lengthMode,
      }),
    [entities, selectedIds, tool, draft, hover, hoverFace, params],
  );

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
      items.push({ id: spec.id, x: at.x, y: at.y, text: spec.label, kind: "dim", edit: spec.edit });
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
  const [editing, setEditing] = useState<{ id: string; value: string; edit: DimEdit } | null>(null);

  const commitEdit = (raw: string, edit: DimEdit) => {
    const n = Number(String(raw).replace(/[^\d.-]/g, ""));
    setEditing(null);
    if (!Number.isFinite(n) || n <= 0) return;
    const s = useAppStore.getState();
    s.commit(applyReferenceEdit(s.entities, edit, n));
  };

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
        if (item.kind === "dim" && item.edit && editing?.id === item.id) {
          return (
            <input
              key={item.id}
              className="dim-tag dim-edit"
              style={{ left: item.x, top: item.y }}
              value={editing.value}
              autoFocus
              onChange={(e) => setEditing({ ...editing, value: e.target.value })}
              onBlur={() => commitEdit(editing.value, editing.edit)}
              onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitEdit(editing.value, editing.edit);
                }
                if (e.key === "Escape") setEditing(null);
              }}
            />
          );
        }
        const editable = item.kind === "dim" && !!item.edit;
        const cls = item.kind === "offset" ? "dim-tag offset-tag" : editable ? "dim-tag dim-editable" : "dim-tag";
        const style = { left: item.x, top: item.y };
        if (!editable) {
          return (
            <div key={item.id} className={cls} style={style}>
              {item.text}
            </div>
          );
        }
        return (
          <button
            type="button"
            key={item.id}
            className={cls}
            style={style}
            title="點擊以編輯此參考數據"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
            }}
            onClick={(e) => {
              e.stopPropagation();
              e.preventDefault();
              if (!item.edit) return;
              setEditing({ id: item.id, value: item.text.replace(/\s*mm\s*$/i, ""), edit: item.edit });
            }}
          >
            {item.text}
          </button>
        );
      })}
    </div>
  );
}
