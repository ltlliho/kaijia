import { Grid, Html, Line, OrbitControls } from "@react-three/drei";
import { Canvas, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { findJoints } from "../lib/construction";
import { designBounds } from "../lib/construction";
import { snapAngle } from "../lib/geometry";
import { collectSnapPoints, nearestSnapScreen, snapWorkPlane } from "../lib/snap";
import { add, dist, scale } from "../lib/math";
import { useAppStore } from "../store";
import { handleSceneClick } from "../tools";
import { EntityMeshes } from "./Entities";
import type { Vec3 } from "../types";

export function Viewport() {
  return (
    <div className="viewport">
      <Canvas
        shadows
        camera={{ position: [1400, 980, 1600], fov: 38, near: 2, far: 40000 }}
        gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.25 }}
        onPointerMissed={(ev) => {
          if (ev.type !== "click") return;
        }}
      >
        <color attach="background" args={["#E7E2D6"]} />
        <fog attach="fog" args={["#E7E2D6", 8000, 18000]} />
        <hemisphereLight args={["#FFF8EC", "#A39A8A", 1.15]} />
        <directionalLight
          position={[1800, 2600, 1200]}
          intensity={1.55}
          castShadow
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
          shadow-camera-near={10}
          shadow-camera-far={8000}
          shadow-camera-left={-2500}
          shadow-camera-right={2500}
          shadow-camera-top={2500}
          shadow-camera-bottom={-2500}
        />
        <directionalLight position={[-1400, 900, -800]} intensity={0.45} />
        <ambientLight intensity={0.5} />
        <SceneBody />
      </Canvas>
      <div className="viewport-watermark" aria-hidden>
        開架
      </div>
    </div>
  );
}

function SceneBody() {
  const controls = useRef<any>(null);
  const drag = useRef({ x: 0, y: 0, down: false, moved: false });
  const tool = useAppStore((s) => s.tool);
  const params = useAppStore((s) => s.params);
  const entities = useAppStore((s) => s.entities);
  const hoverPoint = useAppStore((s) => s.hoverPoint);
  const viewCommand = useAppStore((s) => s.viewCommand);
  const { camera, size, gl } = useThree();

  const joints = useMemo(
    () => findJoints(entities.filter((e) => e.kind === "profile")),
    [entities],
  );
  const snaps = useMemo(() => {
    const pts = collectSnapPoints(entities);
    for (const j of joints) pts.push({ position: j.position, kind: "joint" });
    return pts;
  }, [entities, joints]);

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    if (viewCommand.type === "reset") {
      camera.position.set(1400, 980, 1600);
      c.target.set(400, 400, 120);
      c.update();
      return;
    }
    const b = designBounds(entities);
    if (!b) {
      camera.position.set(1400, 980, 1600);
      c.target.set(0, 200, 0);
      c.update();
      return;
    }
    const cx = (b.min[0] + b.max[0]) / 2;
    const cy = (b.min[1] + b.max[1]) / 2;
    const cz = (b.min[2] + b.max[2]) / 2;
    const span = Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2], 400);
    const distCam = span * 1.6;
    camera.position.set(cx + distCam * 0.7, cy + distCam * 0.55, cz + distCam * 0.8);
    c.target.set(cx, cy, cz);
    c.update();
  }, [viewCommand, camera, entities]);

  const resolvePoint = (raw: THREE.Vector3, ev?: { nativeEvent: PointerEvent | MouseEvent }): Vec3 => {
    const canvas = gl.domElement;
    const rect = canvas.getBoundingClientRect();
    const client = ev?.nativeEvent;
    if (client) {
      const ox = client.clientX - rect.left;
      const oy = client.clientY - rect.top;
      const near = nearestSnapScreen(camera, size.width, size.height, ox, oy, snaps, 16);
      if (near) return near.position;
    }
    return snapWorkPlane([raw.x, raw.y, raw.z], params.snapStep, params.workHeight);
  };

  return (
    <>
      <OrbitControls
        ref={controls}
        makeDefault
        enableDamping
        dampingFactor={0.08}
        mouseButtons={{
          LEFT: THREE.MOUSE.ROTATE,
          MIDDLE: THREE.MOUSE.PAN,
          RIGHT: THREE.MOUSE.PAN,
        }}
        minDistance={80}
        maxDistance={20000}
        zoomSpeed={1.35}
        rotateSpeed={0.92}
      />
      <Grid
        infiniteGrid
        fadeDistance={9000}
        fadeStrength={1.15}
        cellSize={20}
        sectionSize={100}
        cellColor="#D5CFC3"
        sectionColor="#B7AFA0"
        position={[0, 0.2, 0]}
      />
      <OriginMark />

      <mesh
        rotation-x={-Math.PI / 2}
        position={[0, params.workHeight, 0]}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          const n = e.nativeEvent;
          drag.current = { x: n.clientX, y: n.clientY, down: true, moved: false };
        }}
        onPointerMove={(e) => {
          if (drag.current.down) {
            const n = e.nativeEvent;
            if (Math.hypot(n.clientX - drag.current.x, n.clientY - drag.current.y) > 5) {
              drag.current.moved = true;
            }
          }
          useAppStore.getState().setHoverPoint(resolvePoint(e.point, e));
        }}
        onPointerUp={(e) => {
          const wasDrag = drag.current.moved;
          drag.current.down = false;
          if (e.button !== 0 || wasDrag) return;
          const p = resolvePoint(e.point, e);
          handleSceneClick(p, null, e.nativeEvent.shiftKey);
        }}
      >
        <planeGeometry args={[30000, 30000]} />
        <meshBasicMaterial visible={false} />
      </mesh>

      {tool !== "select" && (
        <mesh rotation-x={-Math.PI / 2} position={[0, params.workHeight + 0.4, 0]}>
          <planeGeometry args={[30000, 30000]} />
          <meshBasicMaterial color="#3F6F5B" transparent opacity={0.03} />
        </mesh>
      )}

      <group
        onPointerMove={(e) => {
          useAppStore.getState().setHoverPoint(resolvePoint(e.point, e));
        }}
      >
        <EntityMeshes
          onPick={(id, additive) => {
            const hover = useAppStore.getState().hoverPoint;
            handleSceneClick(hover ?? [0, 0, 0], id, additive);
          }}
        />
      </group>

      {hoverPoint && tool !== "select" && (
        <mesh position={hoverPoint}>
          <sphereGeometry args={[4.5, 12, 12]} />
          <meshBasicMaterial color="#3F6F5B" />
        </mesh>
      )}

      {tool === "connector" &&
        joints.map((j, i) => (
          <mesh key={`j-${i}`} position={j.position}>
            <sphereGeometry args={[6, 10, 10]} />
            <meshBasicMaterial color="#C47A3A" transparent opacity={0.85} />
          </mesh>
        ))}

      <DraftGhost />
    </>
  );
}

