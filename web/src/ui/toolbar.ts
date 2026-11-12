import type { Store, ViewState } from "../model/store";
import { safeFileName } from "../io/files";
import { captureView, capturePlan, downloadCanvas } from "../scene/screenshot";
import type { SceneView } from "../scene/view";
import { button, h } from "./dom";

function segmented<K extends keyof ViewState>(store: Store, key: K, options: [ViewState[K], string, string?][]) {
  return h(
    "div",
    { class: "segmented" },
    options.map(([value, label, title]) =>
      h("button", {
        type: "button",
        class: store.view[key] === value ? "active" : "",
        title: title ?? "",
        textContent: label,
        onclick: () => store.setView({ [key]: value } as Partial<ViewState>),
      }),
    ),
  );
}

export class Toolbar {
  private root: HTMLElement;
  private store: Store;
  private view: SceneView;

  constructor(root: HTMLElement, store: Store, view: SceneView) {
    this.root = root;
    this.store = store;
    this.view = view;
    store.subscribe((reason) => {
      if (reason === "view" || reason === "project") this.render();
    });
    this.render();
  }

  render() {
    const s = this.store;
    const name = safeFileName(s.project.name);
    const undo = button("↶", () => s.undo(), "icon", "Zpět (Ctrl+Z)");
    const redo = button("↷", () => s.redo(), "icon", "Znovu (Ctrl+Y)");
    undo.disabled = !s.canUndo;
    redo.disabled = !s.canRedo;
    this.root.replaceChildren(
      h("strong", { class: "brand" }, "Plánovač bytu"),
      h("div", { class: "group" }, undo, redo),
      h("div", { class: "group" }, h("span", null, "Pohled"), segmented(s, "camera", [["perspective", "3D"], ["top", "Shora", "Pohled shora (T)"]])),
      h(
        "div",
        { class: "group" },
        h("span", null, "Přesouvat"),
        segmented(s, "mode", [
          ["furniture", "Nábytek"],
          ["rooms", "Místnosti", "Tažením podlahy přesunete celou místnost"],
        ]),
      ),
      h(
        "div",
        { class: "group" },
        h("span", null, "Stěny"),
        segmented(s, "walls", [
          ["full", "Plné"],
          ["transparent", "Průsvitné", "Průsvitné zdi – je vidět dovnitř místností"],
          ["low", "Nízké"],
          ["hidden", "Skryté"],
        ]),
      ),
      h(
        "div",
        { class: "group" },
        h("span", null, "Popisky"),
        h("button", {
          type: "button",
          class: s.view.roomLabels ? "toggle active" : "toggle",
          textContent: "Místnosti",
          onclick: () => s.setView({ roomLabels: !s.view.roomLabels }),
        }),
        h("button", {
          type: "button",
          class: s.view.furnitureLabels ? "toggle active" : "toggle",
          textContent: "Nábytek",
          onclick: () => s.setView({ furnitureLabels: !s.view.furnitureLabels }),
        }),
      ),
      h("div", { class: "spacer" }),
      h(
        "div",
        { class: "group" },
        button("⤢ Celý byt", () => this.view.fit(), "", "Zobrazit celý byt"),
        button("📷 Snímek", () => downloadCanvas(captureView(this.view, s), `${name}-pohled.png`), "", "Uložit aktuální pohled jako PNG"),
        button("📐 Půdorys", () => downloadCanvas(capturePlan(this.view, s), `${name}-pudorys.png`), "primary", "Pohled shora s měřítkem (PNG)"),
      ),
    );
  }
}
