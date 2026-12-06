import { Line } from "@react-three/drei";
import { useMemo } from "react";
import { collectSceneDims, type DimSpec } from "../lib/dimensions";
import { add, dist, normalize, scale, sub } from "../lib/math";
import { useAppStore } from "../store";
import type { Vec3 } from "../types";

const INK = "#1C1B18";

export function SceneDimensions() {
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

  return (
    <group>
      {specs.map((d) => (
        <DimensionMark
          key={`${d.id}:${d.a.join(",")}:${d.b.join(",")}:${d.label}`}
          spec={d}
        />
      ))}
    </group>
  );
}

function DimensionMark({ spec }: { spec: DimSpec }) {
  const a = add(spec.a, spec.offset);
  const b = add(spec.b, spec.offset);
  if (dist(a, b) < 0.5) return null;
  const tick = scale(spec.offset, 0.22);
  return (
    <group>
      <DimStroke a={spec.a} b={a} dashed={spec.dashed} />
      <DimStroke a={spec.b} b={b} dashed={spec.dashed} />
      <DimStroke a={a} b={b} dashed={spec.dashed} />
      <Line points={[add(a, tick), sub(a, tick)]} color={INK} lineWidth={1.2} depthTest={false} />
      <Line points={[add(b, tick), sub(b, tick)]} color={INK} lineWidth={1.2} depthTest={false} />
    </group>
  );
}

function DimStroke({ a, b, dashed }: { a: Vec3; b: Vec3; dashed?: boolean }) {
  if (!dashed) {
    return <Line points={[a, b]} color={INK} lineWidth={1.35} depthTest={false} />;
  }
  const n = dist(a, b);
  if (n < 1) return null;
  const dir = normalize(sub(b, a));
  const dash = 10;
  const gap = 8;
  const segs: [Vec3, Vec3][] = [];
  let t = 0;
  while (t < n) {
    const t2 = Math.min(n, t + dash);
    segs.push([add(a, scale(dir, t)), add(a, scale(dir, t2))]);
    t += dash + gap;
  }
  return (
    <>
      {segs.map((s, i) => (
        <Line key={i} points={s} color={INK} lineWidth={1.25} depthTest={false} />
      ))}
    </>
  );
}
