import { create } from "zustand";
import type { DimEdit } from "../lib/dimensions";

export type OverlayKind = "dim" | "offset" | "toolbar" | "live";

export interface OverlayItem {
  id: string;
  x: number;
  y: number;
  text: string;
  kind: OverlayKind;
  edit?: DimEdit;
}

interface OverlayState {
  items: OverlayItem[];
  setItems: (items: OverlayItem[]) => void;
}

export const useOverlay = create<OverlayState>((set) => ({
  items: [],
  setItems: (items) => set({ items }),
}));
