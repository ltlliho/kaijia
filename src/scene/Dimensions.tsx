import { Line } from "@react-three/drei";
import { useMemo } from "react";
import { collectSceneDims, type DimSpec } from "../lib/dimensions";
import { add, dist, scale, sub } from "../lib/math";
import { useAppStore } from "../store";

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
        <DimensionMark key={d.id} spec={d} />
      ))}
    </group>
  );
}

function DimensionMark({ spec }: { spec: DimSpec }) {
  const a = add(spec.a, spec.offset);
  const b = add(spec.b, spec.offset);
  if (dist(a, b) < 0.5) return null;
  const tick = scale(spec.offset, 0.22);
  const dash = spec.dashed
    ? { dashed: true as const, dashSize: 10, gapSize: 8 }
    : {};
  return (
    <group>
      <Line points={[spec.a, a]} color={INK} lineWidth={1} {...dash} />
      <Line points={[spec.b, b]} color={INK} lineWidth={1} {...dash} />
      <Line points={[a, b]} color={INK} lineWidth={1.15} {...dash} />
      <Line points={[add(a, tick), sub(a, tick)]} color={INK} lineWidth={1} />
      <Line points={[add(b, tick), sub(b, tick)]} color={INK} lineWidth={1} />
    </group>
  );
}
