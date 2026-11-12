import * as THREE from "three";
import type { MultiPolygon } from "polygon-clipping";
import {
  centroid,
  edgeHoles,
  hingeAtStart,
  localFootprint,
  outerCorners,
  pointOnEdge,
  roomEdges,
  roomWorldPoints,
  signedArea,
  wallPieces,
  type Edge,
} from "../model/geometry";
import type { Furniture, Opening, Room, Settings, Vec2 } from "../model/types";
import { getTexture } from "./textures";

export type PickData =
  | { pick: "room"; id: string }
  | { pick: "furniture"; id: string }
  | { pick: "door"; roomId: string; id: string }
  | { pick: "window"; roomId: string; id: string };

/** Vertical prism: plan polygon (x, y→z) extruded from y0 to y1. */
export function prismGeometry(outer: Vec2[], y0: number, y1: number, holes: Vec2[][] = []): THREE.BufferGeometry {
  const pos: number[] = [];
  const all = [outer, ...holes].flat();
  const faces = THREE.ShapeUtils.triangulateShape(
    outer.map((p) => new THREE.Vector2(p.x, p.y)),
    holes.map((h) => h.map((p) => new THREE.Vector2(p.x, p.y))),
  );
  for (const [ia, ib, ic] of faces) {
    const a = all[ia];
    const b = all[ib];
    const c = all[ic];
    const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    // Top face must have cross < 0 to face +Y (see x/z handedness), bottom the opposite.
    const [tb, tc] = cross < 0 ? [b, c] : [c, b];
    pos.push(a.x, y1, a.y, tb.x, y1, tb.y, tc.x, y1, tc.y);
    pos.push(a.x, y0, a.y, tc.x, y0, tc.y, tb.x, y0, tb.y);
  }
  const rings: [Vec2[], boolean][] = [[outer, false], ...holes.map((h) => [h, true] as [Vec2[], boolean])];
  for (const [ring, isHole] of rings) {
    const area = signedArea(ring);
    const flip = isHole ? area < 0 : area > 0;
    for (let i = 0; i < ring.length; i++) {
      let p = ring[i];
      let q = ring[(i + 1) % ring.length];
      if (flip) [p, q] = [q, p];
      pos.push(p.x, y0, p.y, q.x, y0, q.y, q.x, y1, q.y);
      pos.push(p.x, y0, p.y, q.x, y1, q.y, p.x, y1, p.y);
    }
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geom.computeVertexNormals();
  return geom;
}

/** Box-projected UVs in meters so textures keep their real scale on any object size. */
export function applyWorldUV(geom: THREE.BufferGeometry, tile: number) {
  const p = geom.getAttribute("position");
  const n = geom.getAttribute("normal");
  const uv = new Float32Array(p.count * 2);
  const s = 1 / Math.max(tile, 0.01);
  for (let i = 0; i < p.count; i++) {
    const nx = Math.abs(n.getX(i));
    const ny = Math.abs(n.getY(i));
    const nz = Math.abs(n.getZ(i));
    let u: number;
    let v: number;
    if (ny >= nx && ny >= nz) {
      u = p.getX(i);
      v = p.getZ(i);
    } else if (nx >= nz) {
      u = p.getZ(i);
      v = p.getY(i);
    } else {
      u = p.getX(i);
      v = p.getY(i);
    }
    uv[i * 2] = u * s;
    uv[i * 2 + 1] = v * s;
  }
  geom.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

function yawFromDir(d: Vec2): number {
  return Math.atan2(-d.y, d.x);
}

export interface RoomBuild {
  group: THREE.Group;
  doors: THREE.Object3D[];
}

export interface RoomBuildOptions {
  /** null = walls hidden. */
  wallLimit: number | null;
  transparentWalls?: boolean;
  doorAnimation?: Map<string, number>;
}

export function buildRoom(room: Room, rooms: Room[], settings: Settings, opts: RoomBuildOptions): RoomBuild {
  const group = new THREE.Group();
  group.name = `room-${room.id}`;
  const doors: THREE.Object3D[] = [];
  const pts = roomWorldPoints(room);
  if (pts.length < 3) return { group, doors };

  // Floor
  const floorTex = getTexture(room.floorTexture ?? "none");
  const floorGeom = prismGeometry(pts, -0.05, 0);
  applyWorldUV(floorGeom, room.floorTexture === "tiles" ? 0.6 : 1.2);
  const floor = new THREE.Mesh(
    floorGeom,
    new THREE.MeshStandardMaterial({ color: room.floorColor ?? settings.colors.floor, map: floorTex, roughness: 0.95 }),
  );
  floor.receiveShadow = true;
  floor.userData = { pick: "room", id: room.id } satisfies PickData;
  group.add(floor);

  if (opts.wallLimit === null) return { group, doors };

  const height = Math.min(room.height, opts.wallLimit);
  const edges = roomEdges(room);
  const corners = outerCorners(edges);
  const transparent = !!opts.transparentWalls;
  const wallMat = new THREE.MeshStandardMaterial({
    color: settings.colors.wall,
    roughness: 0.9,
    transparent,
    opacity: transparent ? 0.22 : 1,
    // Without depth writes the furniture behind see-through walls stays visible.
    depthWrite: !transparent,
  });
  for (const edge of edges) {
    const holes = edgeHoles(rooms, room, edge);
    const pieces = wallPieces(edge, { start: corners[edge.index], end: corners[(edge.index + 1) % edges.length] }, holes, height);
    for (const piece of pieces) {
      const mesh = new THREE.Mesh(prismGeometry(piece.footprint, piece.y0, piece.y1), wallMat);
      mesh.castShadow = !transparent;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }

  for (const o of room.openings) {
    const edge = edges[o.wall];
    if (!edge || edge.hidden) continue;
    if (o.type === "window") {
      group.add(buildWindow(room, o, edge, settings, height));
    } else {
      const door = buildDoor(room, o, edge, settings, height, opts.doorAnimation);
      group.add(door.group);
      doors.push(door.pivot);
    }
  }
  return { group, doors };
}

function buildWindow(room: Room, o: Opening, edge: Edge, settings: Settings, limit: number): THREE.Object3D {
  const g = new THREE.Group();
  const top = Math.min(o.sill + o.height, limit);
  const h = top - o.sill;
  if (h <= 0.01) return g;
  const center = pointOnEdge(edge, o.offset + o.width / 2, edge.thickness / 2);
  g.position.set(center.x, o.sill, center.y);
  g.rotation.y = yawFromDir(edge.dir);
  const pick: PickData = { pick: "window", roomId: room.id, id: o.id };
  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(o.width, h, 0.02),
    new THREE.MeshStandardMaterial({ color: settings.colors.window, transparent: true, opacity: 0.55, roughness: 0.1, metalness: 0.1 }),
  );
  glass.position.y = h / 2;
  glass.userData = pick;
  g.add(glass);
  const frameMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(settings.colors.window).multiplyScalar(0.6) });
  const f = 0.05;
  const depth = Math.max(edge.thickness, 0.06);
  const parts: [number, number, number, number][] = [
    [o.width, f, 0, f / 2],
    [o.width, f, 0, h - f / 2],
    [f, h, -o.width / 2 + f / 2, h / 2],
    [f, h, o.width / 2 - f / 2, h / 2],
    [f * 0.6, h, 0, h / 2],
  ];
  for (const [w, hh, x, y] of parts) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, hh, depth), frameMat);
    m.position.set(x, y, 0);
    m.userData = pick;
    g.add(m);
  }
  // Blue mark on top of the wall so the window is visible in the top view / plan.
  const mark = new THREE.Mesh(
    new THREE.PlaneGeometry(o.width, Math.max(edge.thickness, 0.04)),
    new THREE.MeshBasicMaterial({ color: settings.colors.window }),
  );
  mark.rotation.x = -Math.PI / 2;
  mark.position.y = limit - o.sill + 0.002;
  g.add(mark);
  return g;
}

