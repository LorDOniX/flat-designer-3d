import { lShapePoints } from "./geometry";
import type { CatalogItem, FurnitureSpec, TextureKind } from "./types";

export const CATEGORIES = {
  ROOM20: "Pokojíček 2.0",
  KITCHEN: "Kuchyně",
  ROOM: "Pokoj",
  LIVING_ROOM: "Obývák",
  BEDROOM: "Ložnice",
  HALL: "Předsíň",
  BATHROOM: "Koupelna",
  OBSTACLE: "Překážky",
  OTHERS: "Ostatní",
} as const;

export const OBSTACLE_COLOR = "#8a8a8a";

export const TEXTURES: { id: TextureKind; title: string }[] = [
  { id: "none", title: "Bez textury" },
  { id: "wood", title: "Dřevo" },
  { id: "fabric", title: "Látka" },
  { id: "tiles", title: "Dlažba" },
  { id: "marble", title: "Mramor" },
  { id: "metal", title: "Kov" },
  { id: "image", title: "Vlastní obrázek" },
];

type Short = [id: string, category: string, name: string, width: number, depth: number, height: number, color: string, texture?: TextureKind, extra?: Partial<FurnitureSpec>];

const WOOD = "#c8a27a";
const WHITE = "#f2f2f2";
const FABRIC = "#6f7f99";

