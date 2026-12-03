import { FONTS, rasterText, type FontId } from "./pixelfont";

export type LogoSettings = {
  text: string;
  tagline: string;
  font: FontId;
  scale: number; // 1–4, pixel size of the title font
  bold: boolean;
  spacing: number; // 0–3 font pixels between letters
  icon: IconId;
  fill: [string, string, string]; // top, middle, bottom
  gradient: boolean;
  shine: boolean;
  shineColor: string;
  outline: "none" | "square" | "soft";
  outlineColor: string;
  shadow: "none" | "drop" | "long";
  shadowColor: string;
  taglineColor: string;
  background: "transparent" | "solid";
  backgroundColor: string;
  padding: number; // 0–8
};

export const MAX_TEXT = 24;
export const MAX_TAGLINE = 40;

/** 7-row icons that sit to the left of the title. Original designs. */
export const ICONS = {
  none: [] as string[],
  hearth: [".....#.", "...#.#.", "...###.", "..####.", ".######", ".#####.", "#######"],
  heart: [".##.##.", "#######", "#######", "#######", ".#####.", "..###..", "...#..."],
  star: ["...#...", "...#...", "#######", ".#####.", "..###..", ".##.##.", ".#...#."],
  leaf: ["....###", "..#####", ".######", ".#####.", ".####..", ".#.....", "#......"],
  brush: [".....##", "....###", "...###.", "..###..", ".##....", "###....", "##....."],
};
export type IconId = keyof typeof ICONS;

export const LOGO_PALETTES: { id: string; label: string; fill: [string, string, string]; shine: string; outline: string; shadow: string; tagline: string; bg: string }[] = [
  { id: "ember", label: "Ember", fill: ["#ffd166", "#ff9f43", "#e8434f"], shine: "#fff4c2", outline: "#1b1020", shadow: "#5a2845", tagline: "#f4ecd8", bg: "#1b1830" },
  { id: "moss", label: "Moss", fill: ["#d6f29a", "#7cc46b", "#3a8a55"], shine: "#f4ffd8", outline: "#10201a", shadow: "#244236", tagline: "#e8f1d0", bg: "#1a2a22" },
  { id: "frost", label: "Frost", fill: ["#e8fbff", "#8fd3ff", "#4a7bd6"], shine: "#ffffff", outline: "#121a33", shadow: "#2d3a6e", tagline: "#d8ecff", bg: "#141c34" },
  { id: "dusk", label: "Dusk", fill: ["#ffb3d1", "#c77dff", "#6b3fb8"], shine: "#ffe6f2", outline: "#1a1030", shadow: "#3d2466", tagline: "#f2e2ff", bg: "#1d1430" },
  { id: "cream", label: "Cream", fill: ["#ffffff", "#f4ecd8", "#c9b99a"], shine: "#ffffff", outline: "#2e2950", shadow: "#8a6a52", tagline: "#3d3766", bg: "#f4ecd8" },
  { id: "mono", label: "Mono", fill: ["#ffffff", "#c8c8d0", "#8a8a99"], shine: "#ffffff", outline: "#101014", shadow: "#3a3a44", tagline: "#c8c8d0", bg: "#18181c" },
];

export function defaultSettings(): LogoSettings {
  const p = LOGO_PALETTES[0];
  return {
    text: "Cozy Canvas",
    tagline: "pixel by pixel",
    font: "hearth",
    scale: 2,
    bold: false,
    spacing: 1,
    icon: "hearth",
    fill: [...p.fill],
    gradient: true,
    shine: true,
    shineColor: p.shine,
    outline: "square",
    outlineColor: p.outline,
    shadow: "drop",
    shadowColor: p.shadow,
    taglineColor: p.tagline,
    background: "transparent",
    backgroundColor: p.bg,
    padding: 2,
  };
}

const HEX = /^#[0-9a-f]{6}$/i;
const clampInt = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};
const hex = (v: unknown, d: string) => (typeof v === "string" && HEX.test(v) ? v.toLowerCase() : d);
const oneOf = <T extends string>(v: unknown, opts: readonly T[], d: T): T => (opts.includes(v as T) ? (v as T) : d);

