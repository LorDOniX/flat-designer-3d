import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { CSS2DObject, CSS2DRenderer } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { bbox, fmt, furnitureFootprint, outsideRegion, pointInPolygon, polygonArea, roomEdges, roomWorldPoints, roundTo } from "../model/geometry";
import { constrainMove, snapRoom } from "../model/placement";
import type { Store } from "../model/store";
import type { Vec2 } from "../model/types";
import {
  applyFurnitureTransform,
  buildFurniture,
  buildOutsideOverlay,
  buildRoom,
  disposeObject,
  furnitureGeometryKey,
  roomLabelPosition,
  type PickData,
} from "./meshes";
import { isCachedTexture, setTextureLoadedCallback } from "./textures";

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

interface FurnitureEntry {
  geomKey: string;
  group: THREE.Group;
  mesh: THREE.Group;
  overlayKey: string;
  overlay: THREE.Group | null;
  label: CSS2DObject;
}

type Drag =
  | { kind: "furniture"; id: string; offset: Vec2; moved: boolean }
  | { kind: "room"; id: string; offset: Vec2; moved: boolean; start: Vec2; carried: { id: string; x: number; y: number }[] };

const LOW_WALL = 1.1;
const CLICK_TOLERANCE = 5;

export class SceneView {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly perspective: THREE.PerspectiveCamera;
  readonly ortho: THREE.OrthographicCamera;
  private perspControls: OrbitControls;
  private orthoControls: OrbitControls;
  private labels: CSS2DRenderer;
  private roomsGroup = new THREE.Group();
  private furnitureGroup = new THREE.Group();
  private selectionGroup = new THREE.Group();
  private underlayMesh: THREE.Mesh | null = null;
  private underlayKey = "";
  private roomsKey = "";
  private roomsVersion = 0;
  private roomLabels: CSS2DObject[] = [];
  private doors: THREE.Object3D[] = [];
  private furniture = new Map<string, FurnitureEntry>();
  private sun: THREE.DirectionalLight;
  private grid = new THREE.GridHelper(60, 60, "#c5ccd6", "#d6dce4");
  private raycaster = new THREE.Raycaster();
  private drag: Drag | null = null;
  private down: { x: number; y: number; hit: PickData | null } | null = null;
  private needsRender = true;
  private lastFrame = performance.now();

  private container: HTMLElement;
  private store: Store;

  constructor(container: HTMLElement, store: Store) {
    this.container = container;
    this.store = store;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.append(this.renderer.domElement);

    this.labels = new CSS2DRenderer();
    this.labels.domElement.className = "labels-layer";
    container.append(this.labels.domElement);

    this.scene.background = new THREE.Color("#e9edf2");
    this.scene.add(new THREE.HemisphereLight("#ffffff", "#c8c0b4", 2.3));
    this.sun = new THREE.DirectionalLight("#ffffff", 1.3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.sun, this.sun.target);
    this.scene.add(this.roomsGroup, this.furnitureGroup, this.selectionGroup);

    this.grid.position.y = -0.06;
    this.scene.add(this.grid);

    this.perspective = new THREE.PerspectiveCamera(50, 1, 0.05, 500);
    this.perspective.position.set(4, 9, 12);
    this.ortho = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 500);
    this.ortho.up.set(0, 0, -1);
    this.ortho.position.set(0, 100, 0);

    // Our pointer handler must run before OrbitControls to be able to disable it when dragging.
    const el = this.renderer.domElement;
    el.addEventListener("pointerdown", (e) => this.onPointerDown(e), { capture: true });
    el.addEventListener("pointermove", (e) => this.onPointerMove(e));
    el.addEventListener("pointerup", (e) => this.onPointerUp(e));

    this.perspControls = new OrbitControls(this.perspective, el);
    this.perspControls.maxPolarAngle = Math.PI / 2 - 0.02;
    this.perspControls.screenSpacePanning = false;
    this.perspControls.enableDamping = true;
    this.orthoControls = new OrbitControls(this.ortho, el);
    this.orthoControls.enableRotate = false;
    this.orthoControls.screenSpacePanning = true;
    this.orthoControls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    this.orthoControls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
    for (const c of [this.perspControls, this.orthoControls]) c.addEventListener("change", () => this.invalidate());

