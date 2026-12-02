/**
 * Guidance written in our own words, inspired by two generous public resources:
 * Derek Yu's "Pixel Art Tutorial: Basics" and Pedro Medeiros (saint11)'s
 * pixel art and animation tutorials. Each tip lists which resource to read for
 * the full, illustrated explanation.
 */
export type Source = "derek" | "saint11" | "both";

export type Tip = { title: string; body: string; source: Source };
export type GuideSection = { id: string; label: string; tips: Tip[] };

export const SOURCES = {
  derek: {
    name: "Derek Yu — Pixel Art Tutorial: Basics",
    url: "https://www.derekyu.com/makegames/pixelart.html",
  },
  saint11: {
    name: "Pedro Medeiros (saint11) — pixel art & animation tutorials",
    url: "https://saint11.art/",
  },
} as const;

export const GUIDE: GuideSection[] = [
  {
    id: "start",
    label: "Start",
    tips: [
      { title: "Pick a small canvas on purpose", body: "Smaller canvases are faster to finish and force clear decisions. Begin at 16×16 or 32×32 and only go bigger when the subject truly needs it.", source: "derek" },
      { title: "Block in big shapes first", body: "Use your reference for proportions and silhouette, not for copying every detail. Rough in the large masses with flat colour, then refine.", source: "both" },
      { title: "Silhouette before detail", body: "Fill the shape with a single dark colour. If you can still tell what it is, the design reads. If not, fix the shape before shading.", source: "saint11" },
      { title: "Judge it at 1×", body: "Zoomed in, everything looks fine. Keep an eye on the 1× preview — that is how the piece will actually be seen.", source: "both" },
    ],
  },
  {
    id: "lines",
    label: "Lines",
    tips: [
      { title: "Keep line segments consistent", body: "A clean curve steps through segment lengths that change gradually, like 3-2-1-1-2-3. Random lengths such as 3-1-2-1 create bumps, often called jaggies.", source: "derek" },
      { title: "Prefer clean slopes", body: "Lines that step 1:1, 2:1 or 3:1 look tidy. Other angles are fine, but keep the pattern regular so the line feels deliberate.", source: "derek" },
      { title: "One-pixel lines, no doubles", body: "Avoid L-shaped corners in a one-pixel line; they make it look thick and uneven. The Pixel-perfect toggle removes them while you draw.", source: "both" },
      { title: "Outline selectively", body: "A uniform black outline is a valid style, but tinting the outline with the colour it borders (lighter on the lit side) softens the sprite and adds volume.", source: "derek" },
    ],
  },
  {
    id: "color",
    label: "Colour",
    tips: [
      { title: "Work with a limited palette", body: "Fewer colours means a more cohesive image. Each level preset suggests a colour budget — treat it as a challenge, not a rule.", source: "both" },
      { title: "Build colour ramps", body: "Arrange each material as a ramp from dark to light. Ramps can share colours, which keeps the palette small and the image unified.", source: "derek" },
      { title: "Shift hue, not just brightness", body: "Instead of only darkening, let shadows drift towards cool blues or purples and highlights towards warm yellows. Use the ramp generator to try it.", source: "saint11" },
      { title: "Value contrast carries readability", body: "Neighbouring areas need enough difference in lightness to separate. Squint at the 1× preview: if parts merge, push their values apart.", source: "both" },
    ],
  },
  {
    id: "shading",
    label: "Shading",
    tips: [
      { title: "Choose one light source", body: "Decide where the light comes from before shading and stay consistent. Surfaces facing the light are lighter; surfaces turning away get darker.", source: "derek" },
      { title: "Avoid pillow shading", body: "Shading inward from the outline in rings makes everything look like a puffy cushion. Shade according to form and light direction instead.", source: "derek" },
      { title: "Anti-alias with restraint", body: "Intermediate colours placed in the corners of steps can smooth a curve. Too much makes edges blurry, and anti-aliasing the outer edge can clash with unknown backgrounds.", source: "derek" },
      { title: "Watch for banding", body: "When steps of neighbouring colours line up in parallel, the eye sees stripes instead of form. Offset the edges between ramp colours.", source: "derek" },
      { title: "Dither sparingly", body: "Checkerboard patterns can blend two colours or add texture, but large dithered areas get noisy. Use it for texture or transitions, not everywhere.", source: "derek" },
      { title: "Clean up stray pixels", body: "Lone pixels with no same-coloured neighbours often read as noise. The Checks panel can highlight them so you can decide if each is intentional.", source: "both" },
    ],
  },
  {
    id: "animation",
    label: "Animate",
    tips: [
      { title: "Key poses first", body: "Draw the most important poses, play them, then add in-between frames only where the motion needs it.", source: "saint11" },
      { title: "Small loops go a long way", body: "A two- to four-frame idle (a breath, a blink, a bob) brings a sprite to life. Duplicate a frame and change only a few pixels.", source: "saint11" },
      { title: "Squash, stretch and anticipation", body: "Exaggerate: compress before a jump, stretch during fast motion, and add a small wind-up before big actions.", source: "saint11" },
      { title: "Let things follow through", body: "Hair, capes and tails keep moving a frame or two after the body stops. Offsetting them adds weight.", source: "saint11" },
      { title: "Move less than a pixel", body: "Shifting colours along an edge, instead of moving the outline, can suggest motion smaller than one pixel — great for subtle idles.", source: "saint11" },
      { title: "Use onion skin and timing", body: "Onion skin shows the previous frame faintly to guide spacing. Change the FPS or duplicate frames to hold important poses longer.", source: "both" },
    ],
  },
];
