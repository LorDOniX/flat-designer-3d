import { normalizeProject } from "./defaults";
import type { Furniture, Project, Room, Selection } from "./types";

export type ChangeReason = "project" | "live" | "selection" | "view";

export interface ViewState {
  camera: "perspective" | "top";
  mode: "furniture" | "rooms";
  walls: "full" | "transparent" | "low" | "hidden";
  roomLabels: boolean;
  furnitureLabels: boolean;
}

const STORAGE_KEY = "flat-planner:project";
const UNDO_LIMIT = 100;

export class Store {
  project: Project;
  selection: Selection = null;
  view: ViewState = {
    camera: "perspective",
    mode: "furniture",
    walls: "full",
    roomLabels: true,
    furnitureLabels: false,
  };
  /** File name on the dev server the project was loaded from. */
  sourceFile: string | null = null;

  private listeners = new Set<(reason: ChangeReason) => void>();
  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private liveSnapshot: string | null = null;
  private saveTimer = 0;

  constructor(project: Project) {
    this.project = project;
  }

  subscribe(fn: (reason: ChangeReason) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(reason: ChangeReason) {
    for (const fn of this.listeners) fn(reason);
  }

  private snapshot(): string {
    return JSON.stringify(this.project);
  }

  private pushUndo(snapshot: string) {
    this.undoStack.push(snapshot);
    if (this.undoStack.length > UNDO_LIMIT) this.undoStack.shift();
    this.redoStack = [];
  }

  update(mutator: (p: Project) => void) {
    const before = this.snapshot();
    mutator(this.project);
    if (this.snapshot() !== before) {
      this.pushUndo(before);
    }
    this.validateSelection();
    this.emit("project");
    this.scheduleSave();
  }

  /** Start of a continuous edit (dragging) – recorded as a single undo step. */
  beginLive() {
    this.liveSnapshot = this.snapshot();
  }

  live(mutator: (p: Project) => void) {
    mutator(this.project);
    this.emit("live");
  }

  endLive() {
    if (this.liveSnapshot !== null && this.liveSnapshot !== this.snapshot()) {
      this.pushUndo(this.liveSnapshot);
    }
    this.liveSnapshot = null;
    this.emit("project");
    this.scheduleSave();
  }

  get canUndo() {
    return this.undoStack.length > 0;
  }

  get canRedo() {
    return this.redoStack.length > 0;
  }

  undo() {
    const prev = this.undoStack.pop();
    if (!prev) return;
    this.redoStack.push(this.snapshot());
    this.project = JSON.parse(prev);
    this.validateSelection();
    this.emit("project");
    this.scheduleSave();
  }

  redo() {
    const next = this.redoStack.pop();
    if (!next) return;
    this.undoStack.push(this.snapshot());
    this.project = JSON.parse(next);
    this.validateSelection();
    this.emit("project");
    this.scheduleSave();
  }

  load(project: Project, sourceFile: string | null = null) {
    this.project = normalizeProject(project);
    this.sourceFile = sourceFile;
    this.undoStack = [];
    this.redoStack = [];
    this.selection = null;
    this.emit("project");
    this.emit("selection");
    this.scheduleSave();
  }

  select(selection: Selection) {
    this.selection = selection;
    this.emit("selection");
  }

  setView(partial: Partial<ViewState>) {
    Object.assign(this.view, partial);
    this.emit("view");
  }

  room(id: string): Room | undefined {
    return this.project.rooms.find((r) => r.id === id);
  }

  furniture(id: string): Furniture | undefined {
    return this.project.furniture.find((f) => f.id === id);
  }

  private validateSelection() {
    const s = this.selection;
    if (!s) return;
    const exists =
      (s.kind === "room" && this.room(s.id)) ||
      (s.kind === "furniture" && this.furniture(s.id)) ||
      (s.kind === "opening" && this.room(s.roomId)?.openings.some((o) => o.id === s.id));
    if (!exists) {
      this.selection = null;
      this.emit("selection");
    }
  }

  private scheduleSave() {
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.saveLocal(), 400);
  }

  saveLocal(): boolean {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ project: this.project, sourceFile: this.sourceFile }));
      return true;
    } catch (err) {
      console.warn("Projekt se nevešel do localStorage (velké obrázky?)", err);
      return false;
    }
  }

  static loadLocal(): { project: Project; sourceFile: string | null } | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      return { project: normalizeProject(data.project), sourceFile: data.sourceFile ?? null };
    } catch {
      return null;
    }
  }
}
