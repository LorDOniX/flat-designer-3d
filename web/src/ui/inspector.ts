import { createOpening, uid } from "../model/defaults";
import { TEXTURES } from "../model/catalog";
import { bbox, fmt, furnitureFootprint, outsideArea, polygonArea, roomEdges } from "../model/geometry";
import { canPlace } from "../model/placement";
import type { Store } from "../model/store";
import type { Furniture, Opening, Project, Room, TextureKind } from "../model/types";
import { readImage, safeFileName } from "../io/files";
import { capturePlan, downloadCanvas } from "../scene/screenshot";
import type { SceneView } from "../scene/view";
import { deleteSelection, duplicateSelection, rotateSelection } from "./actions";
import { button, checkField, colorField, fileButton, h, numberField, rerender, section, selectField, textField, toast } from "./dom";

const cm = { unit: "cm", factor: 100, step: 1 } as const;

export class Inspector {
  private frame = 0;

  private root: HTMLElement;
  private store: Store;
  private view: SceneView;

  constructor(root: HTMLElement, store: Store, view: SceneView) {
    this.root = root;
    this.store = store;
    this.view = view;
    store.subscribe((reason) => {
      if (reason === "project" || reason === "selection") this.schedule();
    });
    this.render();
  }

  private schedule() {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.render());
  }

  render() {
    const sel = this.store.selection;
    let content: Node[];
    if (sel?.kind === "furniture") content = this.furniture(sel.id);
    else if (sel?.kind === "room") content = this.room(sel.id);
    else if (sel?.kind === "opening") content = this.opening(sel.roomId, sel.id);
    else content = this.empty();
    this.root.classList.toggle("empty", !sel);
    rerender(this.root, content);
  }

  private empty(): Node[] {
    return [
      section(
        "Nápověda",
        h(
          "ul",
          { class: "help" },
          h("li", null, "Klik na předmět = výběr, tažení = přesun."),
          h("li", null, "Klik na dveře = otevřít / zavřít."),
          h("li", null, "Klik na podlahu = výběr místnosti."),
          h("li", null, "Levé tlačítko + tažení = otáčení pohledu, pravé = posun, kolečko = zoom."),
          h(
            "li",
            null,
            h("kbd", null, "W"), h("kbd", null, "A"), h("kbd", null, "S"), h("kbd", null, "D"),
            " pohyb kamery, ", h("kbd", null, "mezerník"), "/", h("kbd", null, "C"), " nahoru/dolů, se ", h("kbd", null, "Shift"), " rychleji",
          ),
          h("li", null, "Stěny „Průsvitné“ v horní liště – je vidět dovnitř místností."),
          h("li", null, h("kbd", null, "R"), " otočit o 90°, ", h("kbd", null, "Q"), "/", h("kbd", null, "E"), " o 15°"),
          h("li", null, h("kbd", null, "šipky"), " posun (se ", h("kbd", null, "Shift"), " 10×)"),
          h("li", null, h("kbd", null, "L"), " zámek, ", h("kbd", null, "Ctrl+D"), " duplikovat, ", h("kbd", null, "Del"), " smazat"),
          h("li", null, h("kbd", null, "Ctrl+Z"), " / ", h("kbd", null, "Ctrl+Y"), " zpět / znovu, ", h("kbd", null, "T"), " pohled shora"),
          h("li", null, "Zamčený předmět nejde vysunout mimo zdi. Odemčený ano – část mimo místnost se zobrazí červeně."),
        ),
      ),
    ];
  }

  // ------------------------------------------------------------------ furniture

  private furniture(id: string): Node[] {
    const f = this.store.furniture(id);
    if (!f) return this.empty();
    const set = (mutate: (f: Furniture) => void) =>
      this.store.update((p) => {
        const item = p.furniture.find((x) => x.id === id);
        if (item) mutate(item);
      });
    const setPos = (x: number, y: number) => {
      if (!canPlace(f, this.store.project.rooms, { x, y })) {
        toast("Zamčený předmět nelze posunout mimo zdi.", "error");
        this.render();
        return;
      }
      set((item) => {
        item.x = x;
        item.y = y;
      });
    };
    const resize = (key: "width" | "depth", value: number) =>
      set((item) => {
        const v = Math.max(0.01, value);
        if (item.points) {
          const k = v / item[key];
          item.points = item.points.map((p) => (key === "width" ? { x: p.x * k, y: p.y } : { x: p.x, y: p.y * k }));
        }
        item[key] = v;
      });
    const outside = outsideArea(furnitureFootprint(f), this.store.project.rooms);
    const shapes = [
      { id: "box", title: "Kvádr" },
      { id: "cylinder", title: "Válec / ovál" },
      ...(f.points ? [{ id: "polygon", title: "Mnohoúhelník" }] : []),
    ] as { id: Furniture["shape"]; title: string }[];

    return [
      section(
        "Předmět",
        textField("Název", f.name, (v) => set((i) => (i.name = v)), "f-name"),
        textField("Kategorie", f.category, (v) => set((i) => (i.category = v)), "f-cat"),
        h(
          "div",
          { class: "grid2" },
          numberField("X", f.x, (v) => setPos(v, f.y), { unit: "m", key: "f-x" }),
          numberField("Y", f.y, (v) => setPos(f.x, v), { unit: "m", key: "f-y" }),
        ),
        h(
          "div",
          { class: "row" },
          numberField("Otočení", f.rotation, (v) => rotateSelection(this.store, v - f.rotation), { unit: "°", step: 1, key: "f-rot" }),
          button("⟲", () => rotateSelection(this.store, -90), "icon", "Otočit o -90°"),
          button("⟳", () => rotateSelection(this.store, 90), "icon", "Otočit o 90° (R)"),
        ),
        checkField("Zamknout – nelze vysunout mimo zdi (L)", f.locked, (v) => set((i) => (i.locked = v)), "f-lock"),
        outside > 1e-4 ? h("p", { class: "warn" }, `Mimo místnost: ${fmt(outside, 3)} m² (červeně ve 3D)`) : null,
      ),
      section(
        "Rozměry",
        h(
          "div",
          { class: "grid2" },
          numberField("Šířka", f.width, (v) => resize("width", v), { ...cm, key: "f-w" }),
          numberField("Hloubka", f.depth, (v) => resize("depth", v), { ...cm, key: "f-d" }),
          numberField("Výška", f.height, (v) => set((i) => (i.height = Math.max(0.01, v))), { ...cm, key: "f-h" }),
          numberField("Od podlahy", f.elevation, (v) => set((i) => (i.elevation = Math.max(0, v))), { ...cm, key: "f-e" }),
        ),
        selectField("Tvar", f.shape, shapes, (v) => set((i) => (i.shape = v)), "f-shape"),
      ),
      section(
        "Vzhled",
        h(
          "div",
          { class: "grid2" },
          colorField("Barva", f.color, (v) => set((i) => (i.color = v)), "f-color"),
          selectField(
            "Textura",
            f.texture,
            TEXTURES.filter((t) => t.id !== "image" || f.textureImage),
            (v: TextureKind) => set((i) => (i.texture = v)),
            "f-tex",
          ),
          numberField("Velikost vzoru", f.textureScale, (v) => set((i) => (i.textureScale = Math.max(0.02, v))), { unit: "m", step: 0.05, key: "f-ts" }),
        ),
        h(
          "div",
          { class: "row" },
          fileButton("Obrázek textury…", "image/*", async (file) => {
            const image = await readImage(file, 1024);
            set((i) => {
              i.textureImage = image;
              i.texture = "image";
            });
          }),
          f.textureImage
            ? button("Odebrat obrázek", () =>
                set((i) => {
                  delete i.textureImage;
                  if (i.texture === "image") i.texture = "none";
                }),
              )
            : null,
        ),
        textField("Odkaz (e-shop)", f.url ?? "", (v) => set((i) => (i.url = v.trim() || undefined)), "f-url", "https://…"),
        f.url ? h("a", { href: f.url, target: "_blank", rel: "noopener" }, "Otevřít odkaz ↗") : null,
      ),
      h(
        "div",
        { class: "row wrap actions" },
        button("Duplikovat", () => duplicateSelection(this.store)),
        button("Do katalogu", () => {
          const { id: _id, x: _x, y: _y, rotation: _r, locked: _l, ...spec } = structuredClone(f);
          this.store.update((p) => p.catalog.push({ ...spec, id: uid("c") }));
          toast(`„${f.name}“ uloženo do katalogu projektu`);
        }),
        button("Smazat", () => deleteSelection(this.store), "danger"),
      ),
    ];
  }

  // ------------------------------------------------------------------ room

  private room(id: string): Node[] {
    const room = this.store.room(id);
    if (!room) return this.empty();
    const set = (mutate: (r: Room, p: Project) => void) =>
      this.store.update((p) => {
        const r = p.rooms.find((x) => x.id === id);
        if (r) mutate(r, p);
      });
    const b = bbox(room.points);
    const edges = roomEdges(room);
    const scale = (key: "x" | "y", value: number) =>
      set((r) => {
        const size = key === "x" ? b.width : b.height;
        const k = Math.max(0.3, value) / size;
        r.points = r.points.map((p) => ({ ...p, [key]: Math.round((b[key === "x" ? "minX" : "minY"] + (p[key] - b[key === "x" ? "minX" : "minY"]) * k) * 1000) / 1000 }));
        clampOpenings(r);
      });
    const addOpening = (type: Opening["type"]) => {
      const visible = edges.filter((e) => !e.hidden);
      const edge = visible.sort((a, c) => c.length - a.length)[0] ?? edges[0];
      const o = createOpening(type, { wall: edge.index });
      o.width = Math.min(o.width, edge.length);
      o.offset = Math.max(0, (edge.length - o.width) / 2);
      set((r) => r.openings.push(o));
      this.store.select({ kind: "opening", roomId: id, id: o.id });
    };

    return [
      section(
        "Místnost",
        textField("Název", room.name, (v) => set((r) => (r.name = v)), "r-name"),
        h("p", { class: "muted" }, `Plocha ${fmt(polygonArea(room.points), 2)} m², obvod ${fmt(edges.reduce((s, e) => s + e.length, 0), 2)} m`),
        h(
          "div",
          { class: "grid2" },
          numberField("X", room.x, (v) => set((r) => (r.x = v)), { unit: "m", key: "r-x" }),
          numberField("Y", room.y, (v) => set((r) => (r.y = v)), { unit: "m", key: "r-y" }),
          numberField("Šířka", b.width, (v) => scale("x", v), { unit: "m", key: "r-w" }),
          numberField("Hloubka", b.height, (v) => scale("y", v), { unit: "m", key: "r-d" }),
          numberField("Výška stropu", room.height, (v) => set((r) => (r.height = Math.max(1, v))), { unit: "m", key: "r-h" }),
          numberField("Tloušťka zdí", room.wallThickness, (v) => set((r) => (r.wallThickness = Math.max(0, v))), { ...cm, key: "r-t" }),
          colorField("Podlaha", room.floorColor ?? this.store.project.settings.colors.floor, (v) => set((r) => (r.floorColor = v)), "r-fc"),
          selectField(
            "Vzor podlahy",
            room.floorTexture ?? "none",
            TEXTURES.filter((t) => t.id !== "image"),
            (v: TextureKind) => set((r) => (r.floorTexture = v)),
            "r-ft",
          ),
        ),
      ),
      section(
        "Dveře a okna",
        h(
          "ul",
          { class: "list" },
          room.openings.map((o) =>
            h(
              "li",
              { onclick: () => this.store.select({ kind: "opening", roomId: id, id: o.id }) },
              h("span", null, o.type === "door" ? "🚪 Dveře" : "🪟 Okno"),
              h("small", null, `stěna ${o.wall + 1} · ${Math.round(o.width * 100)} cm`),
            ),
          ),
        ),
        h("div", { class: "row" }, button("+ Dveře", () => addOpening("door")), button("+ Okno", () => addOpening("window"))),
      ),
      section(
        "Stěny",
        h("p", { class: "muted" }, "Čísla stěn jsou vidět ve 3D u vybrané místnosti. „Bez zdi“ = otevřený prostor (např. kuchyň + obývák)."),
        h(
          "table",
          { class: "walls" },
          h("tr", null, h("th", null, "#"), h("th", null, "Délka"), h("th", null, "Tloušťka [cm]"), h("th", null, "Bez zdi")),
          edges.map((e) =>
            h(
              "tr",
              null,
              h("td", null, String(e.index + 1)),
              h("td", null, `${fmt(e.length)} m`),
              h(
                "td",
                null,
                h("input", {
                  type: "number",
                  step: "1",
                  value: String(Math.round((room.walls[e.index]?.thickness ?? room.wallThickness) * 100)),
                  dataset: { key: `w-t-${e.index}` },
                  onchange: (ev: Event) => {
                    const v = parseFloat((ev.target as HTMLInputElement).value);
                    if (Number.isFinite(v)) set((r) => (r.walls[e.index] = { ...r.walls[e.index], thickness: Math.max(0, v / 100) }));
                  },
                }),
              ),
              h(
                "td",
                null,
                h("input", {
                  type: "checkbox",
                  checked: !!room.walls[e.index]?.hidden,
                  onchange: (ev: Event) => set((r) => (r.walls[e.index] = { ...r.walls[e.index], hidden: (ev.target as HTMLInputElement).checked })),
                }),
              ),
            ),
          ),
        ),
      ),
      section(
        "Tvar – body půdorysu",
        h("p", { class: "muted" }, "Souřadnice v metrech vůči pozici místnosti. Bod se vkládá doprostřed stěny za ním."),
        h(
          "table",
          { class: "points" },
          h("tr", null, h("th", null, "#"), h("th", null, "X"), h("th", null, "Y"), h("th", null, "")),
          room.points.map((p, i) =>
            h(
              "tr",
              null,
              h("td", null, String(i + 1)),
              ...(["x", "y"] as const).map((k) =>
                h(
                  "td",
                  null,
                  h("input", {
                    type: "number",
                    step: "0.01",
                    value: String(Math.round(p[k] * 1000) / 1000),
                    dataset: { key: `pt-${i}-${k}` },
                    onchange: (ev: Event) => {
                      const v = parseFloat((ev.target as HTMLInputElement).value);
                      if (Number.isFinite(v))
                        set((r) => {
                          r.points[i] = { ...r.points[i], [k]: v };
                          clampOpenings(r);
                        });
                    },
                  }),
                ),
              ),
              h(
                "td",
                { class: "nowrap" },
                button("+", () => set((r) => insertPoint(r, i)), "icon", "Vložit bod za"),
                room.points.length > 3 ? button("✕", () => set((r) => removePoint(r, i)), "icon", "Odebrat bod") : null,
              ),
            ),
          ),
        ),
      ),
      h(
        "div",
        { class: "row wrap actions" },
        button("Zaměřit", () => this.view.fitRoom(id)),
        button("Půdorys PNG", () => downloadCanvas(capturePlan(this.view, this.store, id), `${safeFileName(this.store.project.name)}-${safeFileName(room.name)}-pudorys.png`)),
        button("Smazat", () => deleteSelection(this.store), "danger"),
      ),
    ];
  }

  // ------------------------------------------------------------------ opening

  private opening(roomId: string, id: string): Node[] {
    const room = this.store.room(roomId);
    const o = room?.openings.find((x) => x.id === id);
    if (!room || !o) return this.empty();
    const edges = roomEdges(room);
    const edge = edges[o.wall];
    const set = (mutate: (o: Opening) => void) =>
      this.store.update((p) => {
        const r = p.rooms.find((x) => x.id === roomId);
        const item = r?.openings.find((x) => x.id === id);
        if (r && item) {
          mutate(item);
          clampOpenings(r);
        }
      });
    const isDoor = o.type === "door";
    return [
      section(
        isDoor ? "Dveře" : "Okno",
        h("p", { class: "muted" }, `Místnost: ${room.name}`),
        selectField(
          "Stěna",
          String(o.wall),
          edges.map((e) => ({ id: String(e.index), title: `Stěna ${e.index + 1} (${fmt(e.length)} m)${e.hidden ? " – bez zdi" : ""}` })),
          (v) => set((x) => (x.wall = parseInt(v, 10))),
          "o-wall",
        ),
        h(
          "div",
          { class: "grid2" },
          numberField("Od začátku stěny", o.offset, (v) => set((x) => (x.offset = v)), { ...cm, key: "o-off" }),
          numberField("Šířka", o.width, (v) => set((x) => (x.width = Math.max(0.1, v))), { ...cm, key: "o-w" }),
          numberField("Výška", o.height, (v) => set((x) => (x.height = Math.max(0.1, v))), { ...cm, key: "o-h" }),
          isDoor ? null : numberField("Parapet", o.sill, (v) => set((x) => (x.sill = Math.max(0, v))), { ...cm, key: "o-sill" }),
        ),
        edge ? h("p", { class: "muted" }, `Do konce stěny zbývá ${Math.round((edge.length - o.offset - o.width) * 100)} cm.`) : null,
        isDoor
          ? [
              h(
                "div",
                { class: "grid2" },
                selectField(
                  "Panty",
                  o.hinge,
                  [
                    { id: "left", title: "Vlevo" },
                    { id: "right", title: "Vpravo" },
                  ],
                  (v) => set((x) => (x.hinge = v)),
                  "o-hinge",
                ),
                selectField(
                  "Otevírání",
                  o.swing,
                  [
                    { id: "in", title: "Dovnitř" },
                    { id: "out", title: "Ven" },
                  ],
                  (v) => set((x) => (x.swing = v)),
                  "o-swing",
                ),
              ),
              h("p", { class: "muted" }, "Strana pantů platí při pohledu z místnosti na stěnu."),
              checkField("Otevřené (klik na dveře ve 3D)", o.open, (v) => set((x) => (x.open = v)), "o-open"),
            ]
          : null,
      ),
      h(
        "div",
        { class: "row wrap actions" },
        button("← Místnost", () => this.store.select({ kind: "room", id: roomId })),
        button("Smazat", () => deleteSelection(this.store), "danger"),
      ),
    ];
  }
}

