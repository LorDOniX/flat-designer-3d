import { furnitureFootprint, outsideArea, roomWorldPoints, bbox, roundTo } from "./geometry";
import type { Furniture, Room, Vec2 } from "./types";

const AREA_EPS = 1e-5;

/**
 * Locked furniture must stay inside the room floors. A move is also accepted when it does not
 * increase the part outside (so an item that is already outside can be pushed back in).
 */
export function canPlace(f: Furniture, rooms: Room[], pos: Vec2, rotation = f.rotation): boolean {
  if (!f.locked) return true;
  const next = outsideArea(furnitureFootprint(f, pos, rotation), rooms);
  if (next < AREA_EPS) return true;
  const current = outsideArea(furnitureFootprint(f), rooms);
  return next <= current + AREA_EPS;
}

/** Furthest valid point on the segment from the current position towards `to` (binary search). */
function furthest(f: Furniture, rooms: Room[], from: Vec2, to: Vec2): Vec2 {
  const at = (t: number) => ({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
  if (canPlace(f, rooms, to)) return to;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    if (canPlace(f, rooms, at(mid))) lo = mid;
    else hi = mid;
  }
  const p = at(lo);
  // Prefer a millimetre-rounded position when it is still valid.
  const rounded = { x: Math.round(p.x * 1000) / 1000, y: Math.round(p.y * 1000) / 1000 };
  return canPlace(f, rooms, rounded) ? rounded : p;
}

/** Full move when possible, otherwise slides along walls as far as the lock allows. */
export function constrainMove(f: Furniture, rooms: Room[], target: Vec2): Vec2 {
  if (canPlace(f, rooms, target)) return target;
  const start = { x: f.x, y: f.y };
  const afterX = furthest(f, rooms, start, { x: target.x, y: start.y });
  return furthest(f, rooms, afterX, { x: afterX.x, y: target.y });
}

const SNAP_DISTANCE = 0.2;

/**
 * Room position snapping: aligns the room bounding box to other rooms so that the gap between
 * them equals the wall thickness (walls of both rooms then coincide) or the edges line up.
 */
export function snapRoom(room: Room, rooms: Room[], target: Vec2, grid: number): Vec2 {
  const local = bbox(room.points);
  const result = { x: roundTo(target.x, grid), y: roundTo(target.y, grid) };
  let bestX = SNAP_DISTANCE;
  let bestY = SNAP_DISTANCE;
  for (const other of rooms) {
    if (other.id === room.id) continue;
    const ob = bbox(roomWorldPoints(other));
    const gap = Math.max(room.wallThickness, other.wallThickness);
    const minX = target.x + local.minX;
    const maxX = target.x + local.maxX;
    const minY = target.y + local.minY;
    const maxY = target.y + local.maxY;
    const xCandidates = [
      [ob.maxX + gap, minX],
      [ob.minX, minX],
      [ob.minX - gap, maxX],
      [ob.maxX, maxX],
    ];
    const yCandidates = [
      [ob.maxY + gap, minY],
      [ob.minY, minY],
      [ob.minY - gap, maxY],
      [ob.maxY, maxY],
    ];
    for (const [want, have] of xCandidates) {
      const d = Math.abs(want - have);
      if (d < bestX) {
        bestX = d;
        result.x = target.x + (want - have);
      }
    }
    for (const [want, have] of yCandidates) {
      const d = Math.abs(want - have);
      if (d < bestY) {
        bestY = d;
        result.y = target.y + (want - have);
      }
    }
  }
  return result;
}
