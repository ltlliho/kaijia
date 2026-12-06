import { Line } from "@react-three/drei";
import { useMemo } from "react";
import * as THREE from "three";
import {
  barLength,
  barMid,
  barQuaternion,
  endCubeGeometry,
  finishParams,
  innerSlotGeometry,
  lBracketGeometry,
  profileGeometry,
  seriesSize,
} from "../lib/geometry";
import { panelNotchPosts } from "../lib/construction";
import { useAppStore } from "../store";
import type { Connector, Entity, Foot, Measure, Panel, ProfileBar } from "../types";

const SELECT = "#3F6F5B";

export function EntityMeshes({
  onPick,
}: {
  onPick: (
    id: string,
    additive: boolean,
    point: [number, number, number],
    ev?: { nativeEvent: PointerEvent | MouseEvent },
  ) => void;
}) {
  const entities = useAppStore((s) => s.entities);
  const selected = useAppStore((s) => s.selectedIds);
  const sel = useMemo(() => new Set(selected), [selected]);

  return (
    <group>
      {entities.map((e) => {
        const picked = sel.has(e.id);
        if (e.kind === "profile") {
          return <ProfileMesh key={e.id} bar={e} selected={picked} onPick={onPick} />;
        }
        if (e.kind === "connector") {
          return <ConnectorMesh key={e.id} item={e} selected={picked} onPick={onPick} />;
        }
        if (e.kind === "panel") {
          return <PanelMesh key={e.id} item={e} all={entities} selected={picked} onPick={onPick} />;
        }
        if (e.kind === "foot") {
          return <FootMesh key={e.id} item={e} selected={picked} onPick={onPick} />;
        }
        return <MeasureMesh key={e.id} item={e} selected={picked} onPick={onPick} />;
      })}
    </group>
  );
}

function ProfileMesh({
  bar,
  selected,
  onPick,
}: {
  bar: ProfileBar;
  selected: boolean;
  onPick: (
    id: string,
    additive: boolean,
    point: [number, number, number],
    ev?: { nativeEvent: PointerEvent | MouseEvent },
  ) => void;
}) {
  const L = barLength(bar);
  const s = seriesSize(bar.series);
  const geo = useMemo(() => profileGeometry(bar.series, L), [bar.series, L]);
  const quat = useMemo(() => barQuaternion(bar), [bar.start, bar.end]);
  const midPt = barMid(bar);
  const mat = finishParams(bar.finish);
  const pick = (ev: {
    stopPropagation: () => void;
    nativeEvent: PointerEvent | MouseEvent;
    point: THREE.Vector3;
  }) => {
    ev.stopPropagation();
    onPick(bar.id, ev.nativeEvent.shiftKey, [ev.point.x, ev.point.y, ev.point.z], ev);
  };

  return (
    <group
      position={midPt}
      quaternion={quat}
      onPointerDown={(e) => {
        if (e.button === 0) e.stopPropagation();
      }}
    >
      <mesh geometry={geo} castShadow receiveShadow onClick={pick}>
        <meshStandardMaterial
          color={selected ? SELECT : mat.color}
          metalness={mat.metalness}
          roughness={selected ? 0.45 : mat.roughness}
          emissive={selected ? "#1a3d30" : "#000000"}
          emissiveIntensity={selected ? 0.35 : 0}
        />
      </mesh>
      <mesh onClick={pick} renderOrder={-1}>
        <boxGeometry args={[s + 28, s + 28, Math.max(L, 8)]} />
        <meshBasicMaterial colorWrite={false} depthWrite={false} />
      </mesh>
      <lineSegments>
        <edgesGeometry args={[geo]} />
        <lineBasicMaterial color={selected ? "#16382C" : "#5C574C"} transparent opacity={selected ? 0.85 : 0.28} />
      </lineSegments>
    </group>
  );
}

function connectorBasis(item: Connector): THREE.Quaternion {
  const a = new THREE.Vector3(...(item.axes[0] ?? [1, 0, 0])).normalize();
  const b = new THREE.Vector3(...(item.axes[1] ?? [0, 1, 0])).normalize();
  const c = new THREE.Vector3().crossVectors(a, b);
  if (c.lengthSq() < 0.2) c.set(0, 0, 1);
  else c.normalize();
  const b2 = new THREE.Vector3().crossVectors(c, a).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(a, b2, c));
}

