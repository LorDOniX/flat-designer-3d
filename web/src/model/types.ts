/** All lengths are in meters. Plan coordinates: x to the right, y "down" (in 3D mapped to +z). */
export interface Vec2 {
  x: number;
  y: number;
}

export type TextureKind = "none" | "wood" | "fabric" | "tiles" | "marble" | "metal" | "image";

export interface Opening {
  id: string;
  type: "door" | "window";
  /** Index of the room polygon edge (edge i goes from points[i] to points[i+1]). */
  wall: number;
  /** Distance from the edge start to the opening start [m]. */
  offset: number;
  width: number;
  height: number;
  /** Height of the opening bottom above floor (0 for doors). */
  sill: number;
  /** Hinge side as seen from inside the room facing the wall. */
  hinge: "left" | "right";
  swing: "in" | "out";
  open: boolean;
}

export interface WallSettings {
  thickness?: number;
  hidden?: boolean;
}

export interface Room {
  id: string;
  name: string;
  x: number;
  y: number;
  /** Interior floor polygon relative to (x, y). */
  points: Vec2[];
  height: number;
  wallThickness: number;
  walls: WallSettings[];
  openings: Opening[];
  floorColor?: string;
  floorTexture?: TextureKind;
}

export type FurnitureShape = "box" | "cylinder" | "polygon";

export interface FurnitureSpec {
  name: string;
  category: string;
  shape: FurnitureShape;
  width: number;
  depth: number;
  height: number;
  /** Bottom of the object above floor (e.g. wall cabinets). */
  elevation: number;
  /** For shape "polygon": footprint relative to the bounding box top-left corner. */
  points?: Vec2[];
  color: string;
  texture: TextureKind;
  textureImage?: string;
  /** Size of one texture tile [m]. */
  textureScale: number;
  url?: string;
}

export interface Furniture extends FurnitureSpec {
  id: string;
  /** Center of the bounding box. */
  x: number;
  y: number;
  /** Degrees, clockwise in the top view. */
  rotation: number;
  locked: boolean;
}

export interface CatalogItem extends FurnitureSpec {
  id: string;
}

export interface Underlay {
  image: string;
  x: number;
  y: number;
  /** Real width of the image [m]; height follows the image aspect ratio. */
  width: number;
  opacity: number;
  visible: boolean;
}

export interface Settings {
  colors: {
    floor: string;
    wall: string;
    window: string;
    door: string;
  };
  /** Snap step for moving [m]. */
  grid: number;
}

export interface Project {
  version: 2;
  name: string;
  date: string;
  settings: Settings;
  rooms: Room[];
  furniture: Furniture[];
  catalog: CatalogItem[];
  underlay?: Underlay;
}

export type Selection =
  | { kind: "room"; id: string }
  | { kind: "furniture"; id: string }
  | { kind: "opening"; roomId: string; id: string }
  | null;
