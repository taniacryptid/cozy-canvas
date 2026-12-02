export type RGB = [number, number, number];

export function hexToRgb(hex: string): RGB {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex([r, g, b]: RGB): string {
  return "#" + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
}

export function rgbToHsl([r, g, b]: RGB): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [h, s, l];
}

export function hslToRgb(h: number, s: number, l: number): RGB {
  h = ((h % 360) + 360) % 360;
  s = Math.max(0, Math.min(1, s));
  l = Math.max(0, Math.min(1, l));
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let rgb: [number, number, number];
  if (h < 60) rgb = [c, x, 0];
  else if (h < 120) rgb = [x, c, 0];
  else if (h < 180) rgb = [0, c, x];
  else if (h < 240) rgb = [0, x, c];
  else if (h < 300) rgb = [x, 0, c];
  else rgb = [c, 0, x];
  return [(rgb[0] + m) * 255, (rgb[1] + m) * 255, (rgb[2] + m) * 255];
}

/** Move a hue a little towards a target hue (shortest way round). */
function towards(h: number, target: number, amount: number) {
  let d = ((target - h + 540) % 360) - 180;
  return h + Math.sign(d) * Math.min(Math.abs(d), amount);
}

/**
 * Build a hue-shifted ramp around a base colour: shadows drift towards
 * cool blue/purple and lose a bit of saturation; highlights drift towards
 * warm yellow. `steps` colours total, base roughly in the middle.
 */
export function hueShiftRamp(baseHex: string, steps = 5, shift = 14): string[] {
  const [h, s, l] = rgbToHsl(hexToRgb(baseHex));
  const mid = Math.floor(steps / 2);
  const out: string[] = [];
  for (let i = 0; i < steps; i++) {
    const k = i - mid; // negative = darker
    const lightness = l + k * (k < 0 ? l / (mid + 1) : (1 - l) / (steps - mid)) * 0.9;
    const hue = k < 0 ? towards(h, 255, -k * shift) : towards(h, 55, k * shift);
    const sat = s * (k < 0 ? 1 - 0.06 * -k : 1 - 0.1 * k) + (k < 0 ? 0.04 * -k : 0);
    out.push(rgbToHex(hslToRgb(hue, sat, lightness)));
  }
  return out;
}

export function colorDistance(a: RGB, b: RGB) {
  // weighted euclidean, cheap approximation of perceived difference
  const rm = (a[0] + b[0]) / 2;
  const dr = a[0] - b[0], dg = a[1] - b[1], db = a[2] - b[2];
  return (2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db;
}

export function nearestIndex(rgb: RGB, palette: RGB[]) {
  let best = 0, bestD = Infinity;
  for (let i = 0; i < palette.length; i++) {
    const d = colorDistance(rgb, palette[i]);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

/** Median-cut palette extraction from raw RGBA pixels. */
export function extractPalette(data: Uint8ClampedArray, count: number): string[] {
  const pixels: RGB[] = [];
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    pixels.push([data[i], data[i + 1], data[i + 2]]);
  }
  if (pixels.length === 0) return [];
  let boxes: RGB[][] = [pixels];
  while (boxes.length < count) {
    // split the box with the largest channel range
    let bi = -1, bestRange = -1, bestCh = 0;
    boxes.forEach((box, i) => {
      if (box.length < 2) return;
      for (let ch = 0; ch < 3; ch++) {
        let mn = 255, mx = 0;
        for (const p of box) { if (p[ch] < mn) mn = p[ch]; if (p[ch] > mx) mx = p[ch]; }
        if (mx - mn > bestRange) { bestRange = mx - mn; bi = i; bestCh = ch; }
      }
    });
    if (bi < 0 || bestRange <= 0) break;
    const box = boxes[bi].sort((a, b) => a[bestCh] - b[bestCh]);
    const half = box.length >> 1;
    boxes.splice(bi, 1, box.slice(0, half), box.slice(half));
  }
  const colors = boxes.map((box) => {
    const sum = [0, 0, 0];
    for (const p of box) { sum[0] += p[0]; sum[1] += p[1]; sum[2] += p[2]; }
    return rgbToHex([sum[0] / box.length, sum[1] / box.length, sum[2] / box.length]);
  });
  const unique = Array.from(new Set(colors));
  // sort dark → light so ramps read naturally
  return unique.sort((a, b) => rgbToHsl(hexToRgb(a))[2] - rgbToHsl(hexToRgb(b))[2]);
}
