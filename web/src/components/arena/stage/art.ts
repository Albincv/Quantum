import { avatarUrl } from "@/lib/data";
import mark from "@/assets/qg-mark.webp";

/*
 * What the painter needs before it can start: the faces, cut round and ready
 * at one size, the mark, and the site's typeface under the name the browser
 * knows it by.
 */

export type Art = {
  face: (avatar: string) => { lit: CanvasImageSource; dim: CanvasImageSource } | null;
  mark: HTMLImageElement | null;
  /** A soft round light, amber or blue, to be drawn at any size. */
  glow: { lamp: HTMLCanvasElement; screen: HTMLCanvasElement };
  font: (size: number, weight?: number, wide?: "normal" | "semi-expanded" | "expanded") => string;
};

const loaded = new Map<string, Promise<HTMLImageElement | null>>();

function picture(src: string): Promise<HTMLImageElement | null> {
  let wait = loaded.get(src);
  if (!wait) {
    wait = new Promise((done) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => done(img);
      img.onerror = () => {
        // Asked for again next time.
        loaded.delete(src);
        done(null);
      };
      img.src = src;
    });
    loaded.set(src, wait);
  }
  return wait;
}

function sheet(size: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  return { canvas, ctx: canvas.getContext("2d")! };
}

function light(rgb: string) {
  const { canvas, ctx } = sheet(256);
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  // Steps of a falling curve: a two-stop fade shows its edge.
  for (let i = 0; i <= 10; i++) g.addColorStop(i / 10, `rgb(${rgb} / ${(Math.pow(1 - i / 10, 2.4) * 0.9).toFixed(3)})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return canvas;
}

function cut(img: HTMLImageElement, size: number) {
  const round = () => {
    const { canvas, ctx } = sheet(size);
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, size, size);
    return { canvas, ctx };
  };
  const lit = round().canvas;
  // Out of the cup: the colour goes, and most of the light. Done by hand,
  // since not every phone's canvas has filters.
  const out = round();
  const px = out.ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < px.data.length; i += 4) {
    const grey = 0.3 * px.data[i] + 0.59 * px.data[i + 1] + 0.11 * px.data[i + 2];
    px.data[i] = grey * 0.5 + 5;
    px.data[i + 1] = grey * 0.53 + 7;
    px.data[i + 2] = grey * 0.62 + 14;
  }
  out.ctx.putImageData(px, 0, 0);
  return { lit, dim: out.canvas };
}

const faces = new Map<string, { lit: HTMLCanvasElement; dim: HTMLCanvasElement }>();
let lights: Art["glow"] | null = null;

/** Loads what is missing; `size` is how large the faces are cut, in pixels. */
export async function loadArt(avatars: string[], size = 192): Promise<Art> {
  const family = getComputedStyle(document.documentElement).getPropertyValue("--font-archivo").trim() || "sans-serif";
  const font: Art["font"] = (px, weight = 400, wide = "normal") => `${weight} ${wide} ${px}px ${family}, sans-serif`;
  const [logo] = await Promise.all([
    picture(mark.src),
    ...[...new Set(avatars.map((a) => avatarUrl(a)))].map(async (url) => {
      const key = `${url}|${size}`;
      if (faces.has(key)) return;
      const img = await picture(url);
      if (img) faces.set(key, cut(img, size));
    }),
    document.fonts?.load(font(40, 300, "expanded")).catch(() => {}),
    document.fonts?.load(font(12, 600)).catch(() => {}),
  ]);
  lights ??= { lamp: light("255 176 84"), screen: light("111 156 255") };
  return { face: (avatar) => faces.get(`${avatarUrl(avatar)}|${size}`) ?? null, mark: logo, glow: lights, font };
}