export const DOOR_LEAF = 0.04;

function buildDoor(room: Room, o: Opening, edge: Edge, settings: Settings, limit: number, anim?: Map<string, number>) {
  const g = new THREE.Group();
  const atStart = hingeAtStart(edge, o.hinge);
  const sHinge = atStart ? o.offset : o.offset + o.width;
  const inward = o.swing === "in";
  const across = inward ? -DOOR_LEAF / 2 : edge.thickness + DOOR_LEAF / 2;
  const hinge = pointOnEdge(edge, sHinge, across);
  const closedDir = atStart ? edge.dir : { x: -edge.dir.x, y: -edge.dir.y };
  const openDir = inward ? { x: -edge.outward.x, y: -edge.outward.y } : edge.outward;
  const closedYaw = yawFromDir(closedDir);
  let openYaw = yawFromDir(openDir);
  // Keep the shortest rotation path (±90°).
  while (openYaw - closedYaw > Math.PI) openYaw -= Math.PI * 2;
  while (openYaw - closedYaw < -Math.PI) openYaw += Math.PI * 2;
  const pick: PickData = { pick: "door", roomId: room.id, id: o.id };

  const pivot = new THREE.Group();
  pivot.position.set(hinge.x, 0, hinge.y);
  const target = o.open ? openYaw : closedYaw;
  pivot.rotation.y = anim?.get(o.id) ?? target;
  pivot.userData = { door: o.id, targetYaw: target };
  const h = Math.min(o.height, limit) - 0.01;
  const leafW = o.width - 0.02;
  const leaf = new THREE.Mesh(
    new THREE.BoxGeometry(leafW, h, DOOR_LEAF),
    new THREE.MeshStandardMaterial({ color: settings.colors.door, map: getTexture("wood"), roughness: 0.7 }),
  );
  leaf.position.set(leafW / 2 + 0.01, h / 2, 0);
  leaf.castShadow = true;
  leaf.userData = pick;
  pivot.add(leaf);
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.025, 0.1), new THREE.MeshStandardMaterial({ color: "#555", metalness: 0.6, roughness: 0.3 }));
  handle.position.set(leafW - 0.08, Math.min(1.05, h * 0.5), 0);
  handle.userData = pick;
  pivot.add(handle);
  g.add(pivot);

  // Swing arc on the floor.
  const arc: THREE.Vector3[] = [];
  const steps = 24;
  for (let i = 0; i <= steps; i++) {
    const yaw = closedYaw + ((openYaw - closedYaw) * i) / steps;
    arc.push(new THREE.Vector3(hinge.x + Math.cos(yaw) * o.width, 0.012, hinge.y - Math.sin(yaw) * o.width));
  }
  arc.push(new THREE.Vector3(hinge.x, 0.012, hinge.y));
  const arcLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(arc), new THREE.LineBasicMaterial({ color: "#555" }));
  g.add(arcLine);
  return { group: g, pivot };
}

