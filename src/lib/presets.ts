export type Preset = {
  id: string;
  label: string;
  size: number;
  colors: number;
  blurb: string;
};

/**
 * "8-bit to 64-bit" is used loosely by artists to mean sprite size and detail
 * level, so each level is a square canvas with a suggested colour budget.
 */
export const PRESETS: Preset[] = [
  { id: "8", label: "8-bit", size: 8, colors: 4, blurb: "Tiny icons. Every pixel is a decision; silhouette is everything." },
  { id: "16", label: "16-bit", size: 16, colors: 8, blurb: "Classic sprite size. Room for a face, a light source and a few ramps." },
  { id: "32", label: "32-bit", size: 32, colors: 16, blurb: "Detailed characters and items. Shading and anti-aliasing start to matter." },
  { id: "64", label: "64-bit", size: 64, colors: 32, blurb: "Portraits and showpieces. Plan big shapes first, then refine clusters." },
];

/** Original starter palette: warm/cool hue-shifted ramps plus neutrals. */
export const STARTER_PALETTE = [
  "#14101f", "#3b2d4f", "#6e5a7e", "#b3a3b8", "#f4ecd8",
  "#5c1f2e", "#b8325a", "#ff6b4a", "#ffb26b", "#ffe8a3",
  "#183c3a", "#2f7a5d", "#7cc46b", "#d6ef8c",
  "#1d2c5a", "#3366a8", "#5fb6e0", "#bdf0ff",
];
