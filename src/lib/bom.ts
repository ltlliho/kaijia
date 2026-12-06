import type { BomRow, Entity } from "../types";
import { FINISH_LABEL, TAOBAO_NOTE } from "../types";
import { barLength, seriesSize } from "./geometry";
import { roundMm } from "./math";

interface Acc {
  name: string;
  spec: string;
  size: string;
  qty: number;
  unitLength: number | null;
  note: string;
  order: number;
}

export function computeBom(entities: Entity[]): BomRow[] {
  const map = new Map<string, Acc>();

  const add = (key: string, acc: Omit<Acc, "qty">) => {
    const prev = map.get(key);
    if (prev) {
      prev.qty += 1;
      return;
    }
    map.set(key, { ...acc, qty: 1 });
  };

  for (const e of entities) {
    if (e.kind === "profile") {
      const L = roundMm(barLength(e));
      const dir = Math.abs(e.end[1] - e.start[1]) > Math.abs(e.end[0] - e.start[0]) &&
        Math.abs(e.end[1] - e.start[1]) > Math.abs(e.end[2] - e.start[2]);
      const yMin = Math.min(e.start[1], e.end[1]);
      const y = dir ? roundMm(yMin) : roundMm(yMin - seriesSize(e.series) / 2);
      const size = dir ? `L ${L}　立柱　底標高 ${y}` : `L ${L}　標高 ${y}`;
      add(`p:${e.series}:${e.finish}:${L}:${dir ? "v" : "h"}:${y}`, {
        name: "歐標方形鋁型材",
        spec: `${e.series}／${FINISH_LABEL[e.finish]}`,
        size,
        unitLength: L,
        note: "",
        order: dir ? 1 : 2,
      });
    } else if (e.kind === "connector") {
      const label =
        e.type === "outer-corner"
          ? "外角碼"
          : e.type === "end-2way"
            ? "雙通端面"
            : e.type === "end-3way"
              ? "三通端面"
              : "內置角槽";
      add(`c:${e.series}:${e.type}:${e.finish}`, {
        name: `${e.series} ${label}`,
        spec: `${e.series}／幾何示意`,
        size: "—",
        unitLength: null,
        note: "幾何示意，實物型號請按槽寬核對",
        order: 4,
      });
    } else if (e.kind === "panel") {
      const w = roundMm(e.max[0] - e.min[0]);
      const d = roundMm(e.max[2] - e.min[2]);
      const t = roundMm(e.thickness);
      const y = roundMm(e.min[1]);
      const mat = e.material === "wood" ? "木層板" : "亞克力層板";
      add(`pn:${e.material}:${w}x${d}x${t}:${y}:${e.notches ? 1 : 0}`, {
        name: mat,
        spec: `${t} mm`,
        size: `${w} × ${d} × ${t}　標高 ${y}`,
        unitLength: null,
        note: e.notches ? "柱位缺口" : "坐於橫樑之上",
        order: 3,
      });
    } else if (e.kind === "foot") {
      const h = roundMm(e.height);
      add(`ft:${e.series}:${h}`, {
        name: "調整腳墊",
        spec: `配 ${e.series}`,
        size: `${h} mm 高`,
        unitLength: null,
        note: "示意用，非特定承重規格",
        order: 5,
      });
    }
  }

  const rows = [...map.values()].sort((a, b) => {
    if (a.order !== b.order) return a.order - b.order;
    if (a.name !== b.name) return a.name.localeCompare(b.name, "zh-Hant");
    const la = a.unitLength ?? 0;
    const lb = b.unitLength ?? 0;
    if (la !== lb) return lb - la;
    return a.size.localeCompare(b.size, "zh-Hant");
  });

  return rows.map((r, i) => ({
    index: i + 1,
    name: r.name,
    spec: r.spec,
    size: r.size,
    qty: r.qty,
    unitLength: r.unitLength == null ? "—" : String(r.unitLength),
    totalLength: r.unitLength == null ? "—" : String(r.unitLength * r.qty),
    note: r.note,
    taobao: TAOBAO_NOTE,
  }));
}

export const BOM_HEADERS = [
  "項次",
  "零件名稱",
  "系列／規格",
  "尺寸／標高",
  "數量",
  "單件長度 mm",
  "總長度 mm",
  "備註",
  "Taobao Link",
] as const;

export function bomToCsv(rows: BomRow[]): string {
  const esc = (v: string | number) => {
    const s = String(v);
    if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const lines = [
    BOM_HEADERS.join(","),
    ...rows.map((r) =>
      [r.index, r.name, r.spec, r.size, r.qty, r.unitLength, r.totalLength, r.note, r.taobao]
        .map(esc)
        .join(","),
    ),
  ];
  return `\uFEFF${lines.join("\n")}\n`;
}

export function downloadText(filename: string, text: string, mime: string): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