export function furnitureGeometryKey(f: Furniture): string {
  const { x: _x, y: _y, rotation: _r, locked: _l, id: _id, name: _n, url: _u, category: _c, ...rest } = f;
  return JSON.stringify(rest);
}

export function buildFurniture(f: Furniture): THREE.Group {
  const g = new THREE.Group();
  const fp = localFootprint(f);
  const geom = prismGeometry(fp, 0, f.height);
  applyWorldUV(geom, f.textureScale);
  const mat = new THREE.MeshStandardMaterial({
    color: f.color,
    map: getTexture(f.texture, f.textureImage),
    roughness: f.texture === "metal" ? 0.4 : 0.8,
    metalness: f.texture === "metal" ? 0.4 : 0,
  });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData = { pick: "furniture", id: f.id } satisfies PickData;
  g.add(mesh);
  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(geom, 30),
    new THREE.LineBasicMaterial({ color: new THREE.Color(f.color).multiplyScalar(0.45) }),
  );
  g.add(edges);
  return g;
}

export function applyFurnitureTransform(obj: THREE.Object3D, f: Furniture) {
  obj.position.set(f.x, f.elevation, f.y);
  obj.rotation.y = (-f.rotation * Math.PI) / 180;
}

const outsideMaterial = new THREE.MeshBasicMaterial({
  color: "#ff2a2a",
  transparent: true,
  opacity: 0.55,
  depthWrite: false,
  side: THREE.DoubleSide,
});

export function buildOutsideOverlay(region: MultiPolygon, y0: number, y1: number): THREE.Group {
  const g = new THREE.Group();
  for (const poly of region) {
    const [outer, ...holes] = poly.map((ring) => {
      const pts = ring.map(([x, y]) => ({ x, y }));
      // polygon-clipping closes rings by repeating the first point.
      if (pts.length > 1 && pts[0].x === pts[pts.length - 1].x && pts[0].y === pts[pts.length - 1].y) pts.pop();
      return pts;
    });
    if (!outer || outer.length < 3) continue;
    const mesh = new THREE.Mesh(prismGeometry(outer, y0, y1, holes), outsideMaterial);
    mesh.renderOrder = 10;
    g.add(mesh);
  }
  return g;
}

export function roomLabelPosition(room: Room): Vec2 {
  return centroid(roomWorldPoints(room));
}

export function disposeObject(obj: THREE.Object3D, keepTexture: (t: THREE.Texture) => boolean) {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mats = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : [];
    for (const m of mats) {
      if (m === outsideMaterial) continue;
      const map = (m as THREE.MeshStandardMaterial).map;
      if (map && !keepTexture(map)) map.dispose();
      m.dispose();
    }
  });
}
