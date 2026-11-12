import { CATEGORIES, OBSTACLE_COLOR, findCatalogItem } from "./catalog";
import { DEFAULT_ROOM_HEIGHT, createFurniture, createOpening, createRoom, defaultSettings, today } from "./defaults";
import { bbox, hingeFromStart, rectPoints, roomEdges, type Edge } from "./geometry";
import type { Furniture, Opening, Project, Room, Vec2 } from "./types";

/** Format of the original 2D canvas application (old-web). */
export interface LegacyItem {
  type: "Polygon" | "Door" | "Window" | "Obsticle";
  points: Vec2[];
  width?: number;
  quadrant?: number;
  data: { id?: string; title?: string; width?: number; height?: number };
}

export interface LegacyRoom {
  name: string;
  data: {
    config: { dimWidth: number; dimHeight: number; padding: number; dimToPx: number };
    items: LegacyItem[];
  };
}

export interface LegacyProject {
  name: string;
  date?: string;
  list: LegacyRoom[];
}

export function isLegacyFormat(json: unknown): json is LegacyProject[] {
  return Array.isArray(json) && json.length > 0 && Array.isArray((json[0] as LegacyProject)?.list);
}

const LAYOUT_GAP = 1;
const LAYOUT_MAX_ROW = 14;
const MIN_ALONG_WALL = 0.05;

/** Legacy pixel coordinates are imprecise – round dimensions to cm and positions to mm. */
const cm = (v: number) => Math.round(v * 100) / 100;
const mm = (v: number) => Math.round(v * 1000) / 1000;

function nearestEdge(edges: Edge[], p: Vec2, filter: (e: Edge) => boolean = () => true): Edge | undefined {
  let best: Edge | undefined;
  let bestDist = Infinity;
  for (const e of edges) {
    if (!filter(e)) continue;
    // Distance to the segment.
    const t = Math.max(0, Math.min(e.length, (p.x - e.a.x) * e.dir.x + (p.y - e.a.y) * e.dir.y));
    const d = Math.hypot(e.a.x + e.dir.x * t - p.x, e.a.y + e.dir.y * t - p.y);
    if (d < bestDist) {
      bestDist = d;
      best = e;
    }
  }
  return best;
}

function along(e: Edge, p: Vec2): number {
  return (p.x - e.a.x) * e.dir.x + (p.y - e.a.y) * e.dir.y;
}

function clampOpening(e: Edge, offset: number, width: number) {
  const w = Math.min(cm(width), e.length);
  return { offset: Math.max(0, Math.min(e.length - w, cm(offset))), width: w };
}

