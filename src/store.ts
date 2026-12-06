import { create } from "zustand";
import type { Axis, ConnectorKind, Design, Entity, Finish, Plane, ProfileFace, Series, ToolId, Vec3 } from "./types";
import { cloneEntities } from "./lib/construction";
import { loadLocal, saveLocal } from "./lib/persist";

const HISTORY_LIMIT = 80;

export interface ToolParams {
  length: number;
  lengthMode: "axis" | "points";
  axis: Axis;
  negative: boolean;
  outerAlign: boolean;
  frameW: number;
  frameH: number;
  framePlane: Plane;
  boxW: number;
  boxH: number;
  boxD: number;
  extraCols: string;
  extraRails: string;
  feetHeight: number;
  angleStep: number;
  panelW: number;
  panelD: number;
  panelT: number;
  panelMaterial: "wood" | "acrylic";
  panelNotches: boolean;
  panelMode: "size" | "points";
  workHeight: number;
  snapStep: number;
  connectorKind: ConnectorKind;
}

export const SNAP_PRESETS = [0, 5, 10, 15, 20, 25, 40, 50, 100] as const;

const defaultParams: ToolParams = {
  length: 800,
  lengthMode: "axis",
  axis: "y",
  negative: false,
  outerAlign: true,
  frameW: 600,
  frameH: 400,
  framePlane: "xz",
  boxW: 1250,
  boxH: 1800,
  boxD: 400,
  extraCols: "560",
  extraRails: "400, 800, 1300",
  feetHeight: 40,
  angleStep: 15,
  panelW: 600,
  panelD: 400,
  panelT: 18,
  panelMaterial: "wood",
  panelNotches: true,
  panelMode: "size",
  workHeight: 0,
  snapStep: 20,
  connectorKind: "inner-corner",
};

export type Draft =
  | { tool: "length"; start?: Vec3 }
  | { tool: "free"; points: Vec3[] }
  | { tool: "angle"; start?: Vec3 }
  | { tool: "panel"; start?: Vec3 }
  | { tool: "measure"; start?: Vec3 }
  | null;

export type ViewCommand = { type: "reset" | "frame"; nonce: number };

export type RightTab = "parts" | "bom";

interface SessionSlice {
  tool: ToolId;
  params: ToolParams;
  selectedIds: string[];
  draft: Draft;
  hoverPoint: Vec3 | null;
  hoverFace: ProfileFace | null;
  hoverSiteId: string | null;
  rightTab: RightTab;
  viewCommand: ViewCommand;
  toast: string | null;
  gizmoActive: boolean;
  setGizmoActive: (on: boolean) => void;
  setTool: (tool: ToolId) => void;
  setParams: (patch: Partial<ToolParams>) => void;
  setSelected: (ids: string[], additive?: boolean) => void;
  clearSelected: () => void;
  setDraft: (draft: Draft) => void;
  setHoverPoint: (p: Vec3 | null, face?: ProfileFace | null, siteId?: string | null) => void;
  setRightTab: (tab: RightTab) => void;
  requestView: (type: "reset" | "frame") => void;
  setToast: (msg: string | null) => void;
}

interface DesignSlice {
  projectName: string;
  series: Series;
  finish: Finish;
  entities: Entity[];
  past: Design[];
  future: Design[];
  setProjectName: (name: string) => void;
  setSeries: (series: Series) => void;
  setFinish: (finish: Finish) => void;
  commit: (entities: Entity[], extras?: Partial<Pick<Design, "projectName" | "series" | "finish">>) => void;
  addEntities: (list: Entity[]) => void;
  updateEntities: (ids: string[], mut: (e: Entity) => Entity) => void;
  beginEdit: () => void;
  applyLive: (entities: Entity[]) => void;
  endEdit: () => void;
  replaceEntities: (entities: Entity[], selectIds?: string[]) => void;
  removeSelected: () => void;
  duplicateSelected: () => void;
  replaceDesign: (design: Design, recordHistory?: boolean) => void;
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
  snapshot: () => Design;
}

export type AppState = DesignSlice & SessionSlice;

function emptyDesign(): Design {
  return { projectName: "未命名", series: "4040", finish: "natural", entities: [] };
}

function snapOf(s: AppState): Design {
  return {
    projectName: s.projectName,
    series: s.series,
    finish: s.finish,
    entities: s.entities,
  };
}

const restored = loadLocal();
const initial = restored ?? emptyDesign();