function ConnectorMesh({
  item,
  selected,
  onPick,
}: {
  item: Connector;
  selected: boolean;
  onPick: (id: string, additive: boolean, point: [number, number, number]) => void;
}) {
  const s = seriesSize(item.series);
  const quat = connectorBasis(item);
  const mat = finishParams(item.finish);
  const color = selected ? SELECT : mat.color;
  const innerGeo = useMemo(() => innerSlotGeometry(item.series), [item.series]);
  const outerGeo = useMemo(() => lBracketGeometry(item.series), [item.series]);
  const cubeGeo = useMemo(
    () => endCubeGeometry(item.series, item.type === "end-3way" ? 3 : 2),
    [item.series, item.type],
  );
  const pick = (ev: { stopPropagation: () => void; nativeEvent: { shiftKey: boolean }; point: THREE.Vector3 }) => {
    ev.stopPropagation();
    onPick(item.id, ev.nativeEvent.shiftKey, [ev.point.x, ev.point.y, ev.point.z]);
  };

  if (item.type === "end-2way" || item.type === "end-3way") {
    const geo = cubeGeo;
    const ways = item.type === "end-3way" ? 3 : 2;
    return (
      <group position={item.position} quaternion={quat} onClick={pick}>
        <mesh geometry={geo} castShadow>
          <meshStandardMaterial color={color} metalness={0.55} roughness={0.32} />
        </mesh>
        <mesh position={[s * 0.28, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[s * 0.16, s * 0.16, s * 0.22, 16]} />
          <meshStandardMaterial color="#2A2A2A" metalness={0.2} roughness={0.6} />
        </mesh>
        <mesh position={[0, s * 0.28, 0]}>
          <cylinderGeometry args={[s * 0.16, s * 0.16, s * 0.22, 16]} />
          <meshStandardMaterial color="#2A2A2A" metalness={0.2} roughness={0.6} />
        </mesh>
        {ways === 3 && (
          <mesh position={[0, 0, s * 0.28]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[s * 0.16, s * 0.16, s * 0.22, 16]} />
            <meshStandardMaterial color="#2A2A2A" metalness={0.2} roughness={0.6} />
          </mesh>
        )}
      </group>
    );
  }

  const geo = item.type === "outer-corner" ? outerGeo : innerGeo;
  return (
    <group position={item.position} quaternion={quat} onClick={pick}>
      <mesh geometry={geo} castShadow>
        <meshStandardMaterial
          color={color}
          metalness={0.62}
          roughness={0.34}
          emissive={selected ? "#1a3d30" : "#000000"}
          emissiveIntensity={selected ? 0.3 : 0}
        />
      </mesh>
    </group>
  );
}

function PanelMesh({
  item,
  all,
  selected,
  onPick,
}: {
  item: Panel;
  all: Entity[];
  selected: boolean;
  onPick: (id: string, additive: boolean, point: [number, number, number]) => void;
}) {
  const geo = useMemo(() => {
    const w = item.max[0] - item.min[0];
    const d = item.max[2] - item.min[2];
    const shape = new THREE.Shape();
    const minX = 0;
    const minZ = 0;
    const maxX = w;
    const maxZ = d;
    const posts = item.notches ? panelNotchPosts(item, all) : [];

    const sw = posts.find((p) => Math.abs(p.x - item.min[0]) < 2 && Math.abs(p.z - item.min[2]) < 2);
    const se = posts.find((p) => Math.abs(p.x + p.s - item.max[0]) < 2 && Math.abs(p.z - item.min[2]) < 2);
    const ne = posts.find((p) => Math.abs(p.x + p.s - item.max[0]) < 2 && Math.abs(p.z + p.s - item.max[2]) < 2);
    const nw = posts.find((p) => Math.abs(p.x - item.min[0]) < 2 && Math.abs(p.z + p.s - item.max[2]) < 2);

    const pts: [number, number][] = [];
    if (sw) {
      pts.push([minX, minZ + sw.s], [minX + sw.s, minZ + sw.s], [minX + sw.s, minZ]);
    } else {
      pts.push([minX, minZ]);
    }
    if (se) {
      pts.push([maxX - se.s, minZ], [maxX - se.s, minZ + se.s], [maxX, minZ + se.s]);
    } else {
      pts.push([maxX, minZ]);
    }
    if (ne) {
      pts.push([maxX, maxZ - ne.s], [maxX - ne.s, maxZ - ne.s], [maxX - ne.s, maxZ]);
    } else {
      pts.push([maxX, maxZ]);
    }
    if (nw) {
      pts.push([minX + nw.s, maxZ], [minX + nw.s, maxZ - nw.s], [minX, maxZ - nw.s]);
    } else {
      pts.push([minX, maxZ]);
    }

    shape.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
    shape.closePath();

    const g = new THREE.ExtrudeGeometry(shape, {
      depth: item.thickness,
      bevelEnabled: false,
      steps: 1,
    });
    g.rotateX(-Math.PI / 2);
    g.translate(item.min[0], item.min[1] - item.thickness, item.min[2]);
    g.computeVertexNormals();
    return g;
  }, [item, all]);

  const color = item.material === "wood" ? "#D2B48A" : "#9EC4D6";
  const opacity = item.material === "acrylic" ? 0.55 : 1;

  return (
    <mesh
      geometry={geo}
      castShadow
      receiveShadow
      onClick={(ev) => {
        ev.stopPropagation();
        onPick(item.id, ev.nativeEvent.shiftKey, [ev.point.x, ev.point.y, ev.point.z]);
      }}
    >
      <meshStandardMaterial
        color={selected ? "#C4D7C8" : color}
        roughness={item.material === "wood" ? 0.72 : 0.18}
        metalness={0}
        transparent={opacity < 1}
        opacity={opacity}
      />
    </mesh>
  );
}

function FootMesh({
  item,
  selected,
  onPick,
}: {
  item: Foot;
  selected: boolean;
  onPick: (id: string, additive: boolean, point: [number, number, number]) => void;
}) {
  const s = seriesSize(item.series) * 0.92;
  return (
    <mesh
      position={item.position}
      castShadow
      onClick={(ev) => {
        ev.stopPropagation();
        onPick(item.id, ev.nativeEvent.shiftKey, [ev.point.x, ev.point.y, ev.point.z]);
      }}
    >
      <boxGeometry args={[s, item.height, s]} />
      <meshStandardMaterial color={selected ? SELECT : "#1A1A1A"} roughness={0.6} metalness={0.2} />
    </mesh>
  );
}

function MeasureMesh({
  item,
  selected,
  onPick,
}: {
  item: Measure;
  selected: boolean;
  onPick: (id: string, additive: boolean, point: [number, number, number]) => void;
}) {
  return (
    <group
      onClick={(ev) => {
        ev.stopPropagation();
        onPick(item.id, ev.nativeEvent.shiftKey, [ev.point.x, ev.point.y, ev.point.z]);
      }}
    >
      <Line
        points={[item.start, item.end]}
        color={selected ? SELECT : "#1C1B18"}
        lineWidth={selected ? 2 : 1.2}
      />
    </group>
  );
}
