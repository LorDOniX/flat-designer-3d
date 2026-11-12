import * as THREE from "three";
import { bbox, fmt, furnitureFootprint, polygonArea, roomWorldPoints } from "../model/geometry";
import type { Store } from "../model/store";
import { roomLabelPosition } from "./meshes";
import type { Bounds, SceneView } from "./view";

function drawLabel(ctx: CanvasRenderingContext2D, x: number, y: number, lines: string[], font: number, bold = true) {
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const fonts = lines.map((_, i) => `${i === 0 && bold ? "600 " : ""}${i === 0 ? font : Math.round(font * 0.8)}px system-ui, sans-serif`);
  let w = 0;
  lines.forEach((l, i) => {
    ctx.font = fonts[i];
    w = Math.max(w, ctx.measureText(l).width);
  });
  const lh = font * 1.2;
  const h = lh * lines.length;
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.fillRect(x - w / 2 - 6, y - h / 2 - 3, w + 12, h + 6);
  ctx.fillStyle = "#1d2733";
  lines.forEach((l, i) => {
    ctx.font = fonts[i];
    ctx.fillText(l, x, y - h / 2 + lh * (i + 0.5));
  });
  ctx.restore();
}

function roomLines(store: Store, id: string): string[] {
  const room = store.room(id)!;
  const b = bbox(room.points);
  return [room.name, `${fmt(b.width)} × ${fmt(b.height)} m · ${fmt(polygonArea(room.points), 1)} m²`];
}

/** Snapshot of the current camera view including visible labels. */
export function captureView(view: SceneView, store: Store, scale = 2): HTMLCanvasElement {
  const size = view.renderer.getSize(new THREE.Vector2());
  const width = Math.round(size.x * scale);
  const height = Math.round(size.y * scale);
  const camera = view.camera;
  const canvas = view.renderToCanvas(camera, width, height);
  const ctx = canvas.getContext("2d")!;
  const font = 14 * scale;
  if (store.view.roomLabels) {
    for (const room of store.project.rooms) {
      const p = view.project(camera, roomLabelPosition(room), 0.05, width, height);
      if (p.visible) drawLabel(ctx, p.x, p.y, roomLines(store, room.id), font);
    }
  }
  if (store.view.furnitureLabels) {
    for (const f of store.project.furniture) {
      const p = view.project(camera, f, f.elevation + f.height + 0.05, width, height);
      if (p.visible) drawLabel(ctx, p.x, p.y, [f.name], font * 0.8, false);
    }
  }
  return canvas;
}

const MARGIN = 70;

