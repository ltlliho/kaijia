import { useMemo } from "react";
import * as THREE from "three";
import { findContactSites, type ContactSite } from "../lib/connectors";
import { seriesSize } from "../lib/geometry";
import { useAppStore } from "../store";
import type { Connector, ProfileBar, Vec3 } from "../types";

function bandQuaternion(axes: Vec3[]): THREE.Quaternion {
  const a = new THREE.Vector3(...(axes[0] ?? [1, 0, 0])).normalize();
  const b = new THREE.Vector3(...(axes[1] ?? [0, 1, 0])).normalize();
  const c = new THREE.Vector3().crossVectors(a, b);
  if (c.lengthSq() < 0.2) c.set(0, 0, 1);
  else c.normalize();
  const b2 = new THREE.Vector3().crossVectors(c, a).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(a, b2, c));
}

export function ContactBands() {
  const tool = useAppStore((s) => s.tool);
  const entities = useAppStore((s) => s.entities);
  const sites = useMemo(() => {
    const bars = entities.filter((e): e is ProfileBar => e.kind === "profile");
    const connectors = entities.filter((e): e is Connector => e.kind === "connector");
    return findContactSites(bars, connectors);
  }, [entities]);

  if (tool !== "connector") return null;

  return (
    <group>
      {sites.map((site) => (
        <ContactBandMesh key={site.id} site={site} />
      ))}
    </group>
  );
}

function ContactBandMesh({ site }: { site: ContactSite }) {
  const S = seriesSize(site.series);
  const t = Math.max(7, S * 0.2);
  const along = S * 1.15;
  const wrap = S * 0.95;
  const color = site.occupied ? "#3A5FDB" : "#E08A2A";
  const quat = useMemo(() => bandQuaternion(site.axes), [site.axes]);
  const opacity = site.occupied ? 0.58 : 0.5;

  return (
    <group position={site.position} quaternion={quat} renderOrder={20}>
      <mesh position={[along / 2, t / 2, wrap / 2]} renderOrder={20}>
        <boxGeometry args={[along, t, wrap]} />
        <meshBasicMaterial color={color} transparent opacity={opacity} depthTest={false} depthWrite={false} />
      </mesh>
      <mesh position={[t / 2, along / 2, wrap / 2]} renderOrder={20}>
        <boxGeometry args={[t, along, wrap]} />
        <meshBasicMaterial color={color} transparent opacity={opacity} depthTest={false} depthWrite={false} />
      </mesh>
    </group>
  );
}
