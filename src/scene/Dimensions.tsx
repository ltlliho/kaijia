import { Html, Line } from "@react-three/drei";
import { useMemo } from "react";
import type { DimSpec } from "../lib/dimensions";
import { heightDim, lengthDim, profileReferenceDims, segmentDims } from "../lib/dimensions";
import type { Vec3 } from "../types";
import { add, dist, mid, scale, sub } from "../lib/math";
import { useAppStore } from "../store";
import type { ProfileBar } from "../types";

const INK = "#1C1B18";

export function SceneDimensions() {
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

    return out;
  }, [entities, selectedIds, tool, draft, hover, params]);

  return (
    <group>
      {specs.map((d) => (
        <DimensionMark key={d.id} spec={d} />
      ))}
    </group>
  );
}

function DimensionMark({ spec }: { spec: DimSpec }) {
  const a = add(spec.a, spec.offset);
  const b = add(spec.b, spec.offset);
  if (dist(a, b) < 0.5) return null;
  const labelAt = mid(a, b);
  const tick = scale(spec.offset, 0.22);
  return (
    <group>
      <Line points={[spec.a, a]} color={INK} lineWidth={1} />
      <Line points={[spec.b, b]} color={INK} lineWidth={1} />
      <Line points={[a, b]} color={INK} lineWidth={1.15} />
      <Line points={[add(a, tick), sub(a, tick)]} color={INK} lineWidth={1} />
      <Line points={[add(b, tick), sub(b, tick)]} color={INK} lineWidth={1} />
      <Html position={labelAt} center style={{ pointerEvents: "none" }} zIndexRange={[30, 0]}>
        <div className="dim-tag">{spec.label}</div>
      </Html>
    </group>
  );
}
