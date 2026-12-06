import * as THREE from "three";
import { faceColor, type ProfileFace } from "../lib/align";
import { useAppStore } from "../store";

export function SnapPlanes() {
  const hoverFace = useAppStore((s) => s.hoverFace);
  const hover = useAppStore((s) => s.hoverPoint);
  const tool = useAppStore((s) => s.tool);

  if (!hover || !hoverFace || (tool !== "length" && tool !== "free")) return null;

  return (
    <group>
      <FacePlane
        key={`${hoverFace.barId}-${hoverFace.origin.join(",")}`}
        face={hoverFace}
        index={0}
        highlight
      />
    </group>
  );
}

function FacePlane({ face, index, highlight }: { face: ProfileFace; index: number; highlight: boolean }) {
  const n = new THREE.Vector3(...face.normal).normalize();
  const u = new THREE.Vector3(...face.u);
  const v = new THREE.Vector3().crossVectors(n, u);
  if (v.lengthSq() < 1e-8) v.crossVectors(n, new THREE.Vector3(...face.v));
  v.normalize();
  const u2 = new THREE.Vector3().crossVectors(v, n).normalize();
  const quat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(u2, v, n));
  const w = Math.max(28, face.halfU * 2);
  const h = Math.max(seriesSizeSafe(face), face.halfV * 2);
  const pos = new THREE.Vector3(...face.origin).addScaledVector(n, 0.7);
  return (
    <mesh position={pos} quaternion={quat}>
      <planeGeometry args={[w, h]} />
      <meshBasicMaterial
        color={faceColor(face, index)}
        transparent
        opacity={highlight ? 0.42 : 0.16}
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
