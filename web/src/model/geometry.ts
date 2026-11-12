import polygonClipping, { type MultiPolygon, type Polygon as PcPolygon } from "polygon-clipping";
import type { Furniture, Opening, Room, Vec2 } from "./types";

export const EPS = 1e-6;

export function signedArea(points: Vec2[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

export function polygonArea(points: Vec2[]): number {
  return Math.abs(signedArea(points));
}

export function bbox(points: Vec2[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

export function centroid(points: Vec2[]): Vec2 {
  const a = signedArea(points);
  if (Math.abs(a) < EPS) {
    const b = bbox(points);
    return { x: b.minX + b.width / 2, y: b.minY + b.height / 2 };
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const q = points[(i + 1) % points.length];
    const f = p.x * q.y - q.x * p.y;
    cx += (p.x + q.x) * f;
    cy += (p.y + q.y) * f;
  }
  return { x: cx / (6 * a), y: cy / (6 * a) };
}

export function pointInPolygon(p: Vec2, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

export function roomWorldPoints(room: Room): Vec2[] {
  return room.points.map((p) => ({ x: p.x + room.x, y: p.y + room.y }));
}

export interface Edge {
  index: number;
  a: Vec2;
  b: Vec2;
  /** Unit direction a -> b. */
  dir: Vec2;
  length: number;
  /** Unit normal pointing out of the room. */
  outward: Vec2;
  thickness: number;
  hidden: boolean;
}

export function roomEdges(room: Room): Edge[] {
  const pts = roomWorldPoints(room);
  // With positive signed area (x right, y down) the outside is on the (dir.y, -dir.x) side.
  const orientation = signedArea(pts) >= 0 ? 1 : -1;
  return pts.map((a, index) => {
    const b = pts[(index + 1) % pts.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy) || EPS;
    const dir = { x: dx / length, y: dy / length };
    const outward = { x: dir.y * orientation, y: -dir.x * orientation };
    const ws = room.walls[index] ?? {};
    return {
      index,
      a,
      b,
      dir,
      length,
      outward,
      thickness: ws.hidden ? 0 : (ws.thickness ?? room.wallThickness),
      hidden: !!ws.hidden,
    };
  });
}

function lineIntersection(p: Vec2, d: Vec2, q: Vec2, e: Vec2): Vec2 | null {
  const den = d.x * e.y - d.y * e.x;
  if (Math.abs(den) < 1e-9) {
    return null;
  }
  const t = ((q.x - p.x) * e.y - (q.y - p.y) * e.x) / den;
  return { x: p.x + d.x * t, y: p.y + d.y * t };
}

/** Outer (mitered) wall corner at the start of each edge. */
export function outerCorners(edges: Edge[]): Vec2[] {
  return edges.map((edge, i) => {
    const prev = edges[(i - 1 + edges.length) % edges.length];
    const p1 = { x: prev.a.x + prev.outward.x * prev.thickness, y: prev.a.y + prev.outward.y * prev.thickness };
    const p2 = { x: edge.a.x + edge.outward.x * edge.thickness, y: edge.a.y + edge.outward.y * edge.thickness };
    const fallback = p2;
    const hit = lineIntersection(p1, prev.dir, p2, edge.dir);
    if (!hit) {
      return fallback;
    }
    const maxT = Math.max(prev.thickness, edge.thickness);
    if (Math.hypot(hit.x - edge.a.x, hit.y - edge.a.y) > maxT * 4 + EPS) {
      return fallback;
    }
    return hit;
  });
}

export function pointOnEdge(edge: Edge, s: number, out = 0): Vec2 {
  return {
    x: edge.a.x + edge.dir.x * s + edge.outward.x * out,
    y: edge.a.y + edge.dir.y * s + edge.outward.y * out,
  };
}

/** Right-hand direction for a viewer standing inside the room facing the wall. */
export function viewerRight(edge: Edge): Vec2 {
  return { x: -edge.outward.y, y: edge.outward.x };
}

/** True when the door hinge is at the opening end closer to the edge start. */
export function hingeAtStart(edge: Edge, hinge: Opening["hinge"]): boolean {
  const right = viewerRight(edge);
  const dirIsRight = edge.dir.x * right.x + edge.dir.y * right.y > 0;
  // When the edge runs to the viewer's right, its start is on the viewer's left.
  return dirIsRight ? hinge === "left" : hinge === "right";
}

export function hingeFromStart(edge: Edge, atStart: boolean): Opening["hinge"] {
  return hingeAtStart(edge, "left") === atStart ? "left" : "right";
}

export interface HoleInterval {
  s0: number;
  s1: number;
  y0: number;
  y1: number;
}

/**
 * Openings that cut the given edge: its own openings plus openings of other rooms whose
 * wall coincides with this one (shared wall between two adjacent rooms).
 */
export function edgeHoles(rooms: Room[], room: Room, edge: Edge): HoleInterval[] {
  const holes: HoleInterval[] = [];
  for (const o of room.openings) {
    if (o.wall === edge.index) {
      holes.push({ s0: o.offset, s1: o.offset + o.width, y0: o.sill, y1: o.sill + o.height });
    }
  }
  for (const other of rooms) {
    if (other.id === room.id || !other.openings.length) {
      continue;
    }
    const otherEdges = roomEdges(other);
    for (const o of other.openings) {
      const oe = otherEdges[o.wall];
      if (!oe) {
        continue;
      }
      // Opposite walls facing each other.
      const dot = oe.dir.x * edge.dir.x + oe.dir.y * edge.dir.y;
      if (dot > -0.999) {
        continue;
      }
      // Distance between the two wall lines measured along our outward normal.
      const dist = (oe.a.x - edge.a.x) * edge.outward.x + (oe.a.y - edge.a.y) * edge.outward.y;
      const maxGap = Math.max(edge.thickness, oe.thickness) + 0.02;
      if (dist < -0.02 || dist > maxGap) {
        continue;
      }
      const p0 = pointOnEdge(oe, o.offset);
      const p1 = pointOnEdge(oe, o.offset + o.width);
      const s0 = (p0.x - edge.a.x) * edge.dir.x + (p0.y - edge.a.y) * edge.dir.y;
      const s1 = (p1.x - edge.a.x) * edge.dir.x + (p1.y - edge.a.y) * edge.dir.y;
      const lo = Math.max(0, Math.min(s0, s1));
      const hi = Math.min(edge.length, Math.max(s0, s1));
      if (hi - lo > EPS) {
        holes.push({ s0: lo, s1: hi, y0: o.sill, y1: o.sill + o.height });
      }
    }
  }
  return holes;
}

export interface WallPiece {
  /** Footprint quad in plan coordinates. */
  footprint: Vec2[];
  y0: number;
  y1: number;
}

/** Splits one wall edge into solid prisms around the holes. */
export function wallPieces(edge: Edge, corners: { start: Vec2; end: Vec2 }, holes: HoleInterval[], height: number): WallPiece[] {
  if (edge.hidden || edge.thickness <= EPS) {
    return [];
  }
  const breaks = new Set<number>([0, edge.length]);
  for (const h of holes) {
    breaks.add(Math.min(Math.max(h.s0, 0), edge.length));
    breaks.add(Math.min(Math.max(h.s1, 0), edge.length));
  }
  const sorted = [...breaks].sort((a, b) => a - b);
  const outerAt = (s: number): Vec2 => {
    if (s <= EPS) return corners.start;
    if (s >= edge.length - EPS) return corners.end;
    return pointOnEdge(edge, s, edge.thickness);
  };
  const pieces: WallPiece[] = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const s0 = sorted[i];
    const s1 = sorted[i + 1];
    if (s1 - s0 < EPS) continue;
    const mid = (s0 + s1) / 2;
    const cuts = holes
      .filter((h) => h.s0 < mid && h.s1 > mid)
      .map((h) => [Math.max(0, h.y0), Math.min(height, h.y1)] as const)
      .filter(([a, b]) => b > a)
      .sort((a, b) => a[0] - b[0]);
    const footprint = [pointOnEdge(edge, s0), pointOnEdge(edge, s1), outerAt(s1), outerAt(s0)];
    let y = 0;
    for (const [c0, c1] of cuts) {
      if (c0 > y + EPS) {
        pieces.push({ footprint, y0: y, y1: c0 });
      }
      y = Math.max(y, c1);
    }
    if (height > y + EPS) {
      pieces.push({ footprint, y0: y, y1: height });
    }
  }
  return pieces;
}

export function rotatePoint(p: Vec2, deg: number): Vec2 {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
}

/** Local footprint centered on the bounding box center (not rotated). */
export function localFootprint(f: Pick<Furniture, "shape" | "width" | "depth" | "points">): Vec2[] {
  const hw = f.width / 2;
  const hd = f.depth / 2;
  if (f.shape === "polygon" && f.points && f.points.length >= 3) {
    return f.points.map((p) => ({ x: p.x - hw, y: p.y - hd }));
  }
  if (f.shape === "cylinder") {
    const n = 32;
    return Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      return { x: Math.cos(a) * hw, y: Math.sin(a) * hd };
    });
  }
  return [
    { x: -hw, y: -hd },
    { x: hw, y: -hd },
    { x: hw, y: hd },
    { x: -hw, y: hd },
  ];
}

export function furnitureFootprint(f: Furniture, at?: Vec2, rotation?: number): Vec2[] {
  const pos = at ?? f;
  const rot = rotation ?? f.rotation;
  return localFootprint(f).map((p) => {
    const r = rotatePoint(p, rot);
    return { x: r.x + pos.x, y: r.y + pos.y };
  });
}

function toPc(points: Vec2[]): PcPolygon {
  const ring = points.map((p) => [p.x, p.y] as [number, number]);
  return [ring];
}

export function multiPolygonArea(mp: MultiPolygon): number {
  let sum = 0;
  for (const poly of mp) {
    poly.forEach((ring, i) => {
      const a = polygonArea(ring.map(([x, y]) => ({ x, y })));
      sum += i === 0 ? a : -a;
    });
  }
  return sum;
}

/** Part of a footprint that lies outside all room floors. */
export function outsideRegion(footprint: Vec2[], rooms: Room[]): MultiPolygon {
  const floors = rooms.filter((r) => r.points.length >= 3).map((r) => toPc(roomWorldPoints(r)));
  if (!floors.length) {
    return [toPc(footprint)];
  }
  try {
    return polygonClipping.difference(toPc(footprint), ...floors);
  } catch {
    return [];
  }
}

export function outsideArea(footprint: Vec2[], rooms: Room[]): number {
  return multiPolygonArea(outsideRegion(footprint, rooms));
}

export function roundTo(value: number, step: number): number {
  if (step <= 0) return value;
  return Math.round(value / step) * step;
}

export function fmt(value: number, digits = 2): string {
  return (Math.round(value * 10 ** digits) / 10 ** digits).toLocaleString("cs-CZ", {
    maximumFractionDigits: digits,
  });
}

export function rectPoints(width: number, depth: number): Vec2[] {
  return [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: depth },
    { x: 0, y: depth },
  ];
}

/** L shape: full width at the bottom, the top part has width `topWidth` on the left. */
export function lShapePoints(width: number, depth: number, topWidth: number, bottomDepth: number): Vec2[] {
  return [
    { x: 0, y: 0 },
    { x: topWidth, y: 0 },
    { x: topWidth, y: depth - bottomDepth },
    { x: width, y: depth - bottomDepth },
    { x: width, y: depth },
    { x: 0, y: depth },
  ];
}

export function uShapePoints(width: number, depth: number, leftWidth: number, rightWidth: number, bottomDepth: number): Vec2[] {
  return [
    { x: 0, y: 0 },
    { x: leftWidth, y: 0 },
    { x: leftWidth, y: depth - bottomDepth },
    { x: width - rightWidth, y: depth - bottomDepth },
    { x: width - rightWidth, y: 0 },
    { x: width, y: 0 },
    { x: width, y: depth },
    { x: 0, y: depth },
  ];
}