export const useAppStore = create<AppState>((set, get) => ({
  projectName: initial.projectName,
  series: initial.series,
  finish: initial.finish,
  entities: initial.entities,
  past: [],
  future: [],

  tool: "select",
  params: defaultParams,
  selectedIds: [],
  draft: null,
  hoverPoint: null,
  hoverFace: null,
  hoverSiteId: null,
  rightTab: "parts",
  viewCommand: { type: "reset", nonce: 0 },
  toast: null,
  gizmoActive: false,
  setGizmoActive: (gizmoActive) => set({ gizmoActive }),

  setProjectName: (projectName) => {
    set({ projectName });
    persistSoon();
  },
  setSeries: (series) => {
    const s = get();
    const ids = new Set(s.selectedIds);
    const hit = s.entities.some((e) => ids.has(e.id) && "series" in e);
    if (hit) {
      s.commit(
        s.entities.map((e) => (ids.has(e.id) && "series" in e ? { ...e, series } : e)),
        { series },
      );
    } else {
      set({ series });
      persistSoon();
    }
  },
  setFinish: (finish) => {
    const s = get();
    const ids = new Set(s.selectedIds);
    const hit = s.entities.some((e) => ids.has(e.id) && "finish" in e);
    if (hit) {
      s.commit(
        s.entities.map((e) => (ids.has(e.id) && "finish" in e ? { ...e, finish } : e)),
        { finish },
      );
    } else {
      set({ finish });
      persistSoon();
    }
  },

  commit: (entities, extras) => {
    const s = get();
    const past = [...s.past, snapOf(s)].slice(-HISTORY_LIMIT);
    set({
      entities,
      past,
      future: [],
      ...(extras ?? {}),
    });
    persistSoon();
  },

  addEntities: (list) => {
    if (list.length === 0) return;
    const s = get();
    get().commit([...s.entities, ...list]);
    set({ selectedIds: list.map((e) => e.id) });
  },

  updateEntities: (ids, mut) => {
    if (ids.length === 0) return;
    const setIds = new Set(ids);
    const next = get().entities.map((e) => (setIds.has(e.id) ? mut(e) : e));
    get().commit(next);
  },

  beginEdit: () => {
    const s = get();
    const past = [...s.past, snapOf(s)].slice(-HISTORY_LIMIT);
    set({ past, future: [] });
  },

  applyLive: (entities) => {
    set({ entities });
  },

  endEdit: () => {
    persistSoon();
  },

  replaceEntities: (entities, selectIds) => {
    get().commit(entities);
    if (selectIds) set({ selectedIds: selectIds });
  },

  removeSelected: () => {
    const ids = new Set(get().selectedIds);
    if (ids.size === 0) return;
    get().commit(get().entities.filter((e) => !ids.has(e.id)));
    set({ selectedIds: [] });
  },

  duplicateSelected: () => {
    const ids = new Set(get().selectedIds);
    const picked = get().entities.filter((e) => ids.has(e.id));
    if (picked.length === 0) return;
    const copies = cloneEntities(picked, [40, 0, 40]);
    get().addEntities(copies);
  },

  replaceDesign: (design, recordHistory = true) => {
    if (recordHistory) {
      const s = get();
      const past = [...s.past, snapOf(s)].slice(-HISTORY_LIMIT);
      set({
        ...design,
        past,
        future: [],
        selectedIds: [],
        draft: null,
      });
    } else {
      set({ ...design, selectedIds: [], draft: null });
    }
    persistSoon();
  },

  undo: () => {
    const s = get();
    const prev = s.past[s.past.length - 1];
    if (!prev) return;
    set({
      past: s.past.slice(0, -1),
      future: [snapOf(s), ...s.future].slice(0, HISTORY_LIMIT),
      ...prev,
      selectedIds: [],
      draft: null,
    });
    persistSoon();
  },

  redo: () => {
    const s = get();
    const next = s.future[0];
    if (!next) return;
    set({
      future: s.future.slice(1),
      past: [...s.past, snapOf(s)].slice(-HISTORY_LIMIT),
      ...next,
      selectedIds: [],
      draft: null,
    });
    persistSoon();
  },

  canUndo: () => get().past.length > 0,
  canRedo: () => get().future.length > 0,
  snapshot: () => snapOf(get()),

  setTool: (tool) => set({ tool, draft: null }),
  setParams: (patch) => set({ params: { ...get().params, ...patch } }),
  setSelected: (ids, additive) => {
    if (additive) {
      const cur = new Set(get().selectedIds);
      for (const id of ids) {
        if (cur.has(id)) cur.delete(id);
        else cur.add(id);
      }
      set({ selectedIds: [...cur] });
    } else {
      set({ selectedIds: ids });
    }
  },
  clearSelected: () => set({ selectedIds: [] }),
  setDraft: (draft) => set({ draft }),
  setHoverPoint: (hoverPoint, hoverFace = null, hoverSiteId = null) =>
    set({ hoverPoint, hoverFace, hoverSiteId }),
  setRightTab: (rightTab) => set({ rightTab }),
  requestView: (type) => set({ viewCommand: { type, nonce: get().viewCommand.nonce + 1 } }),
  setToast: (toast) => {
    set({ toast });
    if (typeof window === "undefined") return;
    if (toastTimer) window.clearTimeout(toastTimer);
    if (toast) {
      toastTimer = window.setTimeout(() => {
        if (useAppStore.getState().toast === toast) set({ toast: null });
      }, 3200);
    }
  },
}));

let persistTimer: number | null = null;
let toastTimer: number | null = null;
function persistSoon() {
  if (typeof window === "undefined") return;
  if (persistTimer) window.clearTimeout(persistTimer);
  persistTimer = window.setTimeout(() => {
    saveLocal(useAppStore.getState().snapshot());
  }, 400);
}

export function persistNow() {
  saveLocal(useAppStore.getState().snapshot());
}