function DraftGhost() {
  const draft = useAppStore((s) => s.draft);
  const hover = useAppStore((s) => s.hoverPoint);
  const params = useAppStore((s) => s.params);
  const tool = useAppStore((s) => s.tool);
  const series = useAppStore((s) => s.series);

  if (draft?.tool === "length" && draft.start && hover) {
    return <GhostLine a={draft.start} b={hover} />;
  }
  if (draft?.tool === "angle" && draft.start && hover) {
    const b = snapAngle(draft.start, hover, params.angleStep);
    return <GhostLine a={draft.start} b={b} />;
  }
  if (draft?.tool === "free" && draft.points.length > 0 && hover) {
    const last = draft.points[draft.points.length - 1];
    return (
      <>
        {draft.points.slice(1).map((p, i) => (
          <GhostLine key={i} a={draft.points[i]} b={p} />
        ))}
        <GhostLine a={last} b={hover} />
      </>
    );
  }
  if (draft?.tool === "measure" && draft.start && hover) {
    return <GhostLine a={draft.start} b={hover} label />;
  }
  if (draft?.tool === "panel" && draft.start && hover) {
    const min: Vec3 = [
      Math.min(draft.start[0], hover[0]),
      hover[1],
      Math.min(draft.start[2], hover[2]),
    ];
    const size: Vec3 = [
      Math.abs(hover[0] - draft.start[0]) || 10,
      4,
      Math.abs(hover[2] - draft.start[2]) || 10,
    ];
    return (
      <mesh position={[min[0] + size[0] / 2, min[1], min[2] + size[2] / 2]}>
        <boxGeometry args={size} />
        <meshBasicMaterial color="#3F6F5B" transparent opacity={0.25} />
      </mesh>
    );
  }
  if ((tool === "length" && params.lengthMode === "axis") && hover) {
    const dir = params.axis === "x" ? [1, 0, 0] : params.axis === "y" ? [0, 1, 0] : [0, 0, 1];
    const sign = params.negative ? -1 : 1;
    const b = add(hover, scale(dir as Vec3, params.length * sign));
    return <GhostLine a={hover} b={b} />;
  }
  if (tool === "box" && hover) {
    const w = params.boxW;
    const h = params.boxH;
    const d = params.boxD;
    return (
      <mesh position={[hover[0] + w / 2, hover[1] + h / 2, hover[2] + d / 2]}>
        <boxGeometry args={[w, h, d]} />
        <meshBasicMaterial color="#3F6F5B" transparent opacity={0.08} wireframe />
      </mesh>
    );
  }
  void series;
  return null;
}

function GhostLine({ a, b, label }: { a: Vec3; b: Vec3; label?: boolean }) {
  const L = Math.round(dist(a, b));
  const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 12, (a[2] + b[2]) / 2] as Vec3;
  return (
    <>
      <Line points={[a, b]} color="#3F6F5B" lineWidth={1.5} />
      {label && (
        <Html position={m} center style={{ pointerEvents: "none" }}>
          <div className="measure-tag ghost">{L} mm</div>
        </Html>
      )}
    </>
  );
}

function OriginMark() {
  return (
    <group>
      <mesh position={[0, 1.2, 0]}>
        <boxGeometry args={[28, 2.4, 28]} />
        <meshBasicMaterial color="#8A8478" />
      </mesh>
      <mesh position={[18, 2, 0]}>
        <boxGeometry args={[36, 2, 3]} />
        <meshBasicMaterial color="#6B6356" />
      </mesh>
      <mesh position={[0, 2, 18]}>
        <boxGeometry args={[3, 2, 36]} />
        <meshBasicMaterial color="#6B6356" />
      </mesh>
    </group>
  );
}
