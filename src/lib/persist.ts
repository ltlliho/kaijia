import type { ConnectorKind, Design, Entity } from "../types";

const CONNECTOR_KINDS = new Set<ConnectorKind>([
  "inner-corner",
  "outer-corner",
  "end-2way",
  "end-3way",
]);

export const STORAGE_KEY = "kaijia.design.v1";
export const FILE_VERSION = 1;
export const APP_ID = "kaijia";

export interface DesignFile {
  version: number;
  app: string;
  exportedAt: string;
  design: Design;
}

const KINDS = new Set(["profile", "connector", "panel", "foot", "measure"]);

export function serializeDesign(design: Design): DesignFile {
  return {
    version: FILE_VERSION,
    app: APP_ID,
    exportedAt: new Date().toISOString(),
    design: structuredClone(design),
  };
}

export function parseDesignFile(raw: unknown): Design {
  if (!raw || typeof raw !== "object") throw new Error("檔案格式無法辨識");
  const data = raw as Partial<DesignFile> & Partial<Design>;
  const design = (data.design ?? data) as Partial<Design>;
  if (!design || typeof design !== "object") throw new Error("找不到設計資料");
  if (!Array.isArray(design.entities)) throw new Error("缺少構件清單");

  const entities: Entity[] = [];
  for (const e of design.entities) {
    if (!e || typeof e !== "object" || !("kind" in e)) continue;
    if (!KINDS.has((e as Entity).kind)) continue;
    if ((e as Entity).kind === "connector") {
      const c = e as Entity & { type?: string; axes?: unknown };
      const rawType = String(c.type ?? "");
      const type: ConnectorKind = CONNECTOR_KINDS.has(rawType as ConnectorKind)
        ? (rawType as ConnectorKind)
        : rawType.includes("外角")
          ? "outer-corner"
          : rawType.includes("三通")
            ? "end-3way"
            : rawType.includes("雙通") || rawType.includes("双通")
              ? "end-2way"
              : "inner-corner";
      const axes = Array.isArray(c.axes) ? c.axes : [[1, 0, 0], [0, 1, 0]];
      entities.push({ ...c, kind: "connector", type, axes } as Entity);
      continue;
    }
    entities.push(e as Entity);
  }

  const series = design.series === "2020" || design.series === "3030" || design.series === "4040"
    ? design.series
    : "4040";
  const finish = design.finish === "black" || design.finish === "white" || design.finish === "natural"
    ? design.finish
    : "natural";

  return {
    projectName: typeof design.projectName === "string" && design.projectName.trim()
      ? design.projectName
      : "未命名",
    series,
    finish,
    entities,
  };
}

export function saveLocal(design: Design): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(serializeDesign(design)));
  } catch {
    // quota / private mode
  }
}

export function loadLocal(): Design | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return parseDesignFile(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function exportDesignJson(design: Design): string {
  return JSON.stringify(serializeDesign(design), null, 2);
}