/** Fill in missing or invalid fields, e.g. when loading a saved logo from an older version. */
export function normalizeSettings(raw: unknown): LogoSettings {
  const d = defaultSettings();
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const fill = Array.isArray(r.fill) ? r.fill : [];
  return {
    text: typeof r.text === "string" ? r.text.slice(0, MAX_TEXT) : d.text,
    tagline: typeof r.tagline === "string" ? r.tagline.slice(0, MAX_TAGLINE) : d.tagline,
    font: oneOf(r.font, Object.keys(FONTS) as FontId[], d.font),
    scale: clampInt(r.scale, 1, 4, d.scale),
    bold: Boolean(r.bold ?? d.bold),
    spacing: clampInt(r.spacing, 0, 3, d.spacing),
    icon: oneOf(r.icon, Object.keys(ICONS) as IconId[], d.icon),
    fill: [hex(fill[0], d.fill[0]), hex(fill[1], d.fill[1]), hex(fill[2], d.fill[2])],
    gradient: Boolean(r.gradient ?? d.gradient),
    shine: Boolean(r.shine ?? d.shine),
    shineColor: hex(r.shineColor, d.shineColor),
    outline: oneOf(r.outline, ["none", "square", "soft"] as const, d.outline),
    outlineColor: hex(r.outlineColor, d.outlineColor),
    shadow: oneOf(r.shadow, ["none", "drop", "long"] as const, d.shadow),
    shadowColor: hex(r.shadowColor, d.shadowColor),
    taglineColor: hex(r.taglineColor, d.taglineColor),
    background: oneOf(r.background, ["transparent", "solid"] as const, d.background),
    backgroundColor: hex(r.backgroundColor, d.backgroundColor),
    padding: clampInt(r.padding, 0, 8, d.padding),
  };
}

/** Palette slots used by the rendered grid. */
const OUTLINE = 0, SHADOW = 1, FILL_TOP = 2, FILL_MID = 3, FILL_BOT = 4, SHINE = 5, TAGLINE = 6;

export type LogoGrid = { width: number; height: number; palette: string[]; pixels: number[] };

type Mask = { width: number; height: number; mask: boolean[] };

function scaleMask(m: Mask, s: number): Mask {
  if (s === 1) return m;
  const width = m.width * s, height = m.height * s;
  const mask = new Array<boolean>(width * height).fill(false);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) mask[y * width + x] = m.mask[Math.floor(y / s) * m.width + Math.floor(x / s)];
  return { width, height, mask };
}

function iconMask(id: IconId): Mask {
  const rows = ICONS[id];
  if (!rows.length) return { width: 0, height: 0, mask: [] };
  return { width: rows[0].length, height: rows.length, mask: rows.join("").split("").map((c) => c === "#") };
}

