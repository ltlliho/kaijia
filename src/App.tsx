import { useEffect } from "react";
import { Viewport } from "./scene/Viewport";
import { persistNow, useAppStore } from "./store";
import { finishFreeDraw } from "./tools";
import { StatusBar } from "./ui/StatusBar";
import { SidePanel } from "./ui/SidePanel";
import { ToolDock } from "./ui/ToolDock";
import { TopBar } from "./ui/TopBar";
import type { ToolId } from "./types";

const KEY_TOOLS: Record<string, ToolId> = {
  v: "select",
  l: "length",
  f: "frame",
  b: "box",
  e: "free",
  a: "angle",
  n: "connector",
  p: "panel",
  m: "measure",
};

function EmptyHint() {
  const n = useAppStore((s) => s.entities.length);
  const tool = useAppStore((s) => s.tool);
  if (n > 0 || tool !== "select") return null;
  return (
    <p className="empty-note">
      從單支型材、矩形框架或箱體骨架開始。亦可於頂列載入 1250 × 1800 × 400 的開放鋁櫃範例。
    </p>
  );
}

export default function App() {
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) {
        return;
      }
      const s = useAppStore.getState();
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "z") {
        ev.preventDefault();
        if (ev.shiftKey) s.redo();
        else s.undo();
        return;
      }
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "y") {
        ev.preventDefault();
        s.redo();
        return;
      }
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "d") {
        ev.preventDefault();
        s.duplicateSelected();
        return;
      }
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "s") {
        ev.preventDefault();
        persistNow();
        s.setToast("已儲存到此瀏覽器");
        return;
      }
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "a") {
        ev.preventDefault();
        s.setSelected(s.entities.map((e) => e.id));
        return;
      }
      if (ev.key === "Delete" || ev.key === "Backspace") {
        ev.preventDefault();
        s.removeSelected();
        return;
      }
      if (ev.key === "Enter") {
        finishFreeDraw();
        return;
      }
      if (ev.key === "Escape") {
        if (s.draft) s.setDraft(null);
        else if (s.selectedIds.length) s.clearSelected();
        else s.setTool("select");
        return;
      }
      const tool = KEY_TOOLS[ev.key.toLowerCase()];
      if (tool && !ev.ctrlKey && !ev.metaKey) s.setTool(tool);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("beforeunload", persistNow);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("beforeunload", persistNow);
    };
  }, []);

  return (
    <div className="app">
      <TopBar />
      <div className="workspace">
        <Viewport />
        <EmptyHint />
        <SidePanel />
        <ToolDock />
      </div>
      <StatusBar />
    </div>
  );
}
