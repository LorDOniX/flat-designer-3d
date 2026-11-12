import "./style.css";
import { createProject } from "./model/defaults";
import { Store } from "./model/store";
import { SceneView } from "./scene/view";
import { deleteSelection, duplicateSelection, nudgeSelection, rotateSelection, toggleLock } from "./ui/actions";
import { Inspector } from "./ui/inspector";
import { Sidebar } from "./ui/sidebar";
import { Toolbar } from "./ui/toolbar";

const saved = Store.loadLocal();
const store = new Store(saved?.project ?? createProject());
store.sourceFile = saved?.sourceFile ?? null;

const $ = (sel: string) => document.querySelector<HTMLElement>(sel)!;
const view = new SceneView($("#viewport"), store);
new Toolbar($("#toolbar"), store, view);
new Sidebar($("#sidebar"), store, view);
new Inspector($("#inspector"), store, view);

if (import.meta.env.DEV) Object.assign(window, { store, view });

const MOVE_KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "Space", "KeyC"]);
const isTyping = (e: KeyboardEvent) => ["INPUT", "SELECT", "TEXTAREA"].includes((e.target as HTMLElement).tagName);

document.addEventListener("keyup", (e) => {
  if (MOVE_KEYS.has(e.code)) {
    view.setMoveKey(e.code, false, e.shiftKey);
    if (e.code === "Space") e.preventDefault();
  }
});
window.addEventListener("blur", () => view.clearMoveKeys());

document.addEventListener("keydown", (e) => {
  if (isTyping(e)) return;
  const ctrl = e.ctrlKey || e.metaKey;
  // e.code = physical key, so WASD works on QWERTZ and other layouts too.
  if (!ctrl && !e.altKey && MOVE_KEYS.has(e.code)) {
    view.setMoveKey(e.code, true, e.shiftKey);
    e.preventDefault();
    return;
  }
  const key = e.key.toLowerCase();
  const step = Math.max(store.project.settings.grid, 0.01) * (e.shiftKey ? 10 : 1);
  let handled = true;
  if (ctrl && key === "z" && !e.shiftKey) store.undo();
  else if (ctrl && (key === "y" || (key === "z" && e.shiftKey))) store.redo();
  else if (ctrl && key === "d") duplicateSelection(store);
  else if (ctrl) handled = false;
  else if (key === "delete" || key === "backspace") deleteSelection(store);
  else if (key === "escape") store.select(null);
  else if (key === "r") rotateSelection(store, e.shiftKey ? -90 : 90);
  else if (key === "q") rotateSelection(store, -15);
  else if (key === "e") rotateSelection(store, 15);
  else if (key === "l") toggleLock(store);
  else if (key === "t") store.setView({ camera: store.view.camera === "top" ? "perspective" : "top" });
  else if (key === "f") {
    const sel = store.selection;
    if (sel?.kind === "room") view.fitRoom(sel.id);
    else view.fit();
  } else if (key === "arrowleft") nudgeSelection(store, -step, 0);
  else if (key === "arrowright") nudgeSelection(store, step, 0);
  else if (key === "arrowup") nudgeSelection(store, 0, -step);
  else if (key === "arrowdown") nudgeSelection(store, 0, step);
  else handled = false;
  if (handled) e.preventDefault();
});
