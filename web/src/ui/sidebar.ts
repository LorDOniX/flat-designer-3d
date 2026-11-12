import { BUILTIN_CATALOG, CATEGORIES, TEXTURES } from "../model/catalog";
import { createProject, uid } from "../model/defaults";
import { fmt, lShapePoints, polygonArea, rectPoints, uShapePoints } from "../model/geometry";
import type { Store } from "../model/store";
import type { CatalogItem, FurnitureShape, FurnitureSpec, TextureKind } from "../model/types";
import {
  downloadProject,
  listServerProjects,
  loadServerProject,
  parseProject,
  readFile,
  readImage,
  safeFileName,
  saveServerProject,
  type ServerProjectInfo,
} from "../io/files";
import type { SceneView } from "../scene/view";
import { addFurniture, addRoom } from "./actions";
import { button, checkField, colorField, fileButton, h, numberField, rerender, section, selectField, textField, toast } from "./dom";

type Tab = "project" | "rooms" | "furniture";

const SHAPES: { id: FurnitureShape | "L"; title: string }[] = [
  { id: "box", title: "Kvádr" },
  { id: "cylinder", title: "Válec / ovál" },
  { id: "L", title: "Tvar L" },
];

export class Sidebar {
  private tab: Tab = "furniture";
  private category: string = CATEGORIES.LIVING_ROOM;
  private search = "";
  private serverProjects: ServerProjectInfo[] | null = null;
  private newRoom = { name: "Pokoj", shape: "rect" as "rect" | "L" | "U", width: 4, depth: 3 };
  private custom: FurnitureSpec & { shapeChoice: FurnitureShape | "L" } = {
    name: "Můj nábytek",
    category: "Vlastní",
    shape: "box",
    shapeChoice: "box",
    width: 1,
    depth: 0.5,
    height: 0.8,
    elevation: 0,
    color: "#d9c3a5",
    texture: "none",
    textureScale: 0.6,
  };
  private body: HTMLElement;
  private frame = 0;

  private store: Store;
  private view: SceneView;

  constructor(root: HTMLElement, store: Store, view: SceneView) {
    this.store = store;
    this.view = view;
    this.body = h("div", { class: "sidebar-body" });
    root.append(this.tabs(), this.body);
    store.subscribe((reason) => {
      if (reason === "project" || reason === "selection") this.schedule();
    });
    this.render();
    void this.refreshServer();
  }

  private tabs() {
    const items: [Tab, string][] = [
      ["project", "Projekt"],
      ["rooms", "Místnosti"],
      ["furniture", "Nábytek"],
    ];
    const nav = h(
      "nav",
      { class: "tabs" },
      items.map(([id, title]) =>
        h("button", {
          type: "button",
          class: id === this.tab ? "active" : "",
          dataset: { tab: id },
          onclick: () => {
            this.tab = id;
            nav.querySelectorAll("button").forEach((b) => b.classList.toggle("active", b.dataset.tab === id));
            this.render();
          },
          textContent: title,
        }),
      ),
    );
    return nav;
  }