/** Orthographic top view with rulers, scale bar and labels – of one room or the whole flat. */
export function capturePlan(view: SceneView, store: Store, roomId?: string): HTMLCanvasElement {
  let bounds: Bounds;
  let origin: { x: number; y: number };
  const room = roomId ? store.room(roomId) : undefined;
  if (room) {
    const b = bbox(roomWorldPoints(room));
    const pad = room.wallThickness + 0.25;
    bounds = { minX: b.minX - pad, minY: b.minY - pad, maxX: b.maxX + pad, maxY: b.maxY + pad };
    origin = { x: b.minX, y: b.minY };
  } else {
    bounds = view.contentBounds();
    origin = { x: bounds.minX, y: bounds.minY };
  }
  const w = bounds.maxX - bounds.minX;
  const d = bounds.maxY - bounds.minY;
  const ppm = Math.min(250, Math.max(60, 2400 / Math.max(w, d)));
  const imgW = Math.round(w * ppm);
  const imgH = Math.round(d * ppm);

  const cam = new THREE.OrthographicCamera(-w / 2, w / 2, d / 2, -d / 2, 0.1, 500);
  cam.up.set(0, 0, -1);
  cam.position.set(bounds.minX + w / 2, 100, bounds.minY + d / 2);
  cam.lookAt(bounds.minX + w / 2, 0, bounds.minY + d / 2);
  cam.updateMatrixWorld();
  const img = view.renderToCanvas(cam, imgW, imgH);

  const titleH = 50;
  const canvas = document.createElement("canvas");
  canvas.width = imgW + MARGIN * 2;
  canvas.height = imgH + MARGIN * 2 + titleH;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const ox = MARGIN;
  const oy = MARGIN + titleH;
  ctx.drawImage(img, ox, oy);
  ctx.strokeStyle = "#444";
  ctx.strokeRect(ox - 0.5, oy - 0.5, imgW + 1, imgH + 1);

  ctx.fillStyle = "#1d2733";
  ctx.font = "600 26px system-ui, sans-serif";
  ctx.textBaseline = "middle";
  ctx.fillText(room ? `${store.project.name} – ${roomLines(store, room.id).join(" · ")}` : store.project.name, MARGIN, titleH / 2 + 10);

  const toPx = (x: number, y: number) => ({ x: ox + (x - bounds.minX) * ppm, y: oy + (y - bounds.minY) * ppm });

  // Rulers: 0 at the room interior corner (or the flat bounding box corner).
  ctx.font = "13px system-ui, sans-serif";
  ctx.fillStyle = "#333";
  ctx.strokeStyle = "#333";
  ctx.lineWidth = 1;
  const step = ppm < 90 ? 1 : 0.5;
  const startX = Math.ceil((bounds.minX - origin.x) / step) * step;
  for (let m = startX; origin.x + m <= bounds.maxX + 1e-6; m += step) {
    const px = toPx(origin.x + m, 0).x;
    const major = Math.abs(m - Math.round(m)) < 1e-6;
    const len = major ? 16 : 8;
    for (const [y0, y1] of [
      [oy - len, oy],
      [oy + imgH, oy + imgH + len],
    ]) {
      ctx.beginPath();
      ctx.moveTo(Math.round(px) + 0.5, y0);
      ctx.lineTo(Math.round(px) + 0.5, y1);
      ctx.stroke();
    }
    if (major || ppm >= 150) {
      ctx.textAlign = "center";
      ctx.fillText(fmt(m, 1), px, oy - 26);
      ctx.fillText(fmt(m, 1), px, oy + imgH + 28);
    }
  }
  const startY = Math.ceil((bounds.minY - origin.y) / step) * step;
  for (let m = startY; origin.y + m <= bounds.maxY + 1e-6; m += step) {
    const py = toPx(0, origin.y + m).y;
    const major = Math.abs(m - Math.round(m)) < 1e-6;
    const len = major ? 16 : 8;
    for (const [x0, x1] of [
      [ox - len, ox],
      [ox + imgW, ox + imgW + len],
    ]) {
      ctx.beginPath();
      ctx.moveTo(x0, Math.round(py) + 0.5);
      ctx.lineTo(x1, Math.round(py) + 0.5);
      ctx.stroke();
    }
    if (major || ppm >= 150) {
      ctx.textAlign = "right";
      ctx.fillText(fmt(m, 1), ox - 20, py);
      ctx.textAlign = "left";
      ctx.fillText(fmt(m, 1), ox + imgW + 20, py);
    }
  }

  // Furniture labels with dimensions.
  for (const f of store.project.furniture) {
    const fb = bbox(furnitureFootprint(f));
    if (fb.maxX < bounds.minX || fb.minX > bounds.maxX || fb.maxY < bounds.minY || fb.minY > bounds.maxY) continue;
    const p = toPx(f.x, f.y);
    const maxW = Math.max(fb.width * ppm, 60);
    const fontSize = Math.max(10, Math.min(15, maxW / 9));
    drawLabel(ctx, p.x, p.y, [f.name, `${Math.round(f.width * 100)}×${Math.round(f.depth * 100)} cm`], fontSize, false);
  }

  // Room labels (single-room plan has them in the title).
  if (!room) {
    for (const r of store.project.rooms) {
      const c = roomLabelPosition(r);
      const p = toPx(c.x, c.y);
      drawLabel(ctx, p.x, p.y, roomLines(store, r.id), 20);
    }
  }

  // Scale bar (1 m).
  const sbX = ox;
  const sbY = oy + imgH + 50;
  ctx.fillStyle = "#1d2733";
  ctx.fillRect(sbX, sbY, ppm, 6);
  ctx.fillStyle = "#fff";
  ctx.fillRect(sbX + ppm / 2, sbY + 1, ppm / 2 - 1, 4);
  ctx.fillStyle = "#1d2733";
  ctx.textAlign = "left";
  ctx.font = "13px system-ui, sans-serif";
  ctx.fillText(`1 m  (měřítko 1 : ${Math.round(100 / (ppm / 37.8))} při 96 dpi)`, sbX + ppm + 10, sbY + 4);
  return canvas;
}

export function downloadCanvas(canvas: HTMLCanvasElement, filename: string) {
  canvas.toBlob((blob) => {
    if (!blob) return;
    downloadBlob(blob, filename);
  }, "image/png");
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
