import { normalizeProject } from "../model/defaults";
import { convertLegacyProject, isLegacyFormat } from "../model/legacy";
import type { Project } from "../model/types";
import { downloadBlob } from "../scene/screenshot";

export interface ServerProjectInfo {
  file: string;
  name: string;
  date: string;
  legacy: boolean;
}

/** Accepts both the new format and the legacy (old-web) format. */
export function parseProject(json: unknown): { project: Project; legacy: boolean } {
  if (isLegacyFormat(json)) {
    return { project: convertLegacyProject(json[0]), legacy: true };
  }
  if (json && typeof json === "object" && (json as Project).version === 2) {
    return { project: normalizeProject(json as Project), legacy: false };
  }
  throw new Error("Neznámý formát souboru");
}

export function downloadProject(project: Project) {
  const blob = new Blob([JSON.stringify(project, null, "\t")], { type: "application/json" });
  downloadBlob(blob, `${safeFileName(project.name)}.json`);
}

export function safeFileName(name: string): string {
  return (
    name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "projekt"
  );
}

export async function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result as string);
    fr.onerror = () => reject(fr.error);
    fr.readAsText(file);
  });
}

export async function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result as string);
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(file);
  });
}

/** Downscales large images so the project JSON stays reasonably small. */
export async function readImage(file: File, maxSize = 2048): Promise<string> {
  const url = await readDataUrl(file);
  const img = new Image();
  img.src = url;
  await img.decode();
  const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
  if (scale === 1 && url.length < 1_500_000) return url;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85);
}

/** Project folder API is provided by the Vite dev/preview server (see vite.config.ts). The URL is relative, so the
 *  static build (https://app.makuderovi.cz/flat-designer-3d/) gets a 404 and offers only file download/upload. */
export async function listServerProjects(): Promise<ServerProjectInfo[] | null> {
  try {
    const res = await fetch("api/projects");
    if (!res.ok) return null;
    return (await res.json()).projects;
  } catch {
    return null;
  }
}

export async function loadServerProject(file: string): Promise<unknown> {
  const res = await fetch(`api/projects/${encodeURIComponent(file)}`);
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function saveServerProject(file: string, project: Project): Promise<void> {
  const res = await fetch(`api/projects/${encodeURIComponent(file)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(project, null, "\t"),
  });
  if (!res.ok) throw new Error(await res.text());
}