  private schedule() {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.render());
  }

  render() {
    const content = this.tab === "project" ? this.renderProject() : this.tab === "rooms" ? this.renderRooms() : this.renderFurniture();
    rerender(this.body, content);
  }

  private async refreshServer() {
    this.serverProjects = await listServerProjects();
    if (this.tab === "project") this.render();
  }

  // ------------------------------------------------------------------ project

  private async openJson(text: string, sourceFile: string | null) {
    try {
      const { project, legacy } = parseProject(JSON.parse(text));
      this.store.load(project, legacy ? null : sourceFile);
      this.view.fit();
      toast(legacy ? "Načten projekt ze staré aplikace – místnosti jsou rozmístěné vedle sebe, posuňte je podle půdorysu." : "Projekt načten");
    } catch (err) {
      toast(`Soubor nelze načíst: ${err}`, "error");
    }
  }

  private renderProject(): Node[] {
    const { project } = this.store;
    const colors = project.settings.colors;
    const setColor = (key: keyof typeof colors) => (v: string) => this.store.update((p) => (p.settings.colors[key] = v));
    const totalArea = project.rooms.reduce((s, r) => s + polygonArea(r.points), 0);
    const u = project.underlay;
    const out: Node[] = [];

    out.push(
      section(
        "Projekt",
        textField("Název", project.name, (v) => this.store.update((p) => (p.name = v.trim() || p.name)), "p-name"),
        h("p", { class: "muted" }, `Místností: ${project.rooms.length}, plocha ${fmt(totalArea, 1)} m², předmětů: ${project.furniture.length}`),
        h(
          "div",
          { class: "row wrap" },
          button("Nový", () => {
            if (confirm("Začít nový projekt? Neuložené změny budou ztraceny.")) {
              this.store.load(createProject());
              this.view.fit();
            }
          }),
          fileButton("Otevřít JSON…", ".json,application/json", async (file) => this.openJson(await readFile(file), null)),
          button("Stáhnout JSON", () => downloadProject(this.store.project), "primary"),
        ),
      ),
    );

    if (this.serverProjects) {
      const fileInput = h("input", { type: "text", value: this.store.sourceFile ?? `${safeFileName(project.name)}.json`, dataset: { key: "srv-file" } });
      out.push(
        section(
          "Složka projects",
          h(
            "ul",
            { class: "list" },
            this.serverProjects.map((sp) =>
              h(
                "li",
                {
                  onclick: async () => {
                    try {
                      const json = await loadServerProject(sp.file);
                      await this.openJson(JSON.stringify(json), sp.file);
                    } catch (err) {
                      toast(String(err), "error");
                    }
                  },
                },
                h("span", null, sp.name),
                h("small", null, `${sp.file}${sp.legacy ? " · starý formát" : ""}`),
              ),
            ),
          ),
          h("label", { class: "field" }, h("span", null, "Soubor"), fileInput),
          h(
            "div",
            { class: "row" },
            button(
              "Uložit do složky",
              async () => {
                let file = fileInput.value.trim();
                if (!file.endsWith(".json")) file += ".json";
                const existing = this.serverProjects?.find((p) => p.file === file);
                if (existing && file !== this.store.sourceFile && !confirm(`Soubor ${file} už existuje${existing.legacy ? " (starý formát)" : ""}. Přepsat?`)) return;
                try {
                  await saveServerProject(file, this.store.project);
                  this.store.sourceFile = file;
                  toast(`Uloženo do projects/${file}`);
                  await this.refreshServer();
                } catch (err) {
                  toast(String(err), "error");
                }
              },
              "primary",
            ),
            button("Obnovit seznam", () => void this.refreshServer()),
          ),
        ),
      );
    }

    out.push(
      section(
        "Barvy a nastavení",
        h(
          "div",
          { class: "grid2" },
          colorField("Podlaha", colors.floor, setColor("floor")),
          colorField("Stěny", colors.wall, setColor("wall")),
          colorField("Okna", colors.window, setColor("window")),
          colorField("Dveře", colors.door, setColor("door")),
        ),
        selectField(
          "Krok posunu",
          String(project.settings.grid),
          [
            { id: "0.001", title: "1 mm" },
            { id: "0.01", title: "1 cm" },
            { id: "0.05", title: "5 cm" },
            { id: "0.1", title: "10 cm" },
          ],
          (v) => this.store.update((p) => (p.settings.grid = parseFloat(v))),
        ),
      ),
    );

    out.push(
      section(
        "Podklad – obrázek půdorysu",
        h("p", { class: "muted" }, "Nahrajte sken půdorysu, zadejte jeho skutečnou šířku v metrech a obkreslete podle něj místnosti."),
        fileButton("Nahrát obrázek…", "image/*", async (file) => {
          const image = await readImage(file);
          this.store.update((p) => {
            p.underlay = { image, x: 0, y: 0, width: p.underlay?.width ?? 10, opacity: 0.6, visible: true };
          });
        }),
        u
          ? [
              h(
                "div",
                { class: "grid2" },
                numberField("Šířka", u.width, (v) => this.store.update((p) => (p.underlay!.width = Math.max(0.1, v))), { unit: "m", key: "u-w" }),
                numberField("Průhlednost", u.opacity, (v) => this.store.update((p) => (p.underlay!.opacity = Math.min(1, Math.max(0, v)))), {
                  step: 0.1,
                  key: "u-o",
                }),
                numberField("X", u.x, (v) => this.store.update((p) => (p.underlay!.x = v)), { unit: "m", key: "u-x" }),
                numberField("Y", u.y, (v) => this.store.update((p) => (p.underlay!.y = v)), { unit: "m", key: "u-y" }),
              ),
              h(
                "div",
                { class: "row" },
                checkField("Zobrazit", u.visible, (v) => this.store.update((p) => (p.underlay!.visible = v))),
                button("Odstranit", () => this.store.update((p) => delete p.underlay), "danger"),
              ),
            ]
          : null,
      ),
    );
    return out;
  }

  // ------------------------------------------------------------------ rooms

  private renderRooms(): Node[] {
    const { project, selection } = this.store;
    const nr = this.newRoom;
    const points = () => {
      if (nr.shape === "L") return lShapePoints(nr.width, nr.depth, nr.width / 2, nr.depth / 2);
      if (nr.shape === "U") return uShapePoints(nr.width, nr.depth, nr.width / 3, nr.width / 3, nr.depth / 2);
      return rectPoints(nr.width, nr.depth);
    };
    return [
      section(
        "Místnosti",
        h(
          "ul",
          { class: "list" },
          project.rooms.map((r) =>
            h(
              "li",
              {
                class: selection?.kind === "room" && selection.id === r.id ? "active" : "",
                onclick: () => {
                  this.store.select({ kind: "room", id: r.id });
                  this.view.fitRoom(r.id);
                },
              },
              h("span", null, r.name),
              h("small", null, `${fmt(polygonArea(r.points), 1)} m² · ${r.openings.length} otvorů`),
            ),
          ),
        ),
        h(
          "p",
          { class: "muted" },
          "Místnosti přesouvejte myší v režimu „Místnosti“ (horní lišta) – přichytávají se k sousedním tak, aby mezera odpovídala tloušťce zdi. Nábytek uvnitř se posouvá s nimi.",
        ),
      ),
      section(
        "Přidat místnost",
        textField("Název", nr.name, (v) => (nr.name = v), "nr-name"),
        selectField(
          "Tvar",
          nr.shape,
          [
            { id: "rect", title: "Obdélník" },
            { id: "L", title: "Tvar L" },
            { id: "U", title: "Tvar U" },
          ],
          (v) => (nr.shape = v),
          "nr-shape",
        ),
        h(
          "div",
          { class: "grid2" },
          numberField("Šířka", nr.width, (v) => (nr.width = Math.max(0.5, v)), { unit: "m", key: "nr-w" }),
          numberField("Hloubka", nr.depth, (v) => (nr.depth = Math.max(0.5, v)), { unit: "m", key: "nr-d" }),
        ),
        button("Přidat místnost", () => addRoom(this.store, nr.name, points()), "primary"),
        h("p", { class: "muted" }, "Body tvaru, zdi, dveře a okna upravíte v pravém panelu po výběru místnosti."),
      ),
    ];
  }

  // ------------------------------------------------------------------ furniture

  private renderFurniture(): Node[] {
    const { project, selection } = this.store;
    const all: CatalogItem[] = [...project.catalog, ...BUILTIN_CATALOG];
    const categories = [...new Set(all.map((c) => c.category))];
    if (!categories.includes(this.category)) this.category = categories[0];
    const q = this.search.trim().toLowerCase();
    const items = all.filter((c) => (q ? c.name.toLowerCase().includes(q) : c.category === this.category));
    const searchInput = h("input", {
      type: "search",
      placeholder: "Hledat v katalogu…",
      value: this.search,
      dataset: { key: "search" },
      oninput: () => {
        this.search = searchInput.value;
        this.schedule();
      },
    });
    const c = this.custom;
    const customSpec = (): FurnitureSpec => {
      const { shapeChoice, ...spec } = structuredClone(c);
      if (shapeChoice === "L") {
        return { ...spec, shape: "polygon", points: lShapePoints(spec.width, spec.depth, Math.min(spec.width, spec.depth) * 0.5, Math.min(spec.width, spec.depth) * 0.5) };
      }
      return { ...spec, shape: shapeChoice, points: undefined };
    };

    return [
      section(
        "Katalog",
        searchInput,
        q
          ? null
          : h(
              "div",
              { class: "chips" },
              categories.map((cat) =>
                h("button", {
                  type: "button",
                  class: cat === this.category ? "chip active" : "chip",
                  textContent: cat,
                  onclick: () => {
                    this.category = cat;
                    this.render();
                  },
                }),
              ),
            ),
        h(
          "ul",
          { class: "list catalog" },
          items.map((item) =>
            h(
              "li",
              { title: "Kliknutím přidáte do vybrané místnosti", onclick: () => addFurniture(this.store, item) },
              h("i", { class: "swatch", style: `background:${item.color}` }),
              h("span", null, item.name),
              h("small", null, `${Math.round(item.width * 100)}×${Math.round(item.depth * 100)}×${Math.round(item.height * 100)} cm`),
              project.catalog.includes(item)
                ? h("button", {
                    type: "button",
                    class: "icon",
                    title: "Odebrat z katalogu",
                    textContent: "✕",
                    onclick: (e: Event) => {
                      e.stopPropagation();
                      this.store.update((p) => (p.catalog = p.catalog.filter((x) => x.id !== item.id)));
                    },
                  })
                : null,
            ),
          ),
        ),
      ),
      section(
        "Vlastní nábytek",
        textField("Název", c.name, (v) => (c.name = v), "c-name"),
        textField("Kategorie", c.category, (v) => (c.category = v.trim() || "Vlastní"), "c-cat"),
        selectField("Tvar", c.shapeChoice, SHAPES, (v) => (c.shapeChoice = v), "c-shape"),
        h(
          "div",
          { class: "grid2" },
          numberField("Šířka", c.width, (v) => (c.width = Math.max(0.01, v)), { unit: "cm", factor: 100, step: 1, key: "c-w" }),
          numberField("Hloubka", c.depth, (v) => (c.depth = Math.max(0.01, v)), { unit: "cm", factor: 100, step: 1, key: "c-d" }),
          numberField("Výška", c.height, (v) => (c.height = Math.max(0.01, v)), { unit: "cm", factor: 100, step: 1, key: "c-h" }),
          numberField("Od podlahy", c.elevation, (v) => (c.elevation = Math.max(0, v)), { unit: "cm", factor: 100, step: 1, key: "c-e" }),
          colorField("Barva", c.color, (v) => (c.color = v), "c-color"),
          selectField(
            "Textura",
            c.texture,
            TEXTURES.filter((t) => t.id !== "image"),
            (v: TextureKind) => (c.texture = v),
            "c-tex",
          ),
        ),
        h(
          "div",
          { class: "row" },
          button("Přidat do bytu", () => addFurniture(this.store, customSpec()), "primary"),
          button("Uložit do katalogu", () => {
            const item = { ...customSpec(), id: uid("c") };
            this.store.update((p) => p.catalog.push(item));
            this.category = item.category;
            toast(`„${item.name}“ uloženo do katalogu projektu`);
          }),
        ),
        h("p", { class: "muted" }, "Texturu z vlastního obrázku a další detaily nastavíte v pravém panelu po výběru předmětu."),
      ),
      section(
        `V bytě (${project.furniture.length})`,
        h(
          "ul",
          { class: "list" },
          [...project.furniture]
            .sort((a, b) => a.name.localeCompare(b.name, "cs"))
            .map((f) =>
              h(
                "li",
                {
                  class: selection?.kind === "furniture" && selection.id === f.id ? "active" : "",
                  onclick: () => this.store.select({ kind: "furniture", id: f.id }),
                },
                h("i", { class: "swatch", style: `background:${f.color}` }),
                h("span", null, f.name),
                h("small", null, f.locked ? "🔒" : "🔓"),
              ),
            ),
        ),
      ),
    ];
  }
}
