import { describe, expect, it } from "vitest";
import { createFurniture, createOpening, createRoom } from "./defaults";
import { edgeHoles, furnitureFootprint, hingeAtStart, outerCorners, outsideArea, rectPoints, roomEdges, wallPieces } from "./geometry";
import { convertLegacyProject, type LegacyProject } from "./legacy";
import { canPlace, constrainMove } from "./placement";

const box = (w: number, d: number) => ({
  name: "Test",
  category: "Test",
  shape: "box" as const,
  width: w,
  depth: d,
  height: 1,
  elevation: 0,
  color: "#fff",
  texture: "none" as const,
  textureScale: 1,
});

describe("walls", () => {
  it("splits a wall around a window into solid pieces", () => {
    const room = createRoom({ points: rectPoints(4, 3), height: 2.6 });
    room.openings.push(createOpening("window", { wall: 0, offset: 1, width: 1, sill: 0.9, height: 1.2 }));
    const edges = roomEdges(room);
    const corners = outerCorners(edges);
    const pieces = wallPieces(edges[0], { start: corners[0], end: corners[1] }, edgeHoles([room], room, edges[0]), room.height);
    const ranges = pieces.map((p) => [p.footprint[0].x, p.footprint[1].x, p.y0, p.y1].map((v) => +v.toFixed(3)));
    expect(ranges).toEqual([
      [0, 1, 0, 2.6],
      [1, 2, 0, 0.9],
      [1, 2, 2.1, 2.6],
      [2, 4, 0, 2.6],
    ]);
    // Outer corners are mitered: top-left corner of a 0.1 m wall.
    expect(corners[0].x).toBeCloseTo(-0.1);
    expect(corners[0].y).toBeCloseTo(-0.1);
  });

  it("cuts a door of one room through the shared wall of the neighbouring room", () => {
    const a = createRoom({ points: rectPoints(3, 3) });
    const b = createRoom({ points: rectPoints(3, 3), x: 3.1 });
    a.openings.push(createOpening("door", { wall: 1, offset: 1, width: 0.8 }));
    const leftOfB = roomEdges(b)[3];
    const holes = edgeHoles([a, b], b, leftOfB);
    expect(holes).toHaveLength(1);
    expect(holes[0].s0).toBeCloseTo(1.2);
    expect(holes[0].s1).toBeCloseTo(2.0);
    // Not propagated to walls that are far away.
    expect(edgeHoles([a, b], b, roomEdges(b)[1])).toHaveLength(0);
  });

  it("maps hinge side consistently for both edge directions", () => {
    for (const edge of roomEdges(createRoom({ points: rectPoints(4, 3) }))) {
      expect(hingeAtStart(edge, "left")).not.toBe(hingeAtStart(edge, "right"));
    }
    // Wall 0 runs left→right; seen from inside the room (looking at -y) its start is on the left.
    expect(hingeAtStart(roomEdges(createRoom({ points: rectPoints(4, 3) }))[0], "left")).toBe(true);
  });
});

describe("placement", () => {
  const room = createRoom({ points: rectPoints(3, 3) });

  it("measures the part of the furniture outside the rooms", () => {
    const f = createFurniture(box(1, 1), { x: 3, y: 1.5 });
    expect(outsideArea(furnitureFootprint(f), [room])).toBeCloseTo(0.5);
    const rotated = createFurniture(box(2, 0.5), { x: 1.5, y: 1.5, rotation: 90 });
    expect(outsideArea(furnitureFootprint(rotated), [room])).toBeCloseTo(0);
  });

  it("keeps locked furniture inside, lets unlocked go out", () => {
    const f = createFurniture(box(1, 1), { x: 2.4, y: 1.5, locked: true });
    expect(canPlace(f, [room], { x: 2.6, y: 1.5 })).toBe(false);
    expect(constrainMove(f, [room], { x: 2.8, y: 1.0 })).toEqual({ x: 2.5, y: 1.0 });
    f.locked = false;
    expect(canPlace(f, [room], { x: 5, y: 5 })).toBe(true);
  });

  it("allows a locked item that is already outside to move back in", () => {
    const f = createFurniture(box(1, 1), { x: 3, y: 1.5, locked: true });
    expect(canPlace(f, [room], { x: 3.2, y: 1.5 })).toBe(false);
    expect(canPlace(f, [room], { x: 2.8, y: 1.5 })).toBe(true);
  });
});

describe("legacy import", () => {
  const legacy: LegacyProject = {
    name: "Starý",
    date: "1. 1. 2025",
    list: [
      {
        name: "Pokoj 1",
        data: {
          config: { dimWidth: 3.4, dimHeight: 2.25, padding: 50, dimToPx: 0.0045212765957446804 },
          items: [
            { type: "Door", points: [{ x: 649, y: 514 }, { x: 803, y: 514 }, { x: 803, y: 360 }], width: 154, quadrant: 4, data: { id: "D", title: "Dveře" } },
            { type: "Window", points: [{ x: 37, y: 122 }, { x: 59, y: 122 }, { x: 59, y: 464 }, { x: 37, y: 464 }], data: { id: "W", title: "Okno" } },
            { type: "Polygon", points: [{ x: 64, y: 371 }, { x: 462, y: 371 }, { x: 462, y: 547 }, { x: 64, y: 547 }], data: { id: "VST", title: "Velký stůl", width: 1.8, height: 0.8 } },
            { type: "Polygon", points: [{ x: 100, y: 100 }, { x: 188, y: 100 }, { x: 188, y: 280 }, { x: 100, y: 280 }], data: { id: "STP", title: "Stůl", width: 0.8, height: 0.4 } },
          ],
        },
      },
      { name: "Pokoj 2", data: { config: { dimWidth: 2, dimHeight: 2, padding: 50, dimToPx: 0.01 }, items: [] } },
    ],
  };
  const project = convertLegacyProject(legacy);

  it("converts rooms, doors and windows to walls of the room", () => {
    expect(project.rooms.map((r) => r.name)).toEqual(["Pokoj 1", "Pokoj 2"]);
    expect(project.rooms[1].x).toBeCloseTo(4.4);
    const [door, win] = project.rooms[0].openings;
    expect(door).toMatchObject({ type: "door", wall: 1, swing: "in" });
    expect(door.width).toBe(0.7);
    expect(door.offset + door.width).toBeCloseTo(2.098, 2);
    expect(win).toMatchObject({ type: "window", wall: 3 });
    expect(win.width).toBe(1.55);
  });

  it("converts furniture with catalog heights and detects 90° rotation", () => {
    const [table, rotated] = project.furniture;
    expect(table).toMatchObject({ name: "Velký stůl", rotation: 0, height: 0.75 });
    expect(table.width).toBe(1.8);
    expect(rotated.rotation).toBe(90);
    expect(rotated.width).toBe(0.8);
  });
});