const ITEMS: Short[] = [
  ["DP20PP", CATEGORIES.ROOM20, "Patrová postel", 2.47, 0.95, 1.6, WOOD, "wood"],
  ["DP20S", CATEGORIES.ROOM20, "Skříň", 1.2, 0.568, 2.0, WHITE],
  ["DP20H", CATEGORIES.ROOM20, "Hračky skříň", 1.2, 0.44, 0.9, WHITE],
  ["DP20DS", CATEGORIES.ROOM20, "Dětský stolek", 0.83, 0.58, 0.55, WOOD, "wood"],
  ["DP20K", CATEGORIES.ROOM20, "Knihovna", 0.4, 0.28, 1.2, WOOD, "wood"],
  ["JIS", CATEGORIES.KITCHEN, "Jídelní stůl", 1.2, 0.8, 0.75, WOOD, "wood"],
  ["LED", CATEGORIES.KITCHEN, "Lednička", 0.6, 0.7, 1.85, "#e8e8e8", "metal"],
  ["KI4", CATEGORIES.KITCHEN, "Dílek kuchyně 40", 0.4, 0.65, 0.9, WHITE],
  ["KI6", CATEGORIES.KITCHEN, "Dílek kuchyně 60", 0.6, 0.65, 0.9, WHITE],
  ["KI8", CATEGORIES.KITCHEN, "Dílek kuchyně 80", 0.8, 0.65, 0.9, WHITE],
  ["KH6", CATEGORIES.KITCHEN, "Horní skříňka 60", 0.6, 0.35, 0.7, WHITE, "none", { elevation: 1.45 }],
  ["TRO", CATEGORIES.KITCHEN, "Trouba", 0.6, 0.65, 0.9, "#444444", "metal"],
  ["MYC", CATEGORIES.KITCHEN, "Myčka", 0.6, 0.65, 0.9, "#d0d0d0", "metal"],
  ["DRE", CATEGORIES.KITCHEN, "Dřez", 0.6, 0.65, 0.9, "#b8b8b8", "metal"],
  ["PTS", CATEGORIES.KITCHEN, "Potravinová skříň", 0.6, 0.65, 2.1, WHITE],
  ["ZID", CATEGORIES.KITCHEN, "Židle", 0.48, 0.53, 0.9, WOOD, "wood"],
  ["STP", CATEGORIES.ROOM, "Stůl", 1.2, 0.8, 0.75, WOOD, "wood"],
  ["VST", CATEGORIES.ROOM, "Velký stůl", 1.8, 0.8, 0.75, WOOD, "wood"],
  ["PBP", CATEGORIES.ROOM, "Přebalovací pult", 0.78, 1.2, 0.95, WHITE],
  ["MSP", CATEGORIES.ROOM, "Menší skříň", 0.8, 0.4, 1.2, WHITE],
  ["VSP", CATEGORIES.ROOM, "Velká skříň", 2.8, 0.56, 2.2, WHITE],
  ["DPO", CATEGORIES.ROOM, "Dětská postýlka", 1.6, 0.8, 0.8, WHITE, "none", { url: "https://www.babynabytek.cz/p/6066-detska-postel-clasic-bila/" }],
  ["NPO", CATEGORIES.ROOM, "Postel pro jednoho", 2, 0.9, 0.5, FABRIC, "fabric"],
  ["STO", CATEGORIES.LIVING_ROOM, "Konferenční stůl", 0.65, 0.5, 0.45, WOOD, "wood"],
  ["PST", CATEGORIES.LIVING_ROOM, "Placatá stěna", 0.45, 2.8, 1.8, WHITE],
  ["TV", CATEGORIES.LIVING_ROOM, "Televize 55\"", 1.23, 0.08, 0.72, "#202020", "none", { elevation: 0.55 }],
  ["LKT", CATEGORIES.BEDROOM, "Komoda na TV", 0.92, 0.34, 0.6, WOOD, "wood"],
  ["NST", CATEGORIES.BEDROOM, "Noční stolek", 0.46, 0.42, 0.5, WOOD, "wood"],
  ["POS", CATEGORIES.BEDROOM, "Postel", 2.1, 1.8, 0.5, FABRIC, "fabric"],
  ["SL1", CATEGORIES.BEDROOM, "Malé skříně", 1.2, 0.4, 0.9, WHITE],
  ["SL2", CATEGORIES.BEDROOM, "Velká skříň", 0.65, 2, 2.2, WHITE],
  ["PO2", CATEGORIES.BEDROOM, "Postýlka", 0.64, 1.23, 0.9, WHITE],
  ["OSS", CATEGORIES.BEDROOM, "Osvětlený stůl", 0.95, 0.43, 0.75, WOOD, "wood"],
  ["PUS", CATEGORIES.BEDROOM, "Původní stůl", 1.4, 0.7, 0.75, WOOD, "wood"],
  ["BOS", CATEGORIES.HALL, "Botník, skříně", 0.4, 1.75, 2.0, WHITE],
  ["SUS", CATEGORIES.HALL, "Sušička", 0.6, 0.65, 0.85, WHITE, "metal"],
  ["KOC", CATEGORIES.HALL, "Kočárek", 0.6, 1.15, 1.0, "#555555", "fabric"],
  ["VAN", CATEGORIES.BATHROOM, "Vana", 0.74, 1.7, 0.55, "#fafafa", "marble"],
  ["VA2", CATEGORIES.BATHROOM, "Menší vana", 0.7, 1.5, 0.55, "#fafafa", "marble"],
  ["UMY", CATEGORIES.BATHROOM, "Umyvadlo", 0.6, 0.47, 0.85, "#fafafa", "marble"],
  ["PRA", CATEGORIES.BATHROOM, "Pračka", 0.6, 0.45, 0.85, WHITE, "metal"],
  ["SKK", CATEGORIES.BATHROOM, "Skříňka", 0.76, 0.31, 1.6, WHITE, "none", { url: "https://www.sconto.cz/produkt/vysoka-koupelnova-skrin-pool-bila-vysoky-lesk-414178911" }],
  ["KNP", CATEGORIES.BATHROOM, "Koš na prádlo", 0.44, 0.35, 0.6, "#9a9a9a", "fabric", { url: "https://www.alza.cz/curver-kos-na-spinave-pradlo-infinity-59l-sedy-d5710248.htm" }],
  ["SLO", CATEGORIES.OBSTACLE, "Sloup / výstupek", 0.3, 0.3, 2.6, OBSTACLE_COLOR],
  ["RAD", CATEGORIES.OBSTACLE, "Radiátor", 1.0, 0.1, 0.6, "#dddddd", "metal", { elevation: 0.15 }],
  ["KUL", CATEGORIES.OTHERS, "Kulatý stolek", 0.6, 0.6, 0.5, WOOD, "wood", { shape: "cylinder" }],
];

function toSpec([id, category, name, width, depth, height, color, texture = "none", extra = {}]: Short): CatalogItem {
  return {
    id,
    category,
    name,
    shape: "box",
    width,
    depth,
    height,
    elevation: 0,
    color,
    texture,
    textureScale: 0.6,
    ...extra,
  };
}

export const BUILTIN_CATALOG: CatalogItem[] = [
  ...ITEMS.map(toSpec),
  {
    id: "GAU",
    category: CATEGORIES.LIVING_ROOM,
    name: "Gauč (L)",
    shape: "polygon",
    width: 2.7,
    depth: 2,
    height: 0.85,
    elevation: 0,
    points: lShapePoints(2.7, 2, 1.05, 1).map((p) => ({ x: 2.7 - p.x, y: p.y })).reverse(),
    color: FABRIC,
    texture: "fabric",
    textureScale: 0.4,
  },
];

export function findCatalogItem(id: string, extra: CatalogItem[] = []): CatalogItem | undefined {
  return extra.find((c) => c.id === id) ?? BUILTIN_CATALOG.find((c) => c.id === id);
}