/** Keeps openings within their walls after a shape / size change. */
export function clampOpenings(room: Room) {
  const edges = roomEdges(room);
  room.openings = room.openings.filter((o) => edges[o.wall]);
  for (const o of room.openings) {
    const e = edges[o.wall];
    o.width = Math.min(o.width, e.length);
    o.offset = Math.min(Math.max(0, o.offset), e.length - o.width);
    o.height = Math.min(o.height, room.height - o.sill);
  }
}

function insertPoint(room: Room, i: number) {
  const a = room.points[i];
  const b = room.points[(i + 1) % room.points.length];
  const half = Math.hypot(b.x - a.x, b.y - a.y) / 2;
  room.points.splice(i + 1, 0, { x: Math.round(((a.x + b.x) / 2) * 1000) / 1000, y: Math.round(((a.y + b.y) / 2) * 1000) / 1000 });
  room.walls.splice(i + 1, 0, { ...room.walls[i] });
  for (const o of room.openings) {
    if (o.wall > i) o.wall++;
    else if (o.wall === i && o.offset >= half) {
      o.wall++;
      o.offset -= half;
    }
  }
  clampOpenings(room);
}

function removePoint(room: Room, i: number) {
  const n = room.points.length;
  const prev = (i - 1 + n) % n;
  const affected = room.openings.filter((o) => o.wall === i || o.wall === prev);
  if (affected.length && !confirm(`Odebráním bodu se smaže ${affected.length} dveří/oken na sousedních stěnách. Pokračovat?`)) return;
  room.openings = room.openings.filter((o) => !affected.includes(o));
  room.points.splice(i, 1);
  room.walls.splice(i, 1);
  for (const o of room.openings) if (o.wall > i) o.wall--;
  clampOpenings(room);
}