function convertRoom(legacy: LegacyRoom, origin: Vec2, furniture: Furniture[]): Room {
  const cfg = legacy.data.config;
  const toM = (p: Vec2): Vec2 => ({
    x: (p.x - cfg.padding) * cfg.dimToPx + origin.x,
    y: (p.y - cfg.padding) * cfg.dimToPx + origin.y,
  });
  const room = createRoom({
    name: legacy.name,
    x: origin.x,
    y: origin.y,
    points: rectPoints(cfg.dimWidth, cfg.dimHeight),
    height: DEFAULT_ROOM_HEIGHT,
  });
  const edges = roomEdges(room);
  const openings: Opening[] = [];

  for (const item of legacy.data.items ?? []) {
    const pts = item.points.map(toM);
    const box = bbox(pts);
    const center = { x: box.minX + box.width / 2, y: box.minY + box.height / 2 };
    const title = item.data?.title ?? "";

    if (item.type === "Window") {
      const e = nearestEdge(edges, center);
      if (!e) continue;
      const horizontal = Math.abs(e.dir.x) > 0.5;
      const len = horizontal ? box.width : box.height;
      const s = Math.min(along(e, { x: box.minX, y: box.minY }), along(e, { x: box.maxX, y: box.maxY }));
      openings.push(createOpening("window", { wall: e.index, ...clampOpening(e, s, Math.max(len, MIN_ALONG_WALL)) }));
      continue;
    }

    if (item.type === "Door" && pts.length === 3) {
      const hingePt = pts[1];
      const armA = { x: pts[0].x - hingePt.x, y: pts[0].y - hingePt.y };
      const armB = { x: pts[2].x - hingePt.x, y: pts[2].y - hingePt.y };
      const parallel = (e: Edge, v: Vec2) => Math.abs(v.x * e.dir.y - v.y * e.dir.x) < 1e-3 * Math.hypot(v.x, v.y);
      const e = nearestEdge(edges, hingePt, (edge) => parallel(edge, armA) || parallel(edge, armB));
      if (!e) continue;
      const closed = parallel(e, armA) ? armA : armB;
      const open = closed === armA ? armB : armA;
      const width = Math.hypot(closed.x, closed.y);
      const sHinge = along(e, hingePt);
      const sFree = along(e, { x: hingePt.x + closed.x, y: hingePt.y + closed.y });
      const { offset, width: w } = clampOpening(e, Math.min(sHinge, sFree), width);
      const swingIn = open.x * e.outward.x + open.y * e.outward.y < 0;
      openings.push(
        createOpening("door", {
          wall: e.index,
          offset,
          width: w,
          height: 1.97,
          hinge: hingeFromStart(e, sHinge < sFree),
          swing: swingIn ? "in" : "out",
        }),
      );
      continue;
    }

    if (item.type === "Obsticle") {
      furniture.push(
        createFurniture(
          {
            name: title || "Překážka",
            category: CATEGORIES.OBSTACLE,
            shape: "box",
            width: cm(box.width),
            depth: cm(box.height),
            height: DEFAULT_ROOM_HEIGHT,
            elevation: 0,
            color: OBSTACLE_COLOR,
            texture: "none",
            textureScale: 0.6,
          },
          { x: mm(center.x), y: mm(center.y), locked: false },
        ),
      );
      continue;
    }

    if (item.type === "Polygon") {
      const catalog = item.data?.id ? findCatalogItem(item.data.id) : undefined;
      const spec = {
        name: title || catalog?.name || "Nábytek",
        category: catalog?.category ?? CATEGORIES.OTHERS,
        height: catalog?.height ?? 0.8,
        elevation: catalog?.elevation ?? 0,
        color: catalog?.color ?? "#cccccc",
        texture: catalog?.texture ?? "none",
        textureScale: catalog?.textureScale ?? 0.6,
        url: catalog?.url,
      } as const;
      if (pts.length === 4) {
        const dw = item.data?.width ?? box.width;
        const dh = item.data?.height ?? box.height;
        const rotated = Math.abs(dw - dh) > 0.02 && Math.abs(box.width - dh) < Math.abs(box.width - dw);
        furniture.push(
          createFurniture(
            { ...spec, shape: "box", width: cm(dw), depth: cm(dh) },
            { x: mm(center.x), y: mm(center.y), rotation: rotated ? 90 : 0, locked: false },
          ),
        );
      } else {
        furniture.push(
          createFurniture(
            {
              ...spec,
              shape: "polygon",
              width: box.width,
              depth: box.height,
              points: pts.map((p) => ({ x: p.x - box.minX, y: p.y - box.minY })),
            },
            { x: center.x, y: center.y, locked: false },
          ),
        );
      }
    }
  }

  room.openings = openings;
  return room;
}

/** Converts one project of the legacy format. Rooms had no mutual position, they are laid out in rows. */
export function convertLegacyProject(legacy: LegacyProject): Project {
  const rooms: Room[] = [];
  const furniture: Furniture[] = [];
  let x = 0;
  let y = 0;
  let rowDepth = 0;
  for (const legacyRoom of legacy.list ?? []) {
    const cfg = legacyRoom.data?.config;
    if (!cfg) continue;
    if (x > 0 && x + cfg.dimWidth > LAYOUT_MAX_ROW) {
      x = 0;
      y += rowDepth + LAYOUT_GAP;
      rowDepth = 0;
    }
    rooms.push(convertRoom(legacyRoom, { x, y }, furniture));
    x += cfg.dimWidth + LAYOUT_GAP;
    rowDepth = Math.max(rowDepth, cfg.dimHeight);
  }
  return {
    version: 2,
    name: legacy.name,
    date: legacy.date ?? today(),
    settings: defaultSettings(),
    rooms,
    furniture,
    catalog: [],
  };
}
