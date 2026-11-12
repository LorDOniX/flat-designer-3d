import * as THREE from "three";
import type { TextureKind } from "../model/types";

const SIZE = 256;
const cache = new Map<string, THREE.Texture>();

function rand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** Grayscale patterns – the material color tints them. */
function draw(kind: TextureKind, ctx: CanvasRenderingContext2D) {
  const r = rand(42);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, SIZE, SIZE);
  switch (kind) {
    case "wood": {
      for (let y = 0; y < SIZE; y++) {
        const v = 215 + Math.sin(y * 0.35 + Math.sin(y * 0.05) * 4) * 18 + r() * 10;
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(0, y, SIZE, 1);
      }
      ctx.strokeStyle = "rgba(0,0,0,0.12)";
      for (let i = 0; i < 18; i++) {
        const y = r() * SIZE;
        ctx.beginPath();
        ctx.moveTo(0, y);
        for (let x = 0; x <= SIZE; x += 16) ctx.lineTo(x, y + Math.sin(x * 0.03 + i) * 3);
        ctx.stroke();
      }
      break;
    }
    case "fabric": {
      for (let y = 0; y < SIZE; y += 2) {
        for (let x = 0; x < SIZE; x += 2) {
          const v = 205 + ((x + y) % 4 === 0 ? 25 : 0) + r() * 25;
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(x, y, 2, 2);
        }
      }
      break;
    }
    case "tiles": {
      for (let i = 0; i < 4000; i++) {
        const v = 225 + r() * 30;
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(r() * SIZE, r() * SIZE, 3, 3);
      }
      ctx.fillStyle = "#9a9a9a";
      ctx.fillRect(0, 0, SIZE, 4);
      ctx.fillRect(0, 0, 4, SIZE);
      break;
    }
    case "marble": {
      const img = ctx.getImageData(0, 0, SIZE, SIZE);
      for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
          const t = Math.sin((x + y) * 0.04 + Math.sin(x * 0.07) * 2 + Math.sin(y * 0.11) * 1.5);
          const v = 235 - (1 - Math.abs(t)) ** 8 * 70;
          const i = (y * SIZE + x) * 4;
          img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        }
      }
      ctx.putImageData(img, 0, 0);
      break;
    }
    case "metal": {
      for (let y = 0; y < SIZE; y++) {
        const v = 210 + r() * 35;
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(0, y, SIZE, 1);
      }
      break;
    }
    default:
      break;
  }
}

function setup(tex: THREE.Texture) {
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function getTexture(kind: TextureKind, image?: string): THREE.Texture | null {
  if (kind === "none") return null;
  if (kind === "image") {
    if (!image) return null;
    const cached = cache.get(image);
    if (cached) return cached;
    const tex = setup(new THREE.TextureLoader().load(image, () => onTextureLoaded?.()));
    cache.set(image, tex);
    return tex;
  }
  const cached = cache.get(kind);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  draw(kind, canvas.getContext("2d")!);
  const tex = setup(new THREE.CanvasTexture(canvas));
  cache.set(kind, tex);
  return tex;
}

/** Called when an asynchronously loaded image texture is ready (to re-render). */
export let onTextureLoaded: (() => void) | null = null;

export function setTextureLoadedCallback(cb: () => void) {
  onTextureLoaded = cb;
}

export function isCachedTexture(tex: THREE.Texture): boolean {
  for (const t of cache.values()) if (t === tex) return true;
  return false;
}
