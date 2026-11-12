import { createFurniture, createRoom, uid } from "../model/defaults";
import { bbox, centroid, pointInPolygon, roomWorldPoints } from "../model/geometry";
import { canPlace } from "../model/placement";
import type { Store } from "../model/store";
import type { FurnitureSpec, Project, Room, Vec2 } from "../model/types";
import { toast } from "./dom";

function roomOfPoint(project: Project, p: Vec2): Room | undefined {
  return project.rooms.find((r) => pointInPolygon(p, roomWorldPoints(r)));
}

/** Where new furniture goes: selected room, room of the selected item, or the first room. */
export function placementPoint(store: Store): Vec2 {
  const { project, selection } = store;
  let room: Room | undefined;
  if (selection?.kind === "room" || selection?.kind === "opening") {
    room = store.room(selection.kind === "room" ? selection.id : selection.roomId);
  } else if (selection?.kind === "furniture") {
    const f = store.furniture(selection.id);
    if (f) room = roomOfPoint(project, f);
  }
  room ??= project.rooms[0];
  return room ? centroid(roomWorldPoints(room)) : { x: 0, y: 0 };
}

export function addFurniture(store: Store, spec: FurnitureSpec) {
  const at = placementPoint(store);
  const f = createFurniture(spec, { x: Math.round(at.x * 100) / 100, y: Math.round(at.y * 100) / 100 });
  store.update((p) => p.furniture.push(f));
  store.select({ kind: "furniture", id: f.id });
}

export function deleteSelection(store: Store) {
  const sel = store.selection;
  if (!sel) return;
  if (sel.kind === "furniture") {
    store.update((p) => {
      p.furniture = p.furniture.filter((f) => f.id !== sel.id);
    });
  } else if (sel.kind === "opening") {
    store.update((p) => {
      const room = p.rooms.find((r) => r.id === sel.roomId);
      if (room) room.openings = room.openings.filter((o) => o.id !== sel.id);
    });
    store.select({ kind: "room", id: sel.roomId });
  } else if (sel.kind === "room") {
    const room = store.room(sel.id);
    if (room && confirm(`Smazat místnost „${room.name}“?`)) {
      store.update((p) => {
        p.rooms = p.rooms.filter((r) => r.id !== sel.id);
      });
    }
  }
}

export function duplicateSelection(store: Store) {
  const sel = store.selection;
  if (sel?.kind !== "furniture") return;
  const f = store.furniture(sel.id);
  if (!f) return;
  const copy = { ...structuredClone(f), id: uid("f"), x: f.x + 0.2, y: f.y + 0.2, locked: false };
  store.update((p) => p.furniture.push(copy));
  store.select({ kind: "furniture", id: copy.id });
}

export function rotateSelection(store: Store, delta: number) {
  const sel = store.selection;
  if (sel?.kind !== "furniture") return;
  const f = store.furniture(sel.id);
  if (!f) return;
  const rotation = (((f.rotation + delta) % 360) + 360) % 360;
  if (!canPlace(f, store.project.rooms, f, rotation)) {
    toast("Zamčený předmět se po otočení nevejde – odemkněte ho (L) nebo posuňte.", "error");
    return;
  }
  store.update(() => {
    f.rotation = rotation;
  });
}

export function moveRoom(project: Project, room: Room, dx: number, dy: number) {
  const pts = roomWorldPoints(room);
  for (const f of project.furniture) {
    if (pointInPolygon(f, pts)) {
      f.x += dx;
      f.y += dy;
    }
  }
  room.x += dx;
  room.y += dy;
}

export function nudgeSelection(store: Store, dx: number, dy: number) {
  const sel = store.selection;
  if (sel?.kind === "furniture") {
    const f = store.furniture(sel.id);
    if (!f) return;
    const target = { x: f.x + dx, y: f.y + dy };
    if (!canPlace(f, store.project.rooms, target)) {
      toast("Zamčený předmět nelze posunout mimo zdi.", "error");
      return;
    }
    store.update(() => {
      f.x = Math.round(target.x * 1000) / 1000;
      f.y = Math.round(target.y * 1000) / 1000;
    });
  } else if (sel?.kind === "room") {
    store.update((p) => {
      const room = p.rooms.find((r) => r.id === sel.id);
      if (room) moveRoom(p, room, dx, dy);
    });
  }
}

export function toggleLock(store: Store) {
  const sel = store.selection;
  if (sel?.kind !== "furniture") return;
  store.update((p) => {
    const f = p.furniture.find((x) => x.id === sel.id);
    if (f) f.locked = !f.locked;
  });
}

/** Adds a room to the right of the existing ones. */
export function addRoom(store: Store, name: string, points: Vec2[]) {
  const all = store.project.rooms.flatMap((r) => roomWorldPoints(r));
  const b = all.length ? bbox(all) : null;
  const room = createRoom({ name, points, x: b ? Math.round((b.maxX + 1) * 100) / 100 : 0, y: b ? Math.round(b.minY * 100) / 100 : 0 });
  store.update((p) => p.rooms.push(room));
  store.select({ kind: "room", id: room.id });
  return room;
}
