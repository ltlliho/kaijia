import { Grid, Line, OrbitControls } from "@react-three/drei";
import { Canvas, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { axisDirFromFace, collectFaces, entityAnchor, placementOnFace, raycastProfileFaces } from "../lib/align";
import { findContactSites, findRichJoints } from "../lib/connectors";
import { findJoints } from "../lib/construction";
import { designBounds } from "../lib/construction";
import { alignedAxis, snapAngle } from "../lib/geometry";
import { collectSnapPoints, nearestSnapScreen, snapWorkPlane } from "../lib/snap";
import { add, intersectYPlane, scale } from "../lib/math";
import { useAppStore } from "../store";
import { handleContactSite, handleSceneClick } from "../tools";
import { ContactBands, sitesNearPointer } from "./ContactBands";
import { SceneDimensions } from "./Dimensions";
import { EntityMeshes } from "./Entities";
import { MoveGizmo } from "./Gizmo";
import { HudOverlay, HudProjector } from "./Hud";
import { SnapPlanes } from "./SnapPlanes";
import type { Connector, ProfileBar, ProfileFace, Vec3 } from "../types";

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
      <HudOverlay />
    </div>
  );
}

function SceneBody() {
  const controls = useRef<any>(null);
  const clickLock = useRef(0);
  const [moveOffset, setMoveOffset] = useState<number | null>(null);
  const tool = useAppStore((s) => s.tool);
  const params = useAppStore((s) => s.params);
  const entities = useAppStore((s) => s.entities);
  const hoverPoint = useAppStore((s) => s.hoverPoint);
  const viewCommand = useAppStore((s) => s.viewCommand);
  const series = useAppStore((s) => s.series);
  const draft = useAppStore((s) => s.draft);
  const { camera, gl } = useThree();

  const bars = useMemo(
    () => entities.filter((e): e is ProfileBar => e.kind === "profile"),
    [entities],
  );
  const joints = useMemo(() => findJoints(bars), [bars]);
  const richJoints = useMemo(() => findRichJoints(bars), [bars]);
  const snaps = useMemo(() => {
    const pts = collectSnapPoints(entities).filter((p) => {
      if (tool === "length" || tool === "free") return p.kind !== "corner";
      return true;
    });
    for (const j of joints) pts.push({ position: j.position, kind: "joint" });
    for (const j of richJoints) pts.push({ position: j.position, kind: "joint" });
    return pts;
  }, [entities, joints, richJoints, tool]);

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    if (viewCommand.nonce === 0) return;
    if (viewCommand.type === "reset") {
      camera.position.set(1400, 980, 1600);
      c.target.set(400, 400, 120);
      c.update();
      return;
    }
    const b = designBounds(useAppStore.getState().entities);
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
  }, [viewCommand, camera]);

  const faces = useMemo(() => collectFaces(bars), [bars]);

  const drawingDir = (faceNormal: Vec3): Vec3 => {
    if (tool === "length" && params.lengthMode === "axis") {
      return axisDirFromFace(params.axis, params.negative, faceNormal);
    }
    if (tool === "length" && params.lengthMode === "points" && draft?.tool === "length" && draft.start) {
      return alignedAxis(params.axis);
    }
    return faceNormal;
  };

  const pointerRay = (client: PointerEvent | MouseEvent): { origin: Vec3; dir: Vec3; ox: number; oy: number; rw: number; rh: number } => {
    const rect = gl.domElement.getBoundingClientRect();
    const ox = client.clientX - rect.left;
    const oy = client.clientY - rect.top;
    const ndcX = (ox / rect.width) * 2 - 1;
    const ndcY = -(oy / rect.height) * 2 + 1;
    const origin = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
    origin.copy(raycaster.ray.origin);
    dir.copy(raycaster.ray.direction);
    return {
      origin: [origin.x, origin.y, origin.z],
      dir: [dir.x, dir.y, dir.z],
      ox,
      oy,
      rw: rect.width,
      rh: rect.height,
    };
  };

  const pickScene = (client: PointerEvent | MouseEvent): { point: Vec3; face: ProfileFace | null; hitId: string | null } => {
    const ray = pointerRay(client);
    const pad = tool === "measure" ? 22 : tool === "select" ? 12 : 6;
    const hit = raycastProfileFaces(ray.origin, ray.dir, faces, pad);
    const drawing = tool === "length" || tool === "free";
    if (hit) {
      if (drawing) {
        const host = bars.find((b) => b.id === hit.face.barId);
        const dir = drawingDir(hit.face.normal);
        const point = host
          ? placementOnFace(hit.point, hit.face, host, series, dir, params.outerAlign)
          : hit.point;
        return { point, face: hit.face, hitId: hit.face.barId };
      }
      return { point: hit.point, face: hit.face, hitId: hit.face.barId };
    }
    if (tool === "select") {
      const v = new THREE.Vector3();
      let bestId: string | null = null;
      let bestPt: Vec3 | null = null;
      let bestD = 28;
      for (const ent of entities) {
        const p = entityAnchor(ent);
        v.set(p[0], p[1], p[2]).project(camera);
        if (v.z > 1) continue;
        const px = (v.x * 0.5 + 0.5) * ray.rw;
        const py = (-v.y * 0.5 + 0.5) * ray.rh;
        const d = Math.hypot(px - ray.ox, py - ray.oy);
        if (d < bestD) {
          bestD = d;
          bestId = ent.id;
          bestPt = p;
        }
      }
      if (bestId && bestPt) return { point: bestPt, face: null, hitId: bestId };
    }
    if (tool === "connector") {
      const near = nearestSnapScreen(camera, ray.rw, ray.rh, ray.ox, ray.oy, snaps, 48);
      if (near) return { point: near.position, face: null, hitId: null };
    }
    const plane = intersectYPlane(ray.origin, ray.dir, params.workHeight) ?? [ray.origin[0], params.workHeight, ray.origin[2]];
    if (tool === "measure") return { point: plane, face: null, hitId: null };
    return {
      point: snapWorkPlane(plane, params.snapStep, params.workHeight),
      face: null,
      hitId: null,
    };
  };

  const pickContactSiteAt = (
    client: PointerEvent | MouseEvent,
    faceBarId: string | null,
    point: Vec3,
  ) => {
    const connectors = entities.filter((ent): ent is Connector => ent.kind === "connector");
    const all = findContactSites(bars, connectors);
    const sites = sitesNearPointer(all, faceBarId, point);
    const v = new THREE.Vector3();
    const rect = gl.domElement.getBoundingClientRect();
    const ox = client.clientX - rect.left;
    const oy = client.clientY - rect.top;
    let best = null as (typeof sites)[number] | null;
    let bestD = 52;
    for (const site of sites) {
      for (const p of site.pickPoints) {
        v.set(p[0], p[1], p[2]).project(camera);
        if (v.z > 1) continue;
        const px = (v.x * 0.5 + 0.5) * rect.width;
        const py = (-v.y * 0.5 + 0.5) * rect.height;
        const d = Math.hypot(px - ox, py - oy);
        if (d < bestD) {
          bestD = d;
          best = site;
        }
      }
    }
    return best;
  };

  const applyHover = (client: PointerEvent | MouseEvent) => {
    const picked = pickScene(client);
    const site =
      tool === "connector" ? pickContactSiteAt(client, picked.face?.barId ?? picked.hitId, picked.point) : null;
    useAppStore.getState().setHoverPoint(picked.point, picked.face, site?.id ?? null);
    return { ...picked, site };
  };

  const dispatchClick = (point: Vec3, hitId: string | null, additive: boolean) => {
    const t = performance.now();
    if (t - clickLock.current < 80) return;
    clickLock.current = t;
    handleSceneClick(point, hitId, additive);
  };

  useEffect(() => {
    const el = gl.domElement;
    const st = { x: 0, y: 0, moved: false };
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      st.x = e.clientX;
      st.y = e.clientY;
      st.moved = false;
    };
    const onMove = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - st.x, e.clientY - st.y) > 6) st.moved = true;
      applyHover(e);
    };
    const onUp = (e: PointerEvent) => {
      if (e.button !== 0 || st.moved) return;
      if (useAppStore.getState().gizmoActive) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.closest(".dim-tag") || target.closest(".sel-toolbar") || target.closest(".tool-dock"))) {
        return;
      }
      const picked = applyHover(e);
      if (tool === "connector") {
        if (picked.site) {
          const t = performance.now();
          if (t - clickLock.current < 80) return;
          clickLock.current = t;
          handleContactSite(picked.site);
          return;
        }
      }
      dispatchClick(picked.point, picked.hitId, e.shiftKey);
    };
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
    };
  });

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

      <mesh rotation-x={-Math.PI / 2} position={[0, params.workHeight, 0]}>
        <planeGeometry args={[30000, 30000]} />
        <meshBasicMaterial visible={false} />
      </mesh>

      {tool !== "select" && (
        <mesh rotation-x={-Math.PI / 2} position={[0, params.workHeight + 0.4, 0]}>
          <planeGeometry args={[30000, 30000]} />
          <meshBasicMaterial color="#3F6F5B" transparent opacity={0.03} />
        </mesh>
      )}

      <EntityMeshes />

      {hoverPoint && tool !== "select" && tool !== "connector" && (
        <mesh position={hoverPoint}>
          <sphereGeometry args={[4.5, 12, 12]} />
          <meshBasicMaterial color="#3F6F5B" />
        </mesh>
      )}

      <ContactBands />

      <SnapPlanes />
      <DraftGhost />
      <SceneDimensions />
      <MoveGizmo onOffset={setMoveOffset} />
      <HudProjector dragOffset={moveOffset} />
    </>
  );
}

function DraftGhost() {
  const draft = useAppStore((s) => s.draft);
  const hover = useAppStore((s) => s.hoverPoint);
  const hoverFace = useAppStore((s) => s.hoverFace);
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
  if (draft?.tool === "measure" && draft.start) {
    return <GhostLine a={draft.start} b={hover ?? draft.start} />;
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
    const dir = axisDirFromFace(params.axis, params.negative, hoverFace?.normal);
    const b = add(hover, scale(dir, params.length));
    return <GhostLine key={`${hover.join(",")}:${b.join(",")}`} a={hover} b={b} />;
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

function GhostLine({ a, b }: { a: Vec3; b: Vec3 }) {
  return <Line points={[a, b]} color="#3F6F5B" lineWidth={1.5} />;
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