/** Build the palette-indexed pixel grid for a logo. `-1` is transparent. */
export function renderLogo(s: LogoSettings): LogoGrid {
  const font = FONTS[s.font];
  const sc = s.scale;
  const title = scaleMask(rasterText(s.text, font, { spacing: s.spacing, bold: s.bold }), sc);
  const icon = scaleMask(iconMask(s.icon), sc);
  const tagScale = Math.max(1, sc - 1);
  const tag = scaleMask(rasterText(s.tagline, FONTS.ember, { spacing: 1, bold: false }), tagScale);

  const gap = icon.width && title.width ? 2 * sc : 0;
  const rowW = icon.width + gap + title.width;
  const rowH = Math.max(icon.height, title.height);
  const tagGap = tag.width && rowW ? 3 * tagScale : 0;
  const innerW = Math.max(rowW, tag.width, 1);
  const innerH = Math.max(rowH + (tag.width ? tagGap + tag.height : 0), 1);

  const effect = (s.outline !== "none" ? 1 : 0);
  const shadowLen = s.shadow === "drop" ? Math.max(1, Math.ceil(sc / 2)) : s.shadow === "long" ? 2 + sc : 0;
  const pad = s.padding + effect;
  const width = innerW + pad * 2 + shadowLen;
  const height = innerH + pad * 2 + shadowLen;
  const pixels = new Array<number>(width * height).fill(-1);
  const at = (x: number, y: number) => y * width + x;

  // Body: icon + title use the fill ramp (banded top → bottom), tagline uses its own colour.
  const ox = pad + Math.floor((innerW - rowW) / 2);
  const oy = pad;
  const band = (y: number, h: number) => {
    if (!s.gradient) return FILL_MID;
    const t = h <= 1 ? 0.5 : y / (h - 1);
    return t < 1 / 3 ? FILL_TOP : t < 2 / 3 ? FILL_MID : FILL_BOT;
  };
  const stamp = (m: Mask, x0: number, y0: number, colour: (y: number) => number) => {
    for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) if (m.mask[y * m.width + x]) pixels[at(x0 + x, y0 + y)] = colour(y);
  };
  stamp(icon, ox, oy + Math.floor((rowH - icon.height) / 2), (y) => band(y, icon.height));
  stamp(title, ox + icon.width + gap, oy + Math.floor((rowH - title.height) / 2), (y) => band(y, title.height));
  if (tag.width) stamp(tag, pad + Math.floor((innerW - tag.width) / 2), oy + rowH + tagGap, () => TAGLINE);

  // Shine: the top pixel of each fill column catches the light.
  if (s.shine) {
    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++) {
        const v = pixels[at(x, y)];
        if (v === -1) continue;
        if (v >= FILL_TOP && v <= FILL_BOT) pixels[at(x, y)] = SHINE;
        break;
      }
    }
  }

  // Outline: one real pixel around every inked pixel.
  if (s.outline !== "none") {
    const body = pixels.slice();
    const dirs = s.outline === "square"
      ? [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]
      : [[0, -1], [-1, 0], [1, 0], [0, 1]];
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      if (body[at(x, y)] !== -1) continue;
      for (const [dx, dy] of dirs) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < width && ny < height && body[at(nx, ny)] !== -1) { pixels[at(x, y)] = OUTLINE; break; }
      }
    }
  }

  // Shadow: repeat the silhouette down and to the right behind everything.
  if (shadowLen) {
    const solid = pixels.slice();
    for (let d = 1; d <= shadowLen; d++) {
      for (let y = height - 1; y >= d; y--) for (let x = width - 1; x >= d; x--) {
        if (pixels[at(x, y)] === -1 && solid[at(x - d, y - d)] !== -1) pixels[at(x, y)] = SHADOW;
      }
    }
  }

  const palette = [s.outlineColor, s.shadowColor, s.fill[0], s.fill[1], s.fill[2], s.shineColor, s.taglineColor];
  if (s.background === "solid") {
    palette.push(s.backgroundColor);
    const bg = palette.length - 1;
    for (let i = 0; i < pixels.length; i++) if (pixels[i] === -1) pixels[i] = bg;
  }
  return { width, height, palette, pixels };
}

/** Draw the grid onto a canvas at a whole-number pixel scale. */
export function drawLogo(grid: LogoGrid, scale: number, canvas = document.createElement("canvas")) {
  canvas.width = grid.width * scale;
  canvas.height = grid.height * scale;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (let y = 0; y < grid.height; y++) for (let x = 0; x < grid.width; x++) {
    const v = grid.pixels[y * grid.width + x];
    if (v < 0) continue;
    ctx.fillStyle = grid.palette[v];
    ctx.fillRect(x * scale, y * scale, scale, scale);
  }
  return canvas;
}

/** A small PNG data URL (≤ ~240 px wide) for the saved-logo history. */
export function logoThumbnail(grid: LogoGrid) {
  const scale = Math.max(1, Math.min(4, Math.floor(240 / Math.max(grid.width, 1))));
  return drawLogo(grid, scale).toDataURL("image/png");
}

export async function downloadLogo(grid: LogoGrid, scale: number, name: string) {
  const canvas = drawLogo(grid, scale);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
  if (!blob) return;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${slug(name)}-${scale}x.png`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function slug(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "logo";
}
