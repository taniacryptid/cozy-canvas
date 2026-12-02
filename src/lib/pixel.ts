import { hexToRgb, nearestIndex } from "./color";

export type Frame = number[]; // palette indices, -1 = transparent
export type Point = [number, number];

export function blankFrame(w: number, h: number): Frame {
  return new Array(w * h).fill(-1);
}

/** Bresenham line — produces clean, consistent pixel lines. */
export function linePoints(x0: number, y0: number, x1: number, y1: number): Point[] {
  const pts: Point[] = [];
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    pts.push([x0, y0]);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
  return pts;
}

export function rectPoints(x0: number, y0: number, x1: number, y1: number, filled: boolean): Point[] {
  const pts: Point[] = [];
  const [ax, bx] = [Math.min(x0, x1), Math.max(x0, x1)];
  const [ay, by] = [Math.min(y0, y1), Math.max(y0, y1)];
  for (let y = ay; y <= by; y++) {
    for (let x = ax; x <= bx; x++) {
      if (filled || x === ax || x === bx || y === ay || y === by) pts.push([x, y]);
    }
  }
  return pts;
}

/** Midpoint ellipse within a bounding box. */
export function ellipsePoints(x0: number, y0: number, x1: number, y1: number): Point[] {
  const set = new Set<string>();
  const add = (x: number, y: number) => set.add(`${x},${y}`);
  const [ax, bx] = [Math.min(x0, x1), Math.max(x0, x1)];
  const [ay, by] = [Math.min(y0, y1), Math.max(y0, y1)];
  const cx = (ax + bx) / 2, cy = (ay + by) / 2;
  const rx = (bx - ax) / 2, ry = (by - ay) / 2;
  if (rx === 0 || ry === 0) return linePoints(ax, ay, bx, by);
  for (let x = ax; x <= bx; x++) {
    const t = (x - cx) / rx;
    const dy = ry * Math.sqrt(Math.max(0, 1 - t * t));
    add(x, Math.round(cy - dy));
    add(x, Math.round(cy + dy));
  }
  for (let y = ay; y <= by; y++) {
    const t = (y - cy) / ry;
    const dx = rx * Math.sqrt(Math.max(0, 1 - t * t));
    add(Math.round(cx - dx), y);
    add(Math.round(cx + dx), y);
  }
  return Array.from(set, (s) => s.split(",").map(Number) as Point);
}

export function floodFill(frame: Frame, w: number, h: number, x: number, y: number, color: number): Frame {
  const target = frame[y * w + x];
  if (target === color) return frame;
  const out = frame.slice();
  const stack: number[] = [y * w + x];
  while (stack.length) {
    const i = stack.pop()!;
    if (out[i] !== target) continue;
    out[i] = color;
    const px = i % w, py = (i / w) | 0;
    if (px > 0) stack.push(i - 1);
    if (px < w - 1) stack.push(i + 1);
    if (py > 0) stack.push(i - w);
    if (py < h - 1) stack.push(i + w);
  }
  return out;
}

/**
 * A pixel is an "orphan" when none of its 8 neighbours share its colour.
 * Lone pixels are often noise; flagging them helps clean-up passes.
 */
export function findOrphans(frame: Frame, w: number, h: number): number[] {
  const out: number[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = frame[y * w + x];
      if (c < 0) continue;
      let alone = true;
      for (let dy = -1; dy <= 1 && alone; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          if (frame[ny * w + nx] === c) { alone = false; break; }
        }
      }
      if (alone) out.push(y * w + x);
    }
  }
  return out;
}

export function usedColors(frames: Frame[]): Set<number> {
  const s = new Set<number>();
  for (const f of frames) for (const v of f) if (v >= 0) s.add(v);
  return s;
}

export function drawFrame(ctx: CanvasRenderingContext2D, frame: Frame, palette: string[], w: number, h: number, scale = 1, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  for (let i = 0; i < frame.length; i++) {
    const c = frame[i];
    if (c < 0 || !palette[c]) continue;
    ctx.fillStyle = palette[c];
    ctx.fillRect((i % w) * scale, ((i / w) | 0) * scale, scale, scale);
  }
  ctx.restore();
}

export function frameToCanvas(frame: Frame, palette: string[], w: number, h: number, scale = 1) {
  const c = document.createElement("canvas");
  c.width = w * scale;
  c.height = h * scale;
  drawFrame(c.getContext("2d")!, frame, palette, w, h, scale);
  return c;
}

export function thumbnailFor(frame: Frame, palette: string[], w: number, h: number) {
  const scale = Math.max(1, Math.floor(128 / Math.max(w, h)));
  return frameToCanvas(frame, palette, w, h, scale).toDataURL("image/png");
}

/** Draw an image into a w×h box, cropped to fill ("cover"), centred. */
/** Where the reference sits on the canvas: offset as a fraction of canvas size, scale relative to "cover". */
export type RefTransform = { x: number; y: number; scale: number };
export const REF_IDENTITY: RefTransform = { x: 0, y: 0, scale: 1 };

/** Draw an image covering w×h (centred), then shifted and scaled by the transform. */
export function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, w: number, h: number, t: RefTransform = REF_IDENTITY) {
  const iw = img.naturalWidth, ih = img.naturalHeight;
  if (!iw || !ih) return;
  const s = Math.max(w / iw, h / ih) * t.scale;
  const dw = iw * s, dh = ih * s;
  ctx.drawImage(img, (w - dw) / 2 + t.x * w, (h - dh) / 2 + t.y * h, dw, dh);
}

/** Sample the reference image down to the canvas size, as raw RGBA. */
export function sampleReference(img: HTMLImageElement, w: number, h: number, t: RefTransform = REF_IDENTITY): Uint8ClampedArray {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  drawCover(ctx, img, w, h, t);
  return ctx.getImageData(0, 0, w, h).data;
}

/** Downsample a reference into a rough block-in using only palette colours. */
export function blockInFromReference(img: HTMLImageElement, w: number, h: number, palette: string[], t: RefTransform = REF_IDENTITY): Frame {
  const data = sampleReference(img, w, h, t);
  const pal = palette.map(hexToRgb);
  const out = blankFrame(w, h);
  for (let i = 0; i < w * h; i++) {
    if (data[i * 4 + 3] < 128) continue;
    out[i] = nearestIndex([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]], pal);
  }
  return out;
}

/** Palette extraction source: a medium-size sample of the full reference. */
export function referencePixels(img: HTMLImageElement, max = 96): Uint8ClampedArray {
  const r = img.naturalWidth / img.naturalHeight;
  const w = r >= 1 ? max : Math.max(1, Math.round(max * r));
  const h = r >= 1 ? Math.max(1, Math.round(max / r)) : max;
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(img, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h).data;
}
