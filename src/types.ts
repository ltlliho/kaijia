export type Vec3 = [number, number, number];

export type Series = "2020" | "3030" | "4040";

/** One of the six faces of a profile, used for hover-ray placement. */
export interface ProfileFace {
  barId: string;
  series: Series;
  origin: Vec3;
  normal: Vec3;
  u: Vec3;
  v: Vec3;
  halfU: number;
  halfV: number;
}
export type Finish = "natural" | "black" | "white";
export type Axis = "x" | "y" | "z";
export type Plane = "xz" | "xy" | "yz";
export type PanelMaterial = "wood" | "acrylic";

export type ConnectorKind = "inner-corner" | "outer-corner" | "end-2way" | "end-3way";

export type ToolId =
  | "select"
  | "length"
  | "frame"
  | "box"
  | "free"
  | "angle"
  | "corner-cut"
  | "connector"
  | "panel"
  | "measure";

export interface ProfileBar {
  id: string;
  kind: "profile";
  series: Series;
  finish: Finish;
  start: Vec3;
  end: Vec3;
}

export interface Connector {
  id: string;
  kind: "connector";
  type: ConnectorKind;
  series: Series;
  finish: Finish;
  position: Vec3;
  axes: Vec3[];
}

export interface Panel {
  id: string;
  kind: "panel";
  material: PanelMaterial;
  thickness: number;
  /** Min corner in XZ; y is the top surface. */
  min: Vec3;
  /** Max corner in XZ; y matches min.y (top). */
  max: Vec3;
  notches: boolean;
}

export interface Foot {
  id: string;
  kind: "foot";
  series: Series;
  position: Vec3;
  height: number;
}

export interface Measure {
  id: string;
  kind: "measure";
  start: Vec3;
  end: Vec3;
}

export type Entity = ProfileBar | Connector | Panel | Foot | Measure;

export interface Design {
  projectName: string;
  series: Series;
  finish: Finish;
  entities: Entity[];
}

export interface BomRow {
  index: number;
  name: string;
  spec: string;
  size: string;
  qty: number;
  unitLength: string;
  totalLength: string;
  note: string;
  taobao: string;
}

export const SERIES_SIZE: Record<Series, number> = {
  2020: 20,
  3030: 30,
  4040: 40,
};

export const FINISH_LABEL: Record<Finish, string> = {
  natural: "本色",
  black: "黑色",
  white: "白色",
};

export const SERIES_LABEL: Record<Series, string> = {
  2020: "2020",
  3030: "3030",
  4040: "4040",
};

export const CONNECTOR_LABEL: Record<ConnectorKind, string> = {
  "inner-corner": "內置角槽",
  "outer-corner": "外角碼",
  "end-2way": "雙通端面",
  "end-3way": "三通端面",
};

export const TAOBAO_NOTE = "店內選款／規格待核對";
