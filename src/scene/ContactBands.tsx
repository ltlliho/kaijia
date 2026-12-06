import { useMemo } from "react";
import * as THREE from "three";
import { findContactSites, type ContactSite } from "../lib/connectors";
import { seriesSize } from "../lib/geometry";
import { useAppStore } from "../store";
import { handleContactSite } from "../tools";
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
  const t = Math.max(6, S * 0.18);
  const along = S * 1.12;
  const wrap = S + t * 0.35;
  const color = site.occupied ? "#3A5FDB" : "#E08A2A";
  const quat = useMemo(() => bandQuaternion(site.axes), [site.axes]);
  const pick = (ev: { stopPropagation: () => void; button?: number }) => {
    if (ev.button != null && ev.button !== 0) return;
    ev.stopPropagation();
    handleContactSite(site);
  };

  return (
    <group position={site.position} quaternion={quat} renderOrder={8}>
      <mesh
        position={[along / 2, t / 2, wrap / 2]}
        onPointerDown={pick}
        onClick={pick}
        renderOrder={8}
      >
        <boxGeometry args={[along, t, wrap]} />
        <meshBasicMaterial
          color={color}
          transparent
          opacity={site.occupied ? 0.5 : 0.46}
          depthWrite={false}
          depthTest
        />
      </mesh>
      <mesh
        position={[t / 2, along / 2, wrap / 2]}
        onPointerDown={pick}
        onClick={pick}
        renderOrder={8}
      >
        <boxGeometry args={[t, along, wrap]} />
        <meshBasicMaterial
          color={color}
          transparent
          opacity={site.occupied ? 0.5 : 0.46}
          depthWrite={false}
          depthTest
        />
      </mesh>
      <mesh position={[along * 0.35, along * 0.35, wrap / 2]} onPointerDown={pick} onClick={pick}>
        <boxGeometry args={[along * 0.9, along * 0.9, wrap + 8]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}
