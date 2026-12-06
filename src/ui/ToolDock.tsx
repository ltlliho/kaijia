import { useEffect, type ReactNode } from "react";
import type { ToolId } from "../types";
import { negativeFromFace } from "../lib/align";
import { dist } from "../lib/math";
import { SNAP_PRESETS, useAppStore } from "../store";
import { finishFreeDraw, placeBoxAtOrigin } from "../tools";

const TOOLS: { id: ToolId; key: string; label: string; stub?: boolean }[] = [
  { id: "select", key: "V", label: "選擇" },
  { id: "length", key: "L", label: "單支" },
  { id: "frame", key: "F", label: "矩形框架" },
  { id: "box", key: "B", label: "箱體骨架" },
  { id: "free", key: "E", label: "連續繪製" },
  { id: "angle", key: "A", label: "斜角型材" },
  { id: "corner-cut", key: "C", label: "角切割", stub: true },
  { id: "connector", key: "N", label: "添加連接件" },
  { id: "panel", key: "P", label: "層板" },
  { id: "measure", key: "M", label: "量度" },
];

export function ToolDock() {
  const tool = useAppStore((s) => s.tool);
  const params = useAppStore((s) => s.params);
  const setParams = useAppStore((s) => s.setParams);
  const setTool = useAppStore((s) => s.setTool);
  const hoverFace = useAppStore((s) => s.hoverFace);
  const hover = useAppStore((s) => s.hoverPoint);
  const draft = useAppStore((s) => s.draft);
  const paramsUi = renderParams(tool, params, setParams, hoverFace, hover, draft);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== "Tab") return;
      const t = useAppStore.getState().tool;
      if (t !== "length" && t !== "free") return;
      const a = document.getElementById("kaijia-dock-length");
      const b = document.getElementById("kaijia-dock-height");
      if (!a || !b) return;
      const el = ev.target as HTMLElement | null;
      if (el && el !== a && el !== b && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT")) {
        return;
      }
      ev.preventDefault();
      if (document.activeElement === a) b.focus();
      else a.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="tool-dock">
      {paramsUi && <div className="tool-params">{paramsUi}</div>}
      <div className="tool-pills" role="toolbar" aria-label="繪製工具">
        {TOOLS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={tool === t.id ? "on" : t.stub ? "stub" : ""}
            title={t.stub ? `${t.label}（稍後推出）` : `${t.label}（${t.key}）`}
            onClick={() => {
              if (t.stub) {
                useAppStore.getState().setToast("角切割稍後推出，現階段請用斜角型材與單支長度組合。");
                return;
              }
              setTool(t.id);
            }}
          >
            <kbd>{t.key}</kbd>
            <span>{t.stub ? `${t.label} · 稍後` : t.label}</span>
          </button>
        ))}
      </div>
      <p className="later-row">稍後：型材配件、門扇、抽屜</p>
    </div>
  );
}

