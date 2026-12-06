import { useRef } from "react";
import { buildOpenCabinetExample } from "../lib/example";
import { downloadText, bomToCsv, computeBom } from "../lib/bom";
import { exportDesignJson, parseDesignFile } from "../lib/persist";
import { persistNow, useAppStore } from "../store";

export function TopBar() {
  const projectName = useAppStore((s) => s.projectName);
  const past = useAppStore((s) => s.past);
  const future = useAppStore((s) => s.future);
  const fileRef = useRef<HTMLInputElement>(null);

  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-mark">開架</span>
        <span className="brand-sub">鋁型材立體設計</span>
      </div>

      <label className="project-name">
        <span>專案</span>
        <input
          value={projectName}
          onChange={(e) => useAppStore.getState().setProjectName(e.target.value)}
          aria-label="專案名稱"
        />
      </label>

      <div className="topbar-group">
        <button type="button" disabled={past.length === 0} onClick={() => useAppStore.getState().undo()}>
          復原
        </button>
        <button type="button" disabled={future.length === 0} onClick={() => useAppStore.getState().redo()}>
          重做
        </button>
      </div>

      <div className="topbar-group">
        <button type="button" onClick={() => useAppStore.getState().requestView("reset")}>
          重設視角
        </button>
        <button type="button" onClick={() => useAppStore.getState().requestView("frame")}>
          顯示全部
        </button>
      </div>

      <div className="topbar-spacer" />

      <div className="topbar-group">
        <button
          type="button"
          onClick={() => {
            persistNow();
            useAppStore.getState().setToast("已儲存到此瀏覽器");
          }}
        >
          儲存到瀏覽器
        </button>
        <button
          type="button"
          onClick={() => {
            persistNow();
            const design = useAppStore.getState().snapshot();
            downloadText(
              `${design.projectName || "kaijia"}.json`,
              exportDesignJson(design),
              "application/json",
            );
          }}
        >
          匯出 JSON
        </button>
        <button type="button" onClick={() => fileRef.current?.click()}>
          匯入 JSON
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            try {
              const text = await file.text();
              const design = parseDesignFile(JSON.parse(text));
              useAppStore.getState().replaceDesign(design);
              useAppStore.getState().requestView("frame");
              useAppStore.getState().setToast("已匯入設計");
            } catch (err) {
              useAppStore.getState().setToast(err instanceof Error ? err.message : "匯入失敗");
            }
          }}
        />
        <button
          type="button"
          onClick={() => {
            const { name, entities } = buildOpenCabinetExample();
            const s = useAppStore.getState();
            s.replaceDesign({
              projectName: name,
              series: "4040",
              finish: "natural",
              entities,
            });
            s.requestView("frame");
            s.setRightTab("bom");
            s.setToast("已載入開放鋁櫃範例（1250 × 1800 × 400）");
          }}
        >
          載入範例
        </button>
        <button
          type="button"
          className="ghost"
          onClick={() => {
            const rows = computeBom(useAppStore.getState().entities);
            downloadText(
              `${useAppStore.getState().projectName || "kaijia"}-bom.csv`,
              bomToCsv(rows),
              "text/csv;charset=utf-8",
            );
          }}
        >
          匯出 CSV
        </button>
      </div>
    </header>
  );
}
