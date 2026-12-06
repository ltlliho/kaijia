import { useEffect, useMemo } from "react";
import { BOM_HEADERS, bomToCsv, computeBom, downloadText } from "../lib/bom";
import { entityLabel, replaceBarLength } from "../lib/construction";
import { barLength } from "../lib/geometry";
import { useAppStore } from "../store";
import type { Entity, Finish, Panel, ProfileBar, Series } from "../types";
import { FINISH_LABEL } from "../types";

export function SidePanel() {
  const tab = useAppStore((s) => s.rightTab);
  return (
    <aside className="side">
      <div className="side-tabs">
        <button type="button" className={tab === "parts" ? "on" : ""} onClick={() => useAppStore.getState().setRightTab("parts")}>
          構件
        </button>
        <button type="button" className={tab === "bom" ? "on" : ""} onClick={() => useAppStore.getState().setRightTab("bom")}>
          物料清單
        </button>
      </div>
      {tab === "parts" ? <PartsTab /> : <BomTab />}
    </aside>
  );
}

function PartsTab() {
  const series = useAppStore((s) => s.series);
  const finish = useAppStore((s) => s.finish);
  const params = useAppStore((s) => s.params);
  const entities = useAppStore((s) => s.entities);
  const selectedIds = useAppStore((s) => s.selectedIds);
  const selected = useMemo(
    () => entities.filter((e) => selectedIds.includes(e.id)),
    [entities, selectedIds],
  );

  useEffect(() => {
    document.querySelector(".entity-list button.on")?.scrollIntoView({ block: "nearest" });
  }, [selectedIds]);

  return (
    <div className="side-body">
      <section>
        <h2>材料</h2>
        <p className="muted">
          歐標方形 T 槽。表面處理只影響外觀，沒有載重或官方價錢。若已選取構件，會一併改其系列／表面。
        </p>
        <div className="seg">
          {(["2020", "3030", "4040"] as Series[]).map((s) => (
            <button key={s} type="button" className={series === s ? "on" : ""} onClick={() => useAppStore.getState().setSeries(s)}>
              {s}
            </button>
          ))}
        </div>
        <div className="seg">
          {(["natural", "black", "white"] as Finish[]).map((f) => (
            <button key={f} type="button" className={finish === f ? "on" : ""} onClick={() => useAppStore.getState().setFinish(f)}>
              {FINISH_LABEL[f]}
            </button>
          ))}
        </div>
        <label className="field">
          <span>格點 mm</span>
          <select
            value={params.snapStep}
            onChange={(e) => useAppStore.getState().setParams({ snapStep: Number(e.target.value) })}
          >
            <option value={10}>10</option>
            <option value={20}>20</option>
            <option value={40}>40</option>
            <option value={50}>50</option>
          </select>
        </label>
        <label className="field">
          <span>工作高度 mm</span>
          <input
            type="number"
            value={params.workHeight}
            onChange={(e) => useAppStore.getState().setParams({ workHeight: Number(e.target.value) || 0 })}
          />
        </label>
      </section>

      <PropertyEditor selected={selected} />

      <section className="grow">
        <h2>場景物件</h2>
        {entities.length === 0 ? (
          <p className="muted">尚未放置構件。可用箱體骨架，或載入範例。</p>
        ) : (
          <ul className="entity-list">
            {entities.map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  className={selectedIds.includes(e.id) ? "on" : ""}
                  onClick={(ev) => useAppStore.getState().setSelected([e.id], ev.shiftKey)}
                >
                  {entityLabel(e)}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function PropertyEditor({ selected }: { selected: Entity[] }) {
  if (selected.length === 0) {
    return (
      <section>
        <h2>內容</h2>
        <p className="muted">未有選取。</p>
      </section>
    );
  }

  const profiles = selected.filter((e): e is ProfileBar => e.kind === "profile");
  const panels = selected.filter((e): e is Panel => e.kind === "panel");
  const connectors = selected.filter((e) => e.kind === "connector");

  return (
    <section>
      <h2>內容 · {selected.length} 件</h2>
      <div className="param-row wrap">
        <button type="button" className="text-btn" onClick={() => useAppStore.getState().duplicateSelected()}>
          複製
        </button>
        <button type="button" className="text-btn danger" onClick={() => useAppStore.getState().removeSelected()}>
          刪除
        </button>
      </div>
      {profiles.length > 0 && (
        <label className="field">
          <span>型材長度 mm</span>
          <input
            type="number"
            defaultValue={Math.round(barLength(profiles[0]))}
            key={profiles.map((p) => p.id).join() + barLength(profiles[0])}
            onBlur={(e) => {
              const n = Number(e.target.value);
              if (!n) return;
              useAppStore.getState().updateEntities(
                profiles.map((p) => p.id),
                (ent) => (ent.kind === "profile" ? replaceBarLength(ent, n) : ent),
              );
            }}
          />
        </label>
      )}
      {panels.length === 1 && <PanelFields panel={panels[0]} />}
      {connectors.length > 0 && <p className="muted">內置角槽可刪除後重新吸附到接點。</p>}
    </section>
  );
}

function PanelFields({ panel }: { panel: Panel }) {
  const id = panel.id;
  return (
    <>
      <label className="field">
        <span>層板闊 mm</span>
        <input
          type="number"
          defaultValue={Math.round(panel.max[0] - panel.min[0])}
          key={`${id}-w`}
          onBlur={(e) => {
            const w = Number(e.target.value);
            if (!w) return;
            useAppStore.getState().updateEntities([id], (ent) => {
              if (ent.kind !== "panel") return ent;
              return { ...ent, max: [ent.min[0] + w, ent.max[1], ent.max[2]] };
            });
          }}
        />
      </label>
      <label className="field">
        <span>層板深 mm</span>
        <input
          type="number"
          defaultValue={Math.round(panel.max[2] - panel.min[2])}
          key={`${id}-d`}
          onBlur={(e) => {
            const d = Number(e.target.value);
            if (!d) return;
            useAppStore.getState().updateEntities([id], (ent) => {
              if (ent.kind !== "panel") return ent;
              return { ...ent, max: [ent.max[0], ent.max[1], ent.min[2] + d] };
            });
          }}
        />
      </label>
      <label className="field">
        <span>厚度 mm</span>
        <input
          type="number"
          defaultValue={panel.thickness}
          key={`${id}-t`}
          onBlur={(e) => {
            const t = Number(e.target.value);
            if (!t) return;
            useAppStore.getState().updateEntities([id], (ent) => (ent.kind === "panel" ? { ...ent, thickness: t } : ent));
          }}
        />
      </label>
      <label className="field">
        <span>物料</span>
        <select
          value={panel.material}
          onChange={(e) => {
            const material = e.target.value as Panel["material"];
            useAppStore.getState().updateEntities([id], (ent) => (ent.kind === "panel" ? { ...ent, material } : ent));
          }}
        >
          <option value="wood">木</option>
          <option value="acrylic">亞克力</option>
        </select>
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={panel.notches}
          onChange={(e) => {
            const notches = e.target.checked;
            useAppStore.getState().updateEntities([id], (ent) => (ent.kind === "panel" ? { ...ent, notches } : ent));
          }}
        />
        柱位缺口
      </label>
    </>
  );
}

function BomTab() {
  const entities = useAppStore((s) => s.entities);
  const projectName = useAppStore((s) => s.projectName);
  const rows = useMemo(() => computeBom(entities), [entities]);
  const profiles = entities.filter((e) => e.kind === "profile");
  const totalLen = profiles.reduce((n, e) => n + (e.kind === "profile" ? Math.round(barLength(e)) : 0), 0);

  return (
    <div className="side-body bom-body">
      <section>
        <h2>物料清單</h2>
        <p className="muted">
          {rows.length} 項 · 型材總長 {totalLen} mm。Taobao 欄留作自行核對，不虛構貨號。
        </p>
        <button
          type="button"
          className="text-btn"
          onClick={() => downloadText(`${projectName || "kaijia"}-bom.csv`, bomToCsv(rows), "text/csv;charset=utf-8")}
        >
          匯出 CSV
        </button>
      </section>
      <div className="bom-scroll">
        {rows.length === 0 ? (
          <p className="muted">清單隨模型即時更新。欄序：{BOM_HEADERS.join("、")}。</p>
        ) : (
          rows.map((r) => (
            <article key={r.index} className="bom-card">
              <h3>
                <span>{r.index}</span>
                {r.name}
              </h3>
              <dl>
                <div>
                  <dt>系列／規格</dt>
                  <dd>{r.spec}</dd>
                </div>
                <div>
                  <dt>尺寸／標高</dt>
                  <dd>{r.size}</dd>
                </div>
                <div>
                  <dt>數量</dt>
                  <dd>{r.qty}</dd>
                </div>
                <div>
                  <dt>單件長度 mm</dt>
                  <dd>{r.unitLength}</dd>
                </div>
                <div>
                  <dt>總長度 mm</dt>
                  <dd>{r.totalLength}</dd>
                </div>
                <div>
                  <dt>備註</dt>
                  <dd>{r.note || "—"}</dd>
                </div>
                <div>
                  <dt>Taobao Link</dt>
                  <dd>{r.taobao}</dd>
                </div>
              </dl>
            </article>
          ))
        )}
      </div>
    </div>
  );
}
