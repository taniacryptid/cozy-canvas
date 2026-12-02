import { GIFEncoder } from "gifenc";
import { hexToRgb } from "./color";
import { frameToCanvas, drawFrame, type Frame } from "./pixel";

function download(href: string, name: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  a.click();
}

function slug(title: string) {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "pixel-art";
}

export function exportPng(frame: Frame, palette: string[], w: number, h: number, scale: number, title: string) {
  download(frameToCanvas(frame, palette, w, h, scale).toDataURL("image/png"), `${slug(title)}-x${scale}.png`);
}

export function exportSpriteSheet(frames: Frame[], palette: string[], w: number, h: number, scale: number, title: string) {
  const c = document.createElement("canvas");
  c.width = w * scale * frames.length;
  c.height = h * scale;
  const ctx = c.getContext("2d")!;
  frames.forEach((f, i) => {
    ctx.save();
    ctx.translate(i * w * scale, 0);
    drawFrame(ctx, f, palette, w, h, scale);
    ctx.restore();
  });
  download(c.toDataURL("image/png"), `${slug(title)}-sheet-x${scale}.png`);
}

export function exportGif(frames: Frame[], palette: string[], w: number, h: number, scale: number, fps: number, title: string) {
  const gif = GIFEncoder();
  // index 0 is reserved for transparency, palette colours shift by 1
  const gifPalette = [[0, 0, 0], ...palette.map(hexToRgb)];
  while (gifPalette.length < 2) gifPalette.push([0, 0, 0]);
  const W = w * scale, H = h * scale;
  const delay = Math.round(1000 / fps);
  for (const f of frames) {
    const idx = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) {
      const sy = (y / scale) | 0;
      for (let x = 0; x < W; x++) {
        idx[y * W + x] = f[sy * w + ((x / scale) | 0)] + 1;
      }
    }
    gif.writeFrame(idx, W, H, { palette: gifPalette, delay, transparent: true, transparentIndex: 0, repeat: 0 });
  }
  gif.finish();
  const url = URL.createObjectURL(new Blob([gif.bytes() as BlobPart], { type: "image/gif" }));
  download(url, `${slug(title)}-x${scale}.gif`);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
