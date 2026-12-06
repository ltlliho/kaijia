import { useMemo } from "react";
import * as THREE from "three";
import { collectFaces, faceColor, facesNear, snapToMatingFace, type ProfileFace } from "../lib/align";
import { alignedAxis } from "../lib/geometry";
import { scale } from "../lib/math";
import { useAppStore } from "../store";
import type { ProfileBar, Vec3 } from "../types";

export function SnapPlanes() {
  const hover = useAppStore((s) => s.hoverPoint);
  const tool = useAppStore((s) => s.tool);
  const params = useAppStore((s) => s.params);
  const entities = useAppStore((s) => s.entities);
  const series = useAppStore((s) => s.series);
  const draft = useAppStore((s) => s.draft);

  const bars = useMemo(
    () => entities.filter((e): e is ProfileBar => e.kind === "profile"),
    [entities],
  );

  const dir: Vec3 | null = useMemo(() => {
    if (tool === "length" && params.lengthMode === "axis") {
      const d = alignedAxis(params.axis);
      return params.negative ? scale(d, -1) : d;
    }
    if (tool === "length" && params.lengthMode === "points" && draft?.tool === "length" && draft.start && hover) {
      return [hover[0] - draft.start[0], hover[1] - draft.start[1], hover[2] - draft.start[2]];
    }
    if (tool === "free" && draft?.tool === "free" && draft.points.length > 0 && hover) {
      const last = draft.points[draft.points.length - 1];
      return [hover[0] - last[0], hover[1] - last[1], hover[2] - last[2]];
    }
    return null;
  }, [tool, params, draft, hover]);

  if (!hover || (tool !== "length" && tool !== "free")) return null;

  const faces = collectFaces(bars);
  const nearby = facesNear(faces, hover, 88);
  const mating =
    dir && Math.hypot(dir[0], dir[1], dir[2]) > 1
      ? snapToMatingFace(hover, dir, series, bars, params.outerAlign)
      : null;
  const show = mating ? mating.nearby : nearby.slice(0, 4);
  if (show.length === 0) return null;

  return (
    <group>
      {show.map((face, i) => (
        <FacePlane
          key={`${face.barId}-${i}-${face.origin.join(",")}`}
          face={face}
          index={i}
          highlight={!!mating && mating.face.barId === face.barId && mating.face.origin.join() === face.origin.join()}
        />
      ))}
    </group>
  );
}

function FacePlane({ face, index, highlight }: { face: ProfileFace; index: number; highlight: boolean }) {
  const quat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3(...face.normal),
  );
  const w = Math.max(28, face.halfU * 2);
  const h = Math.max(seriesSizeSafe(face), face.halfV * 2);
  return (
    <mesh position={face.origin} quaternion={quat}>
      <planeGeometry args={[w, h]} />
      <meshBasicMaterial
        color={faceColor(face, index)}
        transparent
        opacity={highlight ? 0.38 : 0.18}
        side={THREE.DoubleSide}
        depthWrite={false}
      />
    </mesh>
  );
}

function seriesSizeSafe(face: ProfileFace): number {
  if (face.series === "2020") return 20;
  if (face.series === "3030") return 30;
  return 40;
}
