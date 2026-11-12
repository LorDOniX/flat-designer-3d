import { rectPoints } from "./geometry";
import type { Furniture, FurnitureSpec, Opening, Project, Room } from "./types";

export const DEFAULT_ROOM_HEIGHT = 2.6;
export const DEFAULT_WALL = 0.1;

export function uid(prefix = ""): string {
  return prefix + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
}

export function today(): string {
  return new Intl.DateTimeFormat("cs-CZ").format(new Date());
}

export function defaultSettings(): Project["settings"] {
  return {
    colors: {
      floor: "#9a9a9a",
      wall: "#ffffff",
      window: "#3d8bfd",
      door: "#b98a5e",
    },
    grid: 0.01,
  };
}

export function createRoom(partial: Partial<Room> = {}): Room {
  const points = partial.points ?? rectPoints(4, 3);
  return {
    id: uid("r"),
    name: "Místnost",
    x: 0,
    y: 0,
    height: DEFAULT_ROOM_HEIGHT,
    wallThickness: DEFAULT_WALL,
    openings: [],
    ...partial,
    points,
    walls: partial.walls ?? points.map(() => ({})),
  };
}

export function createProject(name = "Nový byt"): Project {
  return {
    version: 2,
    name,
    date: today(),
    settings: defaultSettings(),
    rooms: [createRoom({ name: "Obývák", points: rectPoints(4.5, 4) })],
    furniture: [],
    catalog: [],
  };
}

export function createOpening(type: Opening["type"], partial: Partial<Opening> = {}): Opening {
  const isDoor = type === "door";
  return {
    id: uid("o"),
    type,
    wall: 0,
    offset: 0.3,
    width: isDoor ? 0.8 : 1.2,
    height: isDoor ? 1.97 : 1.4,
    sill: isDoor ? 0 : 0.9,
    hinge: "left",
    swing: "in",
    open: false,
    ...partial,
  };
}

export function createFurniture(spec: FurnitureSpec, partial: Partial<Furniture> = {}): Furniture {
  return {
    ...structuredClone(spec),
    id: uid("f"),
    x: 0,
    y: 0,
    rotation: 0,
    locked: true,
    ...partial,
  };
}

/** Fills missing fields so older / hand-edited files still load. */
export function normalizeProject(raw: Partial<Project>): Project {
  const base = createProject(raw.name ?? "Projekt");
  const settings = { ...base.settings, ...raw.settings, colors: { ...base.settings.colors, ...raw.settings?.colors } };
  const rooms = (raw.rooms ?? []).map((r) => {
    const room = createRoom({ ...r, id: r.id ?? uid("r") });
    room.walls = room.points.map((_, i) => room.walls[i] ?? {});
    room.openings = (r.openings ?? []).map((o) => createOpening(o.type ?? "window", o));
    return room;
  });
  const furnitureDefaults: FurnitureSpec = {
    name: "Nábytek",
    category: "Ostatní",
    shape: "box",
    width: 1,
    depth: 1,
    height: 1,
    elevation: 0,
    color: "#cccccc",
    texture: "none",
    textureScale: 0.6,
  };
  const furniture = (raw.furniture ?? []).map((f: Partial<Furniture>) =>
    createFurniture(
      { ...furnitureDefaults, ...f },
      { id: f.id ?? uid("f"), x: f.x ?? 0, y: f.y ?? 0, rotation: f.rotation ?? 0, locked: f.locked ?? true },
    ),
  );
  return {
    version: 2,
    name: raw.name ?? base.name,
    date: raw.date ?? base.date,
    settings,
    rooms,
    furniture,
    catalog: raw.catalog ?? [],
    underlay: raw.underlay,
  };
}
