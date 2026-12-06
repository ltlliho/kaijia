import { useAppStore } from "../store";

export function StatusBar() {
  const toast = useAppStore((s) => s.toast);
  const tool = useAppStore((s) => s.tool);
  const hover = useAppStore((s) => s.hoverPoint);
  const n = useAppStore((s) => s.entities.length);

  return (
    <footer className="statusbar">
      <p className="disclaimer">
        本工具為幾何設計輔助，並非結構、承重或防傾倒之認證計算。
      </p>
      <p className="stat">
        單位 mm · {n} 構件 · {labelTool(tool)}
        {hover ? ` · ${Math.round(hover[0])}, ${Math.round(hover[1])}, ${Math.round(hover[2])}` : ""}
        {tool === "select" ? " · Shift 加選 · Delete 刪除" : ""}
      </p>
      {toast && (
        <button type="button" className="toast" onClick={() => useAppStore.getState().setToast(null)}>
          {toast}
        </button>
      )}
    </footer>
  );
}

function labelTool(id: string): string {
  const map: Record<string, string> = {
    select: "選擇",
    length: "單支",
    frame: "矩形框架",
    box: "箱體骨架",
    free: "連續繪製",
    angle: "斜角型材",
    "corner-cut": "角切割",
    connector: "添加連接件",
    panel: "層板",
    measure: "量度",
  };
  return map[id] ?? id;
}