function renderParams(
  tool: ToolId,
  params: ReturnType<typeof useAppStore.getState>["params"],
  setParams: (p: Partial<typeof params>) => void,
  hoverFace: ReturnType<typeof useAppStore.getState>["hoverFace"],
  hover: ReturnType<typeof useAppStore.getState>["hoverPoint"],
  draft: ReturnType<typeof useAppStore.getState>["draft"],
) {
  if (tool === "select") {
    return (
      <div className="param-row wrap">
        <span className="hint-inline">對齊偏移</span>
        <div className="seg offset-seg">
          {SNAP_PRESETS.map((n) => (
            <button
              key={n}
              type="button"
              className={params.snapStep === n ? "on" : ""}
              onClick={() => setParams({ snapStep: n })}
            >
              {n === 0 ? "無" : n}
            </button>
          ))}
        </div>
        <span className="hint-inline">拖移時按此格點；點畫面參考數字可直接改距離。</span>
      </div>
    );
  }
  if (tool === "length") {
    const autoNeg = negativeFromFace(params.axis, hoverFace?.normal, params.negative);
    let live: number | null = null;
    if (params.lengthMode === "points" && draft?.tool === "length" && draft.start && hover) {
      live = dist(draft.start, hover);
    }
    return (
      <div className="param-stack">
        <div className="param-row">
          <Field label="長度 mm">
            <Num id="kaijia-dock-length" value={params.length} step={0.1} onChange={(n) => setParams({ length: n })} />
          </Field>
          <Field label="標高 mm">
            <Num id="kaijia-dock-height" value={params.workHeight} min={0} step={0.1} onChange={(n) => setParams({ workHeight: n })} />
          </Field>
          <Field label="方式">
            <select
              value={params.lengthMode}
              onChange={(e) => setParams({ lengthMode: e.target.value as "axis" | "points" })}
            >
              <option value="axis">沿軸</option>
              <option value="points">兩點</option>
            </select>
          </Field>
          {params.lengthMode === "axis" && (
            <>
              <Field label="軸">
                <select value={params.axis} onChange={(e) => setParams({ axis: e.target.value as "x" | "y" | "z" })}>
                  <option value="x">X 橫</option>
                  <option value="y">Y 立柱</option>
                  <option value="z">Z 深</option>
                </select>
              </Field>
              <label className="check" title="貼住型材面時會自動向外伸出">
                <input
                  type="checkbox"
                  checked={autoNeg}
                  onChange={(e) => setParams({ negative: e.target.checked })}
                />
                反向
              </label>
            </>
          )}
          <label className="check">
            <input
              type="checkbox"
              checked={params.outerAlign}
              onChange={(e) => setParams({ outerAlign: e.target.checked })}
            />
            外角對齊
          </label>
          {live != null && <span className="live-chip">目前 {live.toFixed(1)} mm</span>}
        </div>
        <p className="hint-inline">標高為離地（Y＝0）。貼面時自動向外伸出。Tab 切換長度／標高。</p>
      </div>
    );
  }
  if (tool === "frame") {
    return (
      <div className="param-row">
        <Field label="寬 mm">
          <Num value={params.frameW} onChange={(n) => setParams({ frameW: n })} />
        </Field>
        <Field label="高／深 mm">
          <Num value={params.frameH} onChange={(n) => setParams({ frameH: n })} />
        </Field>
        <Field label="平面">
          <select
            value={params.framePlane}
            onChange={(e) => setParams({ framePlane: e.target.value as "xz" | "xy" | "yz" })}
          >
            <option value="xz">地面 XZ</option>
            <option value="xy">正面 XY</option>
            <option value="yz">側面 YZ</option>
          </select>
        </Field>
        <span className="hint-inline">點一下外角原點放置。立柱貫穿，橫樑夾在中間。</span>
      </div>
    );
  }
  if (tool === "box") {
    return (
      <div className="param-row wrap">
        <Field label="闊 W">
          <Num value={params.boxW} onChange={(n) => setParams({ boxW: n })} />
        </Field>
        <Field label="高 H">
          <Num value={params.boxH} onChange={(n) => setParams({ boxH: n })} />
        </Field>
        <Field label="深 D">
          <Num value={params.boxD} onChange={(n) => setParams({ boxD: n })} />
        </Field>
        <Field label="腳高">
          <Num value={params.feetHeight} onChange={(n) => setParams({ feetHeight: n })} />
        </Field>
        <Field label="加柱左緣（逗號分隔）">
          <input
            value={params.extraCols}
            onChange={(e) => setParams({ extraCols: e.target.value })}
            placeholder="560"
          />
        </Field>
        <Field label="加樑標高">
          <input
            value={params.extraRails}
            onChange={(e) => setParams({ extraRails: e.target.value })}
            placeholder="400, 800"
          />
        </Field>
        <button type="button" className="text-btn" onClick={() => placeBoxAtOrigin()}>
          放在原點
        </button>
      </div>
    );
  }
  if (tool === "free") {
    return (
      <div className="param-row">
        <Field label="長度 mm">
          <Num id="kaijia-dock-length" value={params.length} step={0.1} onChange={(n) => setParams({ length: n })} />
        </Field>
        <Field label="標高 mm">
          <Num id="kaijia-dock-height" value={params.workHeight} min={0} step={0.1} onChange={(n) => setParams({ workHeight: n })} />
        </Field>
        <span className="hint-inline">連續點選端點，每段貼齊既有面。Enter 結束。Tab 切換長度／標高。</span>
        <button type="button" className="text-btn" onClick={() => finishFreeDraw()}>
          結束此折線
        </button>
      </div>
    );
  }
  if (tool === "angle") {
    return (
      <div className="param-row">
        <Field label="角度吸附">
          <select
            value={String(params.angleStep)}
            onChange={(e) => setParams({ angleStep: Number(e.target.value) })}
          >
            <option value="15">15°</option>
            <option value="30">30°</option>
            <option value="45">45°</option>
            <option value="5">5°</option>
          </select>
        </Field>
        <span className="hint-inline">兩點放置斜向型材。</span>
      </div>
    );
  }
  if (tool === "connector") {
    return (
      <div className="param-row wrap">
        <Field label="連接件">
          <select
            value={params.connectorKind}
            onChange={(e) => setParams({ connectorKind: e.target.value as typeof params.connectorKind })}
          >
            <option value="inner-corner">內置角槽</option>
            <option value="outer-corner">外角碼</option>
            <option value="end-2way">雙通端面</option>
            <option value="end-3way">三通端面</option>
          </select>
        </Field>
        <span className="hint-inline">
          橙色帶＝尚未放連接件，藍色帶＝已有連接件。點接觸帶即可放置或選取。約 90° 的 L／T 接點可放內置角槽；雙通需兩支端面，三通需三支。
        </span>
      </div>
    );
  }
  if (tool === "panel") {
    return (
      <div className="param-row wrap">
        <Field label="方式">
          <select
            value={params.panelMode}
            onChange={(e) => setParams({ panelMode: e.target.value as "size" | "points" })}
          >
            <option value="size">輸入尺寸</option>
            <option value="points">兩角</option>
          </select>
        </Field>
        <Field label="闊">
          <Num value={params.panelW} onChange={(n) => setParams({ panelW: n })} />
        </Field>
        <Field label="深">
          <Num value={params.panelD} onChange={(n) => setParams({ panelD: n })} />
        </Field>
        <Field label="厚">
          <Num value={params.panelT} onChange={(n) => setParams({ panelT: n })} />
        </Field>
        <Field label="物料">
          <select
            value={params.panelMaterial}
            onChange={(e) => setParams({ panelMaterial: e.target.value as "wood" | "acrylic" })}
          >
            <option value="wood">木</option>
            <option value="acrylic">亞克力</option>
          </select>
        </Field>
        <label className="check">
          <input
            type="checkbox"
            checked={params.panelNotches}
            onChange={(e) => setParams({ panelNotches: e.target.checked })}
          />
          柱位缺口
        </label>
      </div>
    );
  }
  if (tool === "measure") {
    return <p className="hint-inline">點型材表面或兩點量度距離（毫米）。量度線會留在場景，可刪除。</p>;
  }
  return <p className="hint-inline">此工具稍後推出。</p>;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

function Num({
  value,
  onChange,
  min = 1,
  step = 1,
  id,
}: {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  step?: number;
  id?: string;
}) {
  return (
    <input
      id={id}
      type="number"
      min={min}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value) || 0)}
    />
  );
}
