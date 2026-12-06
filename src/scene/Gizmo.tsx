import { useThree } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { centroidOf, entityAnchor, snapMoveDelta, translateEntityDelta } from "../lib/align";
import { useAppStore } from "../store";
import type { Entity, ProfileBar, Vec3 } from "../types";

const AXES: { axis: 0 | 1 | 2; color: string; dir: Vec3; rot: [number, number, number] }[] = [
  { axis: 0, color: "#C45C5C", dir: [1, 0, 0], rot: [0, 0, -Math.PI / 2] },
  { axis: 1, color: "#3F6F5B", dir: [0, 1, 0], rot: [0, 0, 0] },
  { axis: 2, color: "#4A6FA5", dir: [0, 0, 1], rot: [Math.PI / 2, 0, 0] },
];

export function MoveGizmo({
  onOffset,
}: {
  onOffset: (n: number | null) => void;
}) {
  const selectedIds = useAppStore((s) => s.selectedIds);
  const entities = useAppStore((s) => s.entities);
  const tool = useAppStore((s) => s.tool);
  const { camera, gl, raycaster, controls } = useThree();
  const drag = useRef<{
    axis: 0 | 1 | 2;
    snapshot: Entity[];
  } | null>(null);

  const picked = useMemo(
    () => entities.filter((e) => selectedIds.includes(e.id)),
    [entities, selectedIds],
  );
  const center = useMemo(() => centroidOf(picked.map(entityAnchor)), [picked]);

  if (tool !== "select" || picked.length === 0) return null;

  const startDrag = (axis: 0 | 1 | 2, ev: { stopPropagation: () => void; nativeEvent: PointerEvent }) => {
    ev.stopPropagation();
    const snap = useAppStore.getState().entities;
    const ids = useAppStore.getState().selectedIds;
    useAppStore.getState().beginEdit();
    useAppStore.getState().setGizmoActive(true);
    drag.current = { axis, snapshot: snap };
    onOffset(0);
    const orbit = controls as { enabled?: boolean } | undefined;
    if (orbit) orbit.enabled = false;
    const canvas = gl.domElement;
    const plane = new THREE.Plane();
    const n = new THREE.Vector3();
    camera.getWorldDirection(n);
    const axisDir = new THREE.Vector3(axis === 0 ? 1 : 0, axis === 1 ? 1 : 0, axis === 2 ? 1 : 0);
    const binorm = new THREE.Vector3().crossVectors(axisDir, n);
    if (binorm.lengthSq() < 1e-6) binorm.set(axis === 0 ? 0 : 1, axis === 0 ? 1 : 0, 0);
    const planeN = new THREE.Vector3().crossVectors(axisDir, binorm).normalize();
    plane.setFromNormalAndCoplanarPoint(planeN, new THREE.Vector3(...center));

    const hitPoint = (e: PointerEvent): Vec3 | null => {
      const rect = canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(ndc, camera);
      const out = new THREE.Vector3();
      if (!raycaster.ray.intersectPlane(plane, out)) return null;
      return [out.x, out.y, out.z];
    };

    const startPt = hitPoint(ev.nativeEvent) ?? center;

    const onMove = (e: PointerEvent) => {
      if (!drag.current) return;
      const p = hitPoint(e);
      if (!p) return;
      const raw: Vec3 = [0, 0, 0];
      raw[axis] = p[axis] - startPt[axis];
      const others = snap.filter((ent): ent is ProfileBar => ent.kind === "profile" && !ids.includes(ent.id));
      const moving = snap.filter((ent): ent is ProfileBar => ent.kind === "profile" && ids.includes(ent.id));
      const step = useAppStore.getState().params.snapStep;
      const d = snapMoveDelta(raw, axis, step, moving, others);
      const next = snap.map((ent) => (ids.includes(ent.id) ? translateEntityDelta(ent, d) : ent));
      useAppStore.getState().applyLive(next);
      onOffset(d[axis]);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      drag.current = null;
      if (orbit) orbit.enabled = true;
      useAppStore.getState().endEdit();
      useAppStore.getState().setGizmoActive(false);
      onOffset(null);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  return (
    <group position={center} renderOrder={12}>
      {AXES.map((a) => (
        <group key={a.axis} rotation={a.rot}>
          <mesh position={[0, 55, 0]} renderOrder={12}>
            <cylinderGeometry args={[6, 6, 90, 10]} />
            <meshBasicMaterial color={a.color} depthTest={false} />
          </mesh>
          <mesh position={[0, 108, 0]} renderOrder={12}>
            <coneGeometry args={[14, 28, 12]} />
            <meshBasicMaterial color={a.color} depthTest={false} />
          </mesh>
          <mesh
            position={[0, 60, 0]}
            renderOrder={13}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.stopPropagation();
              startDrag(a.axis, e);
            }}
          >
            <cylinderGeometry args={[22, 22, 130, 8]} />
            <meshBasicMaterial colorWrite={false} depthTest={false} depthWrite={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