    setTextureLoadedCallback(() => this.invalidate());
    new ResizeObserver(() => this.resize()).observe(container);
    store.subscribe((reason) => {
      if (reason === "project" || reason === "live" || reason === "view") this.sync();
      if (reason === "view") this.applyCameraMode();
      this.syncSelection();
      this.invalidate();
    });

    this.resize();
    this.applyCameraMode();
    this.sync();
    this.fit();
    this.loop();
  }

  get camera(): THREE.Camera {
    return this.store.view.camera === "top" ? this.ortho : this.perspective;
  }

  private get controls(): OrbitControls {
    return this.store.view.camera === "top" ? this.orthoControls : this.perspControls;
  }

  invalidate() {
    this.needsRender = true;
  }

  private applyCameraMode() {
    const top = this.store.view.camera === "top";
    this.perspControls.enabled = !top;
    this.orthoControls.enabled = top;
    this.sun.castShadow = !top;
  }

  private resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h);
    this.labels.setSize(w, h);
    this.perspective.aspect = w / h;
    this.perspective.updateProjectionMatrix();
    this.updateOrthoFrustum(w / h);
    this.invalidate();
  }

  private orthoHeight = 12;

  private updateOrthoFrustum(aspect: number) {
    const h = this.orthoHeight / 2;
    this.ortho.left = -h * aspect;
    this.ortho.right = h * aspect;
    this.ortho.top = h;
    this.ortho.bottom = -h;
    this.ortho.updateProjectionMatrix();
  }

  private loop = () => {
    requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = Math.min((now - this.lastFrame) / 1000, 0.1);
    this.lastFrame = now;
    let animating = false;
    for (const pivot of this.doors) {
      const target = pivot.userData.targetYaw as number;
      const diff = target - pivot.rotation.y;
      if (Math.abs(diff) > 0.001) {
        pivot.rotation.y += diff * Math.min(1, dt * 8);
        animating = true;
      } else {
        pivot.rotation.y = target;
      }
    }
    const damping = this.controls.enableDamping && this.controls.update();
    const moving = this.moveKeys.size > 0 && this.moveCamera(dt);
    if (animating || damping || moving || this.needsRender) {
      this.needsRender = false;
      this.render();
    }
  };

  render(camera: THREE.Camera = this.camera) {
    this.renderer.render(this.scene, camera);
    this.labels.render(this.scene, camera);
  }

  // ---------------------------------------------------------------- WASD movement

  private moveKeys = new Set<string>();
  private moveFast = false;

  /** Keys: KeyW/KeyS forward/back, KeyA/KeyD sideways, Space/KeyC up/down (3D only). */
  setMoveKey(code: string, pressed: boolean, fast: boolean) {
    if (pressed) this.moveKeys.add(code);
    else this.moveKeys.delete(code);
    this.moveFast = fast;
  }

  clearMoveKeys() {
    this.moveKeys.clear();
  }

  private moveCamera(dt: number): boolean {
    const k = this.moveKeys;
    const forward = (k.has("KeyW") ? 1 : 0) - (k.has("KeyS") ? 1 : 0);
    const side = (k.has("KeyD") ? 1 : 0) - (k.has("KeyA") ? 1 : 0);
    const top = this.store.view.camera === "top";
    const vertical = top ? 0 : (k.has("Space") ? 1 : 0) - (k.has("KeyC") ? 1 : 0);
    if (!forward && !side && !vertical) return false;

    const cam = this.camera;
    const controls = this.controls;
    // Screen-forward on the floor: view direction, or the screen "up" when looking straight down.
    const dir = top ? new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion) : cam.getWorldDirection(new THREE.Vector3());
    dir.y = 0;
    if (dir.lengthSq() < 1e-8) return false;
    dir.normalize();
    const right = new THREE.Vector3(-dir.z, 0, dir.x);

    const speed = top
      ? (this.orthoHeight / this.ortho.zoom) * 0.5
      : Math.max(1.5, cam.position.distanceTo(controls.target) * 0.25);
    const step = speed * dt * (this.moveFast ? 3 : 1);
    const delta = dir.multiplyScalar(forward * step).addScaledVector(right, side * step);
    delta.y = vertical * step;
    if (controls.target.y + delta.y < 0) delta.y = -controls.target.y;
    if (cam.position.y + delta.y < 0.2) delta.y = 0.2 - cam.position.y;
    cam.position.add(delta);
    controls.target.add(delta);
    controls.update();
    return true;
  }

  // ---------------------------------------------------------------- sync with model

  sync() {
    const { project, view } = this.store;
    const wallLimit = view.walls === "hidden" ? null : view.walls === "low" ? LOW_WALL : Infinity;
    const roomsKey = JSON.stringify([project.rooms, project.settings, view.walls]);
    const roomsChanged = roomsKey !== this.roomsKey;
    if (roomsChanged) {
      this.roomsKey = roomsKey;
      this.roomsVersion++;
      const anim = new Map<string, number>(this.doors.map((d) => [d.userData.door as string, d.rotation.y]));
      for (const child of [...this.roomsGroup.children]) {
        this.roomsGroup.remove(child);
        disposeObject(child, isCachedTexture);
      }
      for (const l of this.roomLabels) l.removeFromParent();
      this.roomLabels = [];
      this.doors = [];
      for (const room of project.rooms) {
        const built = buildRoom(room, project.rooms, project.settings, {
          wallLimit,
          transparentWalls: view.walls === "transparent",
          doorAnimation: anim,
        });
        this.roomsGroup.add(built.group);
        this.doors.push(...built.doors);
        const area = polygonArea(room.points);
        const b = bbox(room.points);
        const div = document.createElement("div");
        div.className = "room-label";
        div.innerHTML = `<strong></strong><span>${fmt(b.width)} × ${fmt(b.height)} m · ${fmt(area, 1)} m²</span>`;
        div.querySelector("strong")!.textContent = room.name;
        const label = new CSS2DObject(div);
        const c = roomLabelPosition(room);
        label.position.set(c.x, 0.05, c.y);
        this.roomsGroup.add(label);
        this.roomLabels.push(label);
      }
      this.updateSun();
    }
    for (const l of this.roomLabels) l.visible = view.roomLabels;

    // Furniture
    const seen = new Set<string>();
    for (const f of project.furniture) {
      seen.add(f.id);
      let entry = this.furniture.get(f.id);
      const geomKey = furnitureGeometryKey(f);
      if (!entry || entry.geomKey !== geomKey) {
        if (entry) {
          entry.mesh.removeFromParent();
          disposeObject(entry.mesh, isCachedTexture);
        } else {
          const group = new THREE.Group();
          const div = document.createElement("div");
          div.className = "furniture-label";
          const label = new CSS2DObject(div);
          group.add(label);
          this.furnitureGroup.add(group);
          entry = { geomKey, group, mesh: new THREE.Group(), overlayKey: "", overlay: null, label };
          this.furniture.set(f.id, entry);
        }
        entry.geomKey = geomKey;
        entry.mesh = buildFurniture(f);
        entry.group.add(entry.mesh);
      }
      applyFurnitureTransform(entry.mesh, f);
      entry.label.position.set(f.x, f.elevation + f.height + 0.05, f.y);
      entry.label.element.textContent = f.name;
      entry.label.visible = view.furnitureLabels;

      const overlayKey = `${geomKey}|${f.x}|${f.y}|${f.rotation}|${this.roomsVersion}`;
      if (overlayKey !== entry.overlayKey) {
        entry.overlayKey = overlayKey;
        if (entry.overlay) {
          entry.overlay.removeFromParent();
          disposeObject(entry.overlay, () => true);
          entry.overlay = null;
        }
        const region = outsideRegion(furnitureFootprint(f), project.rooms);
        if (region.length) {
          entry.overlay = buildOutsideOverlay(region, f.elevation - 0.003, f.elevation + f.height + 0.006);
          entry.group.add(entry.overlay);
        }
      }
    }
    for (const [id, entry] of this.furniture) {
      if (!seen.has(id)) {
        entry.group.removeFromParent();
        entry.label.removeFromParent();
        disposeObject(entry.group, isCachedTexture);
        this.furniture.delete(id);
      }
    }

    this.syncUnderlay();
    this.invalidate();
  }

  private syncUnderlay() {
    const u = this.store.project.underlay;
    const key = u ? JSON.stringify([u.x, u.y, u.width, u.opacity, u.visible, u.image.length, u.image.slice(-64)]) : "";
    if (key === this.underlayKey) return;
    this.underlayKey = key;
    if (this.underlayMesh) {
      this.underlayMesh.removeFromParent();
      disposeObject(this.underlayMesh, () => false);
      this.underlayMesh = null;
    }
    if (!u || !u.visible) return;
    const tex = new THREE.TextureLoader().load(u.image, (t) => {
      const img = t.image as HTMLImageElement;
      const h = (u.width * img.height) / img.width;
      mesh.scale.set(u.width, h, 1);
      mesh.position.set(u.x + u.width / 2, 0.004, u.y + h / 2);
      this.invalidate();
    });
    tex.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: u.opacity, depthWrite: false }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.renderOrder = 5;
    this.underlayMesh = mesh;
    this.scene.add(mesh);
  }

  private updateSun() {
    const b = this.contentBounds();
    const cx = (b.minX + b.maxX) / 2;
    const cz = (b.minY + b.maxY) / 2;
    const r = Math.max(b.maxX - b.minX, b.maxY - b.minY) / 2 + 2;
    this.sun.position.set(cx + r * 0.6, r * 2 + 6, cz + r * 0.9);
    this.sun.target.position.set(cx, 0, cz);
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -r * 1.5;
    cam.right = cam.top = r * 1.5;
    cam.near = 0.5;
    cam.far = r * 6 + 20;
    cam.updateProjectionMatrix();
  }

  syncSelection() {
    for (const child of [...this.selectionGroup.children]) {
      this.selectionGroup.remove(child);
      disposeObject(child, () => true);
    }
    const sel = this.store.selection;
    const color = "#ff7a00";
    if (sel?.kind === "furniture") {
      const entry = this.furniture.get(sel.id);
      const f = this.store.furniture(sel.id);
      if (entry && f) {
        const helper = new THREE.BoxHelper(entry.mesh, color);
        this.selectionGroup.add(helper);
        const ring = furnitureFootprint(f).map((p) => new THREE.Vector3(p.x, 0.015, p.y));
        this.selectionGroup.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(ring), new THREE.LineBasicMaterial({ color })));
      }
    } else if (sel?.kind === "room") {
      const room = this.store.room(sel.id);
      if (room) {
        const pts = roomWorldPoints(room).map((p) => new THREE.Vector3(p.x, 0.02, p.y));
        const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color }));
        this.selectionGroup.add(line);
        const fill = new THREE.Mesh(
          new THREE.ShapeGeometry(new THREE.Shape(roomWorldPoints(room).map((p) => new THREE.Vector2(p.x, -p.y)))),
          new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide }),
        );
        fill.rotation.x = -Math.PI / 2;
        fill.position.y = 0.01;
        this.selectionGroup.add(fill);
      }
    } else if (sel?.kind === "opening") {
      this.roomsGroup.traverse((obj) => {
        const d = obj.userData as Partial<PickData>;
        if ((d.pick === "door" || d.pick === "window") && d.id === sel.id && (obj as THREE.Mesh).isMesh) {
          this.selectionGroup.add(new THREE.BoxHelper(obj, color));
        }
      });
    }
    const labelRoom = sel?.kind === "room" ? this.store.room(sel.id) : sel?.kind === "opening" ? this.store.room(sel.roomId) : undefined;
    if (labelRoom) {
      for (const e of roomEdges(labelRoom)) {
        const div = document.createElement("div");
        div.className = "wall-label";
        div.textContent = String(e.index + 1);
        const label = new CSS2DObject(div);
        const off = e.thickness + 0.25;
        label.position.set(e.a.x + (e.dir.x * e.length) / 2 + e.outward.x * off, 0.1, e.a.y + (e.dir.y * e.length) / 2 + e.outward.y * off);
        this.selectionGroup.add(label);
      }
    }
    this.invalidate();
  }

  // ---------------------------------------------------------------- camera helpers

  contentBounds(): Bounds {
    const pts: Vec2[] = [];
    for (const r of this.store.project.rooms) {
      for (const p of roomWorldPoints(r)) pts.push(p);
    }
    for (const f of this.store.project.furniture) pts.push(...furnitureFootprint(f));
    if (!pts.length) return { minX: -3, minY: -3, maxX: 3, maxY: 3 };
    const b = bbox(pts);
    const pad = 0.4;
    return { minX: b.minX - pad, minY: b.minY - pad, maxX: b.maxX + pad, maxY: b.maxY + pad };
  }

  fit(bounds: Bounds = this.contentBounds()) {
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cz = (bounds.minY + bounds.maxY) / 2;
    const w = bounds.maxX - bounds.minX;
    const d = bounds.maxY - bounds.minY;
    const size = Math.max(w, d, 2);
    // Drop any leftover damping momentum so the camera ends exactly where we put it.
    this.perspControls.enableDamping = false;
    this.perspControls.update();
    this.perspControls.target.set(cx, 0, cz);
    const dist = size * 1.45 + 2;
    this.perspective.position.set(cx + dist * 0.15, dist * 0.95, cz + dist * 0.75);
    this.perspControls.update();
    this.perspControls.enableDamping = true;

    const aspect = this.perspective.aspect;
    this.orthoHeight = Math.max(d, w / aspect) * 1.1;
    this.ortho.zoom = 1;
    this.updateOrthoFrustum(aspect);
    this.orthoControls.target.set(cx, 0, cz);
    this.ortho.position.set(cx, 100, cz);
    this.orthoControls.update();
    this.invalidate();
  }

  fitRoom(id: string) {
    const room = this.store.room(id);
    if (!room) return;
    const b = bbox(roomWorldPoints(room));
    const pad = room.wallThickness + 0.3;
    this.fit({ minX: b.minX - pad, minY: b.minY - pad, maxX: b.maxX + pad, maxY: b.maxY + pad });
  }

  /** Renders the scene into a canvas of the given size (labels are not included). */
  renderToCanvas(camera: THREE.Camera, width: number, height: number, hideSelection = true): HTMLCanvasElement {
    const size = this.renderer.getSize(new THREE.Vector2());
    const ratio = this.renderer.getPixelRatio();
    const selVisible = this.selectionGroup.visible;
    const shadows = this.sun.castShadow;
    const isOrtho = !!(camera as THREE.OrthographicCamera).isOrthographicCamera;
    this.selectionGroup.visible = !hideSelection;
    this.sun.castShadow = !isOrtho;
    this.grid.visible = !isOrtho;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.renderer.render(this.scene, camera);
    const out = document.createElement("canvas");
    out.width = width;
    out.height = height;
    out.getContext("2d")!.drawImage(this.renderer.domElement, 0, 0);
    this.selectionGroup.visible = selVisible;
    this.sun.castShadow = shadows;
    this.grid.visible = true;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(size.x, size.y);
    this.invalidate();
    return out;
  }

  // ---------------------------------------------------------------- interaction

  private ndc(e: PointerEvent): THREE.Vector2 {
    const r = this.renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  private pick(e: PointerEvent): PickData | null {
    this.raycaster.setFromCamera(this.ndc(e), this.camera);
    const hits = this.raycaster.intersectObjects([this.furnitureGroup, this.roomsGroup], true);
    for (const h of hits) {
      const d = h.object.userData as PickData;
      if (d && d.pick) return d;
    }
    return null;
  }

  private floorPoint(e: PointerEvent): Vec2 | null {
    this.raycaster.setFromCamera(this.ndc(e), this.camera);
    const hit = this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
    return hit ? { x: hit.x, y: hit.z } : null;
  }

  private onPointerDown(e: PointerEvent) {
    if (e.button !== 0) return;
    const hit = this.pick(e);
    this.down = { x: e.clientX, y: e.clientY, hit };
    const p = this.floorPoint(e);
    if (!p) return;
    if (hit?.pick === "furniture") {
      const f = this.store.furniture(hit.id)!;
      this.store.select({ kind: "furniture", id: f.id });
      this.startDrag({ kind: "furniture", id: f.id, offset: { x: p.x - f.x, y: p.y - f.y }, moved: false }, e);
    } else if (hit?.pick === "room" && this.store.view.mode === "rooms") {
      const room = this.store.room(hit.id)!;
      this.store.select({ kind: "room", id: room.id });
      const pts = roomWorldPoints(room);
      const carried = this.store.project.furniture.filter((f) => pointInPolygon(f, pts)).map((f) => ({ id: f.id, x: f.x, y: f.y }));
      this.startDrag(
        { kind: "room", id: room.id, offset: { x: p.x - room.x, y: p.y - room.y }, moved: false, start: { x: room.x, y: room.y }, carried },
        e,
      );
    }
  }

  private startDrag(drag: Drag, e: PointerEvent) {
    this.drag = drag;
    this.controls.enabled = false;
    this.renderer.domElement.setPointerCapture(e.pointerId);
    this.store.beginLive();
  }

  private onPointerMove(e: PointerEvent) {
    if (!this.drag) {
      if (e.buttons === 0) {
        const hit = this.pick(e);
        const movable = hit?.pick === "furniture" || (hit?.pick === "room" && this.store.view.mode === "rooms");
        this.renderer.domElement.style.cursor = movable ? "move" : hit?.pick === "door" ? "pointer" : "";
      }
      return;
    }
    if (!this.drag.moved && this.down && Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) < CLICK_TOLERANCE) return;
    this.drag.moved = true;
    const p = this.floorPoint(e);
    if (!p) return;
    const grid = this.store.project.settings.grid;
    const drag = this.drag;
    if (drag.kind === "furniture") {
      this.store.live((project) => {
        const f = project.furniture.find((x) => x.id === drag.id);
        if (!f) return;
        const target = { x: roundTo(p.x - drag.offset.x, grid), y: roundTo(p.y - drag.offset.y, grid) };
        const pos = constrainMove(f, project.rooms, target);
        f.x = pos.x;
        f.y = pos.y;
      });
    } else {
      this.store.live((project) => {
        const room = project.rooms.find((r) => r.id === drag.id);
        if (!room) return;
        const pos = snapRoom(room, project.rooms, { x: p.x - drag.offset.x, y: p.y - drag.offset.y }, Math.max(grid, 0.05));
        room.x = pos.x;
        room.y = pos.y;
        const dx = pos.x - drag.start.x;
        const dy = pos.y - drag.start.y;
        for (const c of drag.carried) {
          const f = project.furniture.find((x) => x.id === c.id);
          if (f) {
            f.x = c.x + dx;
            f.y = c.y + dy;
          }
        }
      });
    }
  }

  private onPointerUp(e: PointerEvent) {
    if (this.drag) {
      this.drag = null;
      this.controls.enabled = true;
      this.renderer.domElement.releasePointerCapture(e.pointerId);
      this.store.endLive();
      this.down = null;
      return;
    }
    const down = this.down;
    this.down = null;
    if (!down || e.button !== 0 || Math.hypot(e.clientX - down.x, e.clientY - down.y) > CLICK_TOLERANCE) return;
    const hit = down.hit;
    if (hit?.pick === "door") {
      this.store.update((p) => {
        const o = p.rooms.find((r) => r.id === hit.roomId)?.openings.find((x) => x.id === hit.id);
        if (o) o.open = !o.open;
      });
    } else if (hit?.pick === "window") {
      this.store.select({ kind: "opening", roomId: hit.roomId, id: hit.id });
    } else if (hit?.pick === "room") {
      this.store.select({ kind: "room", id: hit.id });
    } else if (!hit) {
      this.store.select(null);
    }
  }

  /** Projects a plan point to pixel coordinates of a canvas rendered with the given camera. */
  project(camera: THREE.Camera, p: Vec2, y: number, width: number, height: number): { x: number; y: number; visible: boolean } {
    const v = new THREE.Vector3(p.x, y, p.y).project(camera);
    return { x: ((v.x + 1) / 2) * width, y: ((1 - v.y) / 2) * height, visible: v.z > -1 && v.z < 1 };
  }
}
