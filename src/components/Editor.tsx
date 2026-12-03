import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, type Artwork } from "../lib/api";
import { PRESETS } from "../lib/presets";
import { extractPalette, hexToRgb, hueShiftRamp, nearestIndex, rgbToHex } from "../lib/color";
import {
  blankFrame, blockInFromReference, drawCover, drawFrame, ellipsePoints, findOrphans, floodFill,
  linePoints, rectPoints, referencePixels, REF_IDENTITY, thumbnailFor, usedColors, type Frame, type Point, type RefTransform,
} from "../lib/pixel";
import { exportGif, exportPng, exportSpriteSheet } from "../lib/export";
import { loadImage, prepareReference } from "../lib/reference";
import GuidePanel from "./GuidePanel";

type Tool = "pencil" | "eraser" | "fill" | "line" | "rect" | "ellipse" | "picker";
type Snapshot = { frames: Frame[]; palette: string[] };
type RefView = "off" | "corner" | "side";
type RefPrefs = { underlay: boolean; opacity: number; transform: RefTransform; view: RefView };

const REF_DEFAULTS: RefPrefs = { underlay: true, opacity: 0.35, transform: REF_IDENTITY, view: "off" };
const refPrefsKey = (id: string) => `pixel-hearth:reference:${id}`;
function loadRefPrefs(id: string): RefPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(refPrefsKey(id)) ?? "null");
    if (!raw || typeof raw !== "object") return REF_DEFAULTS;
    const t = raw.transform ?? {};
    return {
      underlay: typeof raw.underlay === "boolean" ? raw.underlay : REF_DEFAULTS.underlay,
      opacity: typeof raw.opacity === "number" ? Math.min(1, Math.max(0.05, raw.opacity)) : REF_DEFAULTS.opacity,
      transform: {
        x: Number.isFinite(t.x) ? t.x : 0,
        y: Number.isFinite(t.y) ? t.y : 0,
        scale: Number.isFinite(t.scale) ? Math.min(REF_MAX_SCALE, Math.max(REF_MIN_SCALE, t.scale)) : 1,
      },
      view: raw.view === "corner" || raw.view === "side" ? raw.view : "off",
    };
  } catch {
    return REF_DEFAULTS;
  }
}
const REF_MIN_SCALE = 0.2;
const REF_MAX_SCALE = 4;
const REF_VIEWS: { id: RefView; label: string; title: string }[] = [
  { id: "off", label: "Hidden", title: "Don’t show the picture next to the canvas" },
  { id: "corner", label: "Top right", title: "Show the picture in the top-right corner of the canvas area" },
  { id: "side", label: "Right side", title: "Show the picture in a column to the right of the canvas" },
];

type LivePlace = "off" | "float" | "beside" | "timeline";
type LiveBg = "checker" | "dark" | "light";
type LivePrefs = { place: LivePlace; scale: number; bg: LiveBg; tile: boolean; x: number; y: number };
const LIVE_KEY = "pixel-hearth:live-preview";
const LIVE_DEFAULTS: LivePrefs = { place: "float", scale: 1, bg: "checker", tile: false, x: 12, y: 12 };
const LIVE_BGS: LiveBg[] = ["checker", "dark", "light"];
const LIVE_PLACES: { id: LivePlace; label: string; title: string }[] = [
  { id: "off", label: "Off", title: "Hide the live preview" },
  { id: "float", label: "⧉ Float", title: "A small window you can drag anywhere over the canvas area" },
  { id: "beside", label: "◧ Beside", title: "Pinned right next to your artwork" },
  { id: "timeline", label: "▤ Timeline", title: "Tucked into the timeline, left of the frames" },
];
function loadLivePrefs(): LivePrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(LIVE_KEY) ?? "null");
    if (!raw || typeof raw !== "object") return LIVE_DEFAULTS;
    return {
      place: LIVE_PLACES.some((p) => p.id === raw.place) ? raw.place : LIVE_DEFAULTS.place,
      scale: [1, 2, 3, 4].includes(raw.scale) ? raw.scale : 1,
      bg: LIVE_BGS.includes(raw.bg) ? raw.bg : "checker",
      tile: raw.tile === true,
      x: Number.isFinite(raw.x) ? Math.max(0, raw.x) : LIVE_DEFAULTS.x,
      y: Number.isFinite(raw.y) ? Math.max(0, raw.y) : LIVE_DEFAULTS.y,
    };
  } catch {
    return LIVE_DEFAULTS;
  }
}
/** Largest whole-number zoom that keeps the live preview at most 512 px on its longest side. */
function liveMaxScale(w: number, h: number, tiles: number) {
  return Math.max(1, Math.min(4, Math.floor(512 / (Math.max(w, h) * tiles))));
}
/** Draw one frame at 1 px per pixel, optionally repeated 3×3 to check how it tiles. */
function paintLive(c: HTMLCanvasElement, f: Frame, palette: string[], w: number, h: number, tiles: number) {
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, c.width, c.height);
  drawFrame(ctx, f, palette, w, h, 1);
  for (let ty = 0; ty < tiles; ty++) {
    for (let tx = 0; tx < tiles; tx++) {
      if (tx || ty) ctx.drawImage(c, 0, 0, w, h, tx * w, ty * h, w, h);
    }
  }
}

const TOOLS: { id: Tool; label: string; key: string; icon: string }[] = [
  { id: "pencil", label: "Pencil", key: "B", icon: "✎" },
  { id: "eraser", label: "Eraser", key: "E", icon: "⌫" },
  { id: "fill", label: "Fill", key: "G", icon: "◧" },
  { id: "line", label: "Line", key: "L", icon: "╱" },
  { id: "rect", label: "Rectangle", key: "R", icon: "▭" },
  { id: "ellipse", label: "Ellipse", key: "O", icon: "◯" },
  { id: "picker", label: "Eyedropper", key: "I", icon: "◉" },
];

const MAX_PALETTE = 64;
const MAX_FRAMES = 48;

export default function Editor({ id, onClose }: { id: string; onClose: () => void }) {
  const [art, setArt] = useState<Artwork | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    api.get(id).then(setArt).catch((e) => setLoadError(e.message));
  }, [id]);

  if (loadError) {
    return (
      <div className="center-msg">
        <p className="error">Couldn’t open this piece: {loadError}</p>
        <button className="btn" onClick={onClose}>Back to studio</button>
      </div>
    );
  }
  if (!art) return <div className="center-msg muted">Opening canvas…</div>;
  return <Workspace art={art} onClose={onClose} />;
}

function Workspace({ art, onClose }: { art: Artwork; onClose: () => void }) {
  const W = art.width, H = art.height;
  const preset = PRESETS.find((p) => p.id === art.preset);

  const [title, setTitle] = useState(art.title);
  const [frames, setFrames] = useState<Frame[]>(art.frames);
  const [palette, setPalette] = useState<string[]>(art.palette);
  const [fps, setFps] = useState(art.fps);
  const [current, setCurrent] = useState(0);
  const [color, setColor] = useState(Math.min(1, art.palette.length - 1));
  const [tool, setTool] = useState<Tool>("pencil");
  const [mirror, setMirror] = useState(false);
  const [pixelPerfect, setPixelPerfect] = useState(true);
  const [grid, setGrid] = useState(W <= 64);
  const [onion, setOnion] = useState(false);
  const [showOrphans, setShowOrphans] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [zoom, setZoom] = useState(0);
  const [past, setPast] = useState<Snapshot[]>([]);
  const [future, setFuture] = useState<Snapshot[]>([]);
  const [saveState, setSaveState] = useState<"saved" | "dirty" | "saving" | "error">("saved");
  const [rightTab, setRightTab] = useState<"palette" | "reference" | "guide">(art.hasReference ? "reference" : "palette");

  // reference
  const [refImg, setRefImg] = useState<HTMLImageElement | null>(null);
  const [refUrl, setRefUrl] = useState<string | null>(null);
  const [initialRef] = useState(() => loadRefPrefs(art.id));
  const [refUnderlay, setRefUnderlay] = useState(initialRef.underlay);
  const [refOpacity, setRefOpacity] = useState(initialRef.opacity);
  const [refTransform, setRefTransform] = useState<RefTransform>(initialRef.transform);
  const [refView, setRefView] = useState<RefView>(initialRef.view);
  const [refMove, setRefMove] = useState(false);
  const refDrag = useRef<{ x: number; y: number; start: RefTransform } | null>(null);
  const [refBusy, setRefBusy] = useState(false);
  const [extractCount, setExtractCount] = useState(preset?.colors ?? 16);

  // live preview
  const [live, setLive] = useState<LivePrefs>(loadLivePrefs);
  const [liveCanvas, setLiveCanvas] = useState<HTMLCanvasElement | null>(null);
  const liveTiles = live.tile ? 3 : 1;
  const liveScale = Math.min(live.scale, liveMaxScale(W, H, liveTiles));
  useEffect(() => {
    try { localStorage.setItem(LIVE_KEY, JSON.stringify(live)); } catch { /* preferences just won't persist */ }
  }, [live]);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const working = useRef<Frame | null>(null);
  const stroke = useRef<{ start: Point; last: Point; pts: Point[]; orig: Map<number, number>; erase: boolean } | null>(null);
  const [hover, setHover] = useState<Point | null>(null);
  const [previewPts, setPreviewPts] = useState<Point[] | null>(null);

  const frame = frames[current] ?? frames[0];

  // ---------- reference loading ----------
  const setReferenceBlob = useCallback(async (blob: Blob | null) => {
    setRefUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return blob ? URL.createObjectURL(blob) : null;
    });
  }, []);
  useEffect(() => {
    if (art.hasReference) api.getReference(art.id).then(setReferenceBlob);
  }, [art.id, art.hasReference, setReferenceBlob]);
  useEffect(() => {
    if (!refUrl) { setRefImg(null); return; }
    loadImage(refUrl).then(setRefImg).catch(() => setRefImg(null));
  }, [refUrl]);

  useEffect(() => {
    try {
      localStorage.setItem(refPrefsKey(art.id), JSON.stringify({ underlay: refUnderlay, opacity: refOpacity, transform: refTransform, view: refView }));
    } catch { /* storage full or unavailable: preferences just won't persist */ }
  }, [art.id, refUnderlay, refOpacity, refTransform, refView]);
  useEffect(() => { if (!refImg) setRefMove(false); }, [refImg]);

  function scaleReference(factor: number) {
    setRefTransform((t) => ({ ...t, scale: Math.min(REF_MAX_SCALE, Math.max(REF_MIN_SCALE, t.scale * factor)) }));
  }
  function toggleRefMove(on: boolean) {
    setRefMove(on);
    if (on) setRefUnderlay(true);
  }

  // ---------- zoom to fit ----------
  const fitZoom = useCallback(() => {
    const el = stageRef.current;
    if (!el) return;
    // When the live preview sits beside the artwork, leave room for it.
    const beside = live.place === "beside" ? Math.max(W * liveTiles * liveScale, 150) + 32 : 0;
    const z = Math.floor(Math.min((el.clientWidth - 48 - beside) / W, (el.clientHeight - 48) / H));
    setZoom(Math.max(1, Math.min(z, 64)));
  }, [W, H, live.place, liveTiles, liveScale]);
  useEffect(() => {
    fitZoom();
    window.addEventListener("resize", fitZoom);
    return () => window.removeEventListener("resize", fitZoom);
  }, [fitZoom]);
  const showSideDock = refView === "side" && !!refUrl;
  useEffect(() => { fitZoom(); }, [showSideDock, fitZoom]);

  // ---------- history ----------
  const pushHistory = useCallback(() => {
    setPast((p) => [...p.slice(-99), { frames, palette }]);
    setFuture([]);
    setSaveState("dirty");
  }, [frames, palette]);

  const restore = useCallback((snap: Snapshot) => {
    setFrames(snap.frames);
    setPalette(snap.palette);
    setCurrent((c) => Math.min(c, snap.frames.length - 1));
    setSaveState("dirty");
  }, []);

  const undo = useCallback(() => {
    if (!past.length) return;
    const prev = past[past.length - 1];
    setFuture((f) => [{ frames, palette }, ...f]);
    setPast(past.slice(0, -1));
    restore(prev);
  }, [past, frames, palette, restore]);

  const redo = useCallback(() => {
    if (!future.length) return;
    const next = future[0];
    setPast((p) => [...p, { frames, palette }]);
    setFuture(future.slice(1));
    restore(next);
  }, [future, frames, palette, restore]);

  const commitFrame = useCallback((next: Frame) => {
    setFrames((fs) => fs.map((f, i) => (i === current ? next : f)));
  }, [current]);

  // ---------- saving ----------
  const save = useCallback(async () => {
    setSaveState("saving");
    try {
      await api.update(art.id, {
        title: title.trim() || "Untitled", width: W, height: H, preset: art.preset, palette, frames, fps,
        thumbnail: thumbnailFor(frames[0], palette, W, H),
      });
      setSaveState((s) => (s === "saving" ? "saved" : s));
    } catch {
      setSaveState("error");
    }
  }, [art.id, art.preset, title, W, H, palette, frames, fps]);

  useEffect(() => {
    if (saveState !== "dirty") return;
    const t = setTimeout(save, 1800);
    return () => clearTimeout(t);
  }, [saveState, save]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (saveState === "dirty" || saveState === "saving") e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saveState]);

  async function close() {
    if (saveState === "dirty" || saveState === "error") await save();
    onClose();
  }

  // ---------- drawing ----------
  const orphans = useMemo(() => (showOrphans ? findOrphans(frame, W, H) : []), [showOrphans, frame, W, H]);

  const render = useCallback(() => {
    const c = canvasRef.current;
    if (!c || !zoom) return;
    const ctx = c.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, c.width, c.height);
    // checkerboard for transparency
    const cs = Math.max(zoom / 2, 4);
    for (let y = 0; y < c.height; y += cs) {
      for (let x = 0; x < c.width; x += cs) {
        ctx.fillStyle = ((x / cs + y / cs) & 1) === 0 ? "#2a2640" : "#322d4b";
        ctx.fillRect(x, y, cs, cs);
      }
    }
    if (refImg && refUnderlay) {
      ctx.save();
      ctx.globalAlpha = refOpacity;
      ctx.imageSmoothingEnabled = true;
      drawCover(ctx, refImg, c.width, c.height, refTransform);
      ctx.restore();
    }
    if (onion && current > 0) drawFrame(ctx, frames[current - 1], palette, W, H, zoom, 0.28);
    const f = working.current ?? frame;
    drawFrame(ctx, f, palette, W, H, zoom);

    // The live preview mirrors the stroke in progress, including line/shape previews.
    // While an animation plays, the preview animates on its own instead.
    if (liveCanvas && !(playing && frames.length > 1)) {
      let lf = f;
      if (previewPts) {
        lf = f.slice();
        const v = stroke.current?.erase ? -1 : color;
        for (const [x, y] of previewPts) lf[y * W + x] = v;
      }
      paintLive(liveCanvas, lf, palette, W, H, liveTiles);
    }

    if (previewPts) {
      ctx.fillStyle = stroke.current?.erase ? "rgba(255,255,255,.5)" : palette[color];
      for (const [x, y] of previewPts) ctx.fillRect(x * zoom, y * zoom, zoom, zoom);
    }
    if (grid && zoom >= 6) {
      ctx.strokeStyle = "rgba(255,255,255,0.08)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 1; x < W; x++) { ctx.moveTo(x * zoom + 0.5, 0); ctx.lineTo(x * zoom + 0.5, H * zoom); }
      for (let y = 1; y < H; y++) { ctx.moveTo(0, y * zoom + 0.5); ctx.lineTo(W * zoom, y * zoom + 0.5); }
      ctx.stroke();
      // stronger lines every 8 pixels help with proportion
      ctx.strokeStyle = "rgba(255,255,255,0.18)";
      ctx.beginPath();
      for (let x = 8; x < W; x += 8) { ctx.moveTo(x * zoom + 0.5, 0); ctx.lineTo(x * zoom + 0.5, H * zoom); }
      for (let y = 8; y < H; y += 8) { ctx.moveTo(0, y * zoom + 0.5); ctx.lineTo(W * zoom, y * zoom + 0.5); }
      ctx.stroke();
    }
    if (mirror) {
      ctx.strokeStyle = "rgba(255,209,102,.6)";
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo((W * zoom) / 2 + 0.5, 0);
      ctx.lineTo((W * zoom) / 2 + 0.5, H * zoom);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (orphans.length) {
      ctx.strokeStyle = "#ff4d8d";
      ctx.lineWidth = Math.max(1, zoom / 8);
      for (const i of orphans) ctx.strokeRect((i % W) * zoom + 1, ((i / W) | 0) * zoom + 1, zoom - 2, zoom - 2);
    }
    if (hover && !stroke.current && !refMove) {
      ctx.strokeStyle = "rgba(255,255,255,.75)";
      ctx.lineWidth = 1;
      ctx.strokeRect(hover[0] * zoom + 0.5, hover[1] * zoom + 0.5, zoom - 1, zoom - 1);
    }
  }, [zoom, refImg, refUnderlay, refOpacity, refTransform, refMove, onion, current, frames, frame, palette, W, H, previewPts, color, grid, mirror, orphans, hover, liveCanvas, liveTiles, playing]);

  useEffect(render, [render]);

  function cellAt(e: React.PointerEvent): Point | null {
    const r = canvasRef.current!.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * W);
    const y = Math.floor(((e.clientY - r.top) / r.height) * H);
    return x >= 0 && y >= 0 && x < W && y < H ? [x, y] : null;
  }

  function mirrored(pts: Point[]): Point[] {
    if (!mirror) return pts;
    const out = pts.slice();
    for (const [x, y] of pts) out.push([W - 1 - x, y]);
    return out;
  }

  function paint(pts: Point[], value: number) {
    const f = working.current!;
    const s = stroke.current!;
    for (const [x, y] of mirrored(pts)) {
      const i = y * W + x;
      if (!s.orig.has(i)) s.orig.set(i, f[i]);
      f[i] = value;
    }
  }

  /** Remove L-shaped corners from freehand strokes ("pixel-perfect"). */
  function cleanCorner() {
    const s = stroke.current!;
    const p = s.pts;
    if (p.length < 3) return;
    const [a, b, c] = [p[p.length - 3], p[p.length - 2], p[p.length - 1]];
    const lShape = (a[0] === b[0] || a[1] === b[1]) && (b[0] === c[0] || b[1] === c[1]) && Math.abs(a[0] - c[0]) === 1 && Math.abs(a[1] - c[1]) === 1;
    if (!lShape) return;
    const f = working.current!;
    const targets: Point[] = mirror ? [b, [W - 1 - b[0], b[1]]] : [b];
    for (const [x, y] of targets) {
      const i = y * W + x;
      if (s.orig.has(i)) f[i] = s.orig.get(i)!;
    }
    p.splice(p.length - 2, 1);
  }

  function onPointerDown(e: React.PointerEvent) {
    if (e.button === 1) return;
    // Move-reference mode, or Alt+drag at any time, slides the reference picture instead of drawing.
    if (refImg && (refMove || (e.altKey && refUnderlay)) && e.button === 0) {
      (e.target as Element).setPointerCapture(e.pointerId);
      refDrag.current = { x: e.clientX, y: e.clientY, start: refTransform };
      return;
    }
    const pt = cellAt(e);
    if (!pt) return;
    (e.target as Element).setPointerCapture(e.pointerId);
    const erase = tool === "eraser" || e.button === 2;
    const value = erase ? -1 : color;

    if (tool === "picker") {
      const v = frame[pt[1] * W + pt[0]];
      if (v >= 0) { setColor(v); setTool("pencil"); }
      return;
    }
    if (tool === "fill" && !erase) {
      pushHistory();
      let next = floodFill(frame, W, H, pt[0], pt[1], value);
      if (mirror) next = floodFill(next, W, H, W - 1 - pt[0], pt[1], value);
      commitFrame(next);
      return;
    }
    pushHistory();
    working.current = frame.slice();
    stroke.current = { start: pt, last: pt, pts: [pt], orig: new Map(), erase };
    if (tool === "pencil" || tool === "eraser" || (tool === "fill" && erase)) {
      paint([pt], value);
      render();
    } else {
      setPreviewPts(mirrored([pt]));
    }
  }

  function onPointerMove(e: React.PointerEvent) {
    const d = refDrag.current;
    if (d) {
      const r = canvasRef.current!.getBoundingClientRect();
      setRefTransform({ ...d.start, x: d.start.x + (e.clientX - d.x) / r.width, y: d.start.y + (e.clientY - d.y) / r.height });
      return;
    }
    const pt = cellAt(e);
    setHover(pt);
    const s = stroke.current;
    if (!s || !pt) return;
    if (pt[0] === s.last[0] && pt[1] === s.last[1]) return;
    const value = s.erase ? -1 : color;
    if (tool === "pencil" || tool === "eraser" || tool === "fill") {
      const seg = linePoints(s.last[0], s.last[1], pt[0], pt[1]).slice(1);
      for (const p of seg) {
        paint([p], value);
        s.pts.push(p);
        if (pixelPerfect && !s.erase) cleanCorner();
      }
      s.last = pt;
      render();
    } else {
      s.last = pt;
      const [x0, y0] = s.start;
      const pts = tool === "line" ? linePoints(x0, y0, pt[0], pt[1])
        : tool === "rect" ? rectPoints(x0, y0, pt[0], pt[1], e.shiftKey)
        : ellipsePoints(x0, y0, pt[0], pt[1]);
      setPreviewPts(mirrored(pts));
    }
  }

  function onPointerUp() {
    if (refDrag.current) { refDrag.current = null; return; }
    const s = stroke.current;
    if (!s) return;
    if (previewPts && working.current) {
      for (const [x, y] of previewPts) working.current[y * W + x] = s.erase ? -1 : color;
    }
    const result = working.current!;
    stroke.current = null;
    working.current = null;
    setPreviewPts(null);
    commitFrame(result);
  }

  // ---------- palette ----------
  function updatePalette(next: string[], remap?: (v: number) => number) {
    pushHistory();
    setPalette(next);
    if (remap) setFrames((fs) => fs.map((f) => f.map((v) => (v < 0 ? v : remap(v)))));
  }
  function addColor(hex: string) {
    if (palette.length >= MAX_PALETTE) return;
    const existing = palette.indexOf(hex);
    if (existing >= 0) { setColor(existing); return; }
    updatePalette([...palette, hex]);
    setColor(palette.length);
  }
  function editColor(i: number, hex: string) {
    setPalette((p) => p.map((c, j) => (j === i ? hex : c)));
    setSaveState("dirty");
  }
  function removeColor(i: number) {
    if (palette.length <= 1) return;
    updatePalette(palette.filter((_, j) => j !== i), (v) => (v === i ? -1 : v > i ? v - 1 : v));
    setColor((c) => Math.max(0, c >= i ? c - 1 : c));
  }
  function addRamp() {
    const ramp = hueShiftRamp(palette[color], 5).filter((c) => !palette.includes(c));
    const room = MAX_PALETTE - palette.length;
    if (room <= 0) return;
    updatePalette([...palette, ...ramp.slice(0, room)]);
  }
  function replacePalette(next: string[]) {
    if (!next.length) return;
    const rgb = next.map(hexToRgb);
    const map = palette.map((c) => nearestIndex(hexToRgb(c), rgb));
    updatePalette(next, (v) => map[v]);
    setColor(Math.min(color, next.length - 1));
  }
  function trimUnused() {
    const used = usedColors(frames);
    const keep = palette.map((_, i) => i).filter((i) => used.has(i));
    if (!keep.length || keep.length === palette.length) return;
    const map = new Map(keep.map((old, n) => [old, n]));
    updatePalette(keep.map((i) => palette[i]), (v) => map.get(v) ?? -1);
    setColor(0);
  }

  // ---------- reference actions ----------
  async function uploadReference(file: File) {
    setRefBusy(true);
    try {
      const blob = await prepareReference(file);
      await api.uploadReference(art.id, blob);
      await setReferenceBlob(blob);
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setRefBusy(false);
    }
  }
  async function removeReference() {
    if (!confirm("Remove the reference picture from this piece?")) return;
    await api.removeReference(art.id);
    setReferenceBlob(null);
  }
  function blockIn() {
    if (!refImg) return;
    if (frame.some((v) => v >= 0) && !confirm("Replace this frame with a rough block-in from your reference? You can undo.")) return;
    pushHistory();
    commitFrame(blockInFromReference(refImg, W, H, palette, refTransform));
  }
  function pickFromReference(e: React.MouseEvent<HTMLImageElement>) {
    const img = e.currentTarget;
    const r = img.getBoundingClientRect();
    const c = document.createElement("canvas");
    c.width = c.height = 1;
    const ctx = c.getContext("2d")!;
    const sx = ((e.clientX - r.left) / r.width) * img.naturalWidth;
    const sy = ((e.clientY - r.top) / r.height) * img.naturalHeight;
    ctx.drawImage(img, sx, sy, 1, 1, 0, 0, 1, 1);
    const [red, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    addColor(rgbToHex([red, g, b]));
  }

  // ---------- frames ----------
  function addFrame(dup: boolean) {
    if (frames.length >= MAX_FRAMES) return;
    pushHistory();
    const next = frames.slice();
    next.splice(current + 1, 0, dup ? frame.slice() : blankFrame(W, H));
    setFrames(next);
    setCurrent(current + 1);
  }
  function deleteFrame() {
    if (frames.length <= 1) return;
    pushHistory();
    setFrames(frames.filter((_, i) => i !== current));
    setCurrent(Math.max(0, current - 1));
  }
  function moveFrame(dir: -1 | 1) {
    const to = current + dir;
    if (to < 0 || to >= frames.length) return;
    pushHistory();
    const next = frames.slice();
    [next[current], next[to]] = [next[to], next[current]];
    setFrames(next);
    setCurrent(to);
  }
  function clearFrame() {
    pushHistory();
    commitFrame(blankFrame(W, H));
  }
  function flipFrame() {
    pushHistory();
    const out = frame.slice();
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) out[y * W + x] = frame[y * W + (W - 1 - x)];
    commitFrame(out);
  }

  // ---------- keyboard ----------
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT") return;
      const k = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && k === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
      if ((e.metaKey || e.ctrlKey) && k === "y") { e.preventDefault(); redo(); return; }
      if ((e.metaKey || e.ctrlKey) && k === "s") { e.preventDefault(); save(); return; }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const found = TOOLS.find((x) => x.key.toLowerCase() === k);
      if (found) { setTool(found.id); return; }
      if (k === "v") { if (refImg) toggleRefMove(!refMove); }
      else if (k === "m") setMirror((m) => !m);
      else if (k === "p") setPixelPerfect((m) => !m);
      else if (k === "#" || k === "h") setGrid((g) => !g);
      else if (k === ",") setCurrent((c) => Math.max(0, c - 1));
      else if (k === ".") setCurrent((c) => Math.min(frames.length - 1, c + 1));
      else if (k === " ") { e.preventDefault(); setPlaying((p) => !p); }
      else if (k === "=" || k === "+") setZoom((z) => Math.min(64, z + 1));
      else if (k === "-") setZoom((z) => Math.max(1, z - 1));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo, save, frames.length, refImg, refMove]);

  const colorsUsed = useMemo(() => usedColors(frames).size, [frames]);
  const budget = preset?.colors;

  const livePreview = (
    <LivePreview
      prefs={live} setPrefs={setLive} scale={liveScale} maxScale={liveMaxScale(W, H, liveTiles)}
      w={W} h={H} onCanvas={setLiveCanvas} frames={frames} palette={palette} fps={fps} playing={playing}
    />
  );

  return (
    <div className="editor">
      <header className="topbar">
        <button className="btn ghost small" onClick={close}>← Studio</button>
        <input className="title-input" value={title} onChange={(e) => { setTitle(e.target.value); setSaveState("dirty"); }} maxLength={80} aria-label="Title" />
        <span className="mono muted">{preset?.label ?? "Custom"} · {W}×{H}</span>
        <span className={`save-state ${saveState}`}>
          {saveState === "saved" ? "Saved" : saveState === "saving" ? "Saving…" : saveState === "error" ? "Save failed — retry" : "Unsaved"}
        </span>
        <div className="spacer" />
        <button className="btn small" onClick={undo} disabled={!past.length} title="Undo (Ctrl+Z)">↶</button>
        <button className="btn small" onClick={redo} disabled={!future.length} title="Redo (Ctrl+Shift+Z)">↷</button>
        <ExportMenu
          onPng={(s) => exportPng(frame, palette, W, H, s, title)}
          onSheet={(s) => exportSpriteSheet(frames, palette, W, H, s, title)}
          onGif={(s) => exportGif(frames, palette, W, H, s, fps, title)}
          defaultScale={Math.max(1, Math.round(512 / Math.max(W, H)))}
        />
        <button className="btn primary small" onClick={save}>Save</button>
      </header>

      <aside className="toolbar" aria-label="Tools">
        {TOOLS.map((t) => (
          <button key={t.id} className={`tool ${tool === t.id ? "on" : ""}`} onClick={() => setTool(t.id)} title={`${t.label} (${t.key})`} aria-label={t.label}>
            <span aria-hidden>{t.icon}</span>
            <kbd>{t.key}</kbd>
          </button>
        ))}
        <hr />
        <Toggle on={pixelPerfect} set={setPixelPerfect} label="Pixel-perfect lines (P)" icon="⌐" />
        <Toggle on={mirror} set={setMirror} label="Mirror drawing (M)" icon="⇋" />
        <Toggle on={grid} set={setGrid} label="Grid (H)" icon="#" />
        <Toggle on={onion} set={setOnion} label="Onion skin" icon="◐" />
        <Toggle on={showOrphans} set={setShowOrphans} label="Highlight stray pixels" icon="!" />
        {refImg && <Toggle on={refMove} set={toggleRefMove} label="Move reference picture (V) — drag on the canvas" icon="✥" />}
        <hr />
        <div className="current-color" title="Current colour" style={{ background: palette[color] }} />
      </aside>

      <main className="stage-wrap">
        <div className="stage" ref={stageRef} onWheel={(e) => {
          if (e.ctrlKey || e.metaKey) return;
          if (refMove && refImg) { scaleReference(e.deltaY < 0 ? 1.08 : 1 / 1.08); return; }
          setZoom((z) => Math.max(1, Math.min(64, z + (e.deltaY < 0 ? 1 : -1)))); }}>
        <div className="canvas-row">
        <canvas
          ref={canvasRef}
          width={W * (zoom || 1)}
          height={H * (zoom || 1)}
          className={`canvas ${refMove ? "moving-ref" : `tool-${tool}`}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onPointerLeave={() => setHover(null)}
          onContextMenu={(e) => e.preventDefault()}
        />
        {live.place === "beside" && livePreview}
        </div>
        </div>
        <div className="stage-hud mono">
          <button className="chip" onClick={() => setZoom((z) => Math.max(1, z - 1))} aria-label="Zoom out">−</button>
          <button className="chip" onClick={fitZoom}>{zoom}×</button>
          <button className="chip" onClick={() => setZoom((z) => Math.min(64, z + 1))} aria-label="Zoom in">+</button>
          {hover && !refMove && <span className="coords">{hover[0]}, {hover[1]}</span>}
          {refMove && <span className="coords">Drag to move the reference · scroll to resize · V to finish</span>}
          <span className="hud-label" id="live-place-label">Live preview</span>
          <span className="hud-group" role="group" aria-labelledby="live-place-label">
            {LIVE_PLACES.map((p) => (
              <button key={p.id} className={`chip ${live.place === p.id ? "on" : ""}`} onClick={() => setLive((l) => ({ ...l, place: p.id }))} title={p.title} aria-pressed={live.place === p.id}>{p.label}</button>
            ))}
          </span>
        </div>
        {live.place === "float" && livePreview}
        {refUrl && (
          <div className="ref-view-switch" role="group" aria-label="Show reference picture">
            {REF_VIEWS.map((v) => (
              <button key={v.id} className={`chip ${refView === v.id ? "on" : ""}`} onClick={() => setRefView(v.id)} title={v.title} aria-pressed={refView === v.id}>
                {v.id === "off" ? "Ref off" : v.id === "corner" ? "◳ Corner" : "▥ Side"}
              </button>
            ))}
          </div>
        )}
        {refUrl && refView === "corner" && (
          <figure className="ref-float">
            <img src={refUrl} alt="Your reference" onClick={pickFromReference} title="Click to add this colour to your palette" />
          </figure>
        )}
        {showSideDock && (
          <aside className="ref-dock" aria-label="Reference picture">
            <img src={refUrl!} alt="Your reference" onClick={pickFromReference} title="Click to add this colour to your palette" />
          </aside>
        )}
      </main>

      <aside className="side">
        <div className="previews">
          <Preview frames={frames} current={current} palette={palette} w={W} h={H} fps={fps} playing={playing} scale={1} />
          <Preview frames={frames} current={current} palette={palette} w={W} h={H} fps={fps} playing={playing} scale={Math.max(2, Math.floor(96 / Math.max(W, H)))} />
          <div className="checks">
            <div className={budget && colorsUsed > budget ? "warn" : ""}>
              <b>{colorsUsed}</b> colour{colorsUsed === 1 ? "" : "s"} used{budget ? ` · aim ≤ ${budget}` : ""}
            </div>
            <div>
              <button className="link" onClick={() => setShowOrphans((s) => !s)}>
                {showOrphans ? `${orphans.length} stray pixel${orphans.length === 1 ? "" : "s"} shown` : "Check stray pixels"}
              </button>
            </div>
          </div>
        </div>

        <div className="tabs" role="tablist">
          {(["palette", "reference", "guide"] as const).map((t) => (
            <button key={t} role="tab" aria-selected={rightTab === t} className={rightTab === t ? "on" : ""} onClick={() => setRightTab(t)}>
              {t === "palette" ? "Palette" : t === "reference" ? "Reference" : "Guide"}
            </button>
          ))}
        </div>

        {rightTab === "palette" && (
          <div className="panel">
            <div className="swatches">
              {palette.map((c, i) => (
                <button
                  key={i}
                  className={`swatch ${i === color ? "on" : ""}`}
                  style={{ background: c }}
                  onClick={() => { setColor(i); if (tool === "eraser" || tool === "picker") setTool("pencil"); }}
                  onContextMenu={(e) => { e.preventDefault(); removeColor(i); }}
                  title={`${c} — right-click to remove`}
                  aria-label={`Colour ${c}`}
                />
              ))}
              {palette.length < MAX_PALETTE && (
                <label className="swatch add" title="Add a colour">
                  +
                  <input type="color" onChange={(e) => addColor(e.target.value)} />
                </label>
              )}
            </div>
            <div className="row">
              <label className="color-edit">
                <span>Edit</span>
                <input type="color" value={palette[color]} onFocus={pushHistory} onChange={(e) => editColor(color, e.target.value)} />
                <code>{palette[color]}</code>
              </label>
              <button className="btn small ghost" onClick={() => removeColor(color)} disabled={palette.length <= 1}>Remove</button>
            </div>
            <div className="ramp-preview">
              {hueShiftRamp(palette[color], 5).map((c, i) => <span key={i} style={{ background: c }} />)}
            </div>
            <button className="btn small" onClick={addRamp} disabled={palette.length >= MAX_PALETTE}>Add hue-shifted ramp from this colour</button>
            <p className="hint">Shadows lean cool, highlights lean warm — richer than only darkening and lightening.</p>
            <div className="row">
              <button className="btn small ghost" onClick={trimUnused}>Remove unused colours</button>
            </div>
            <p className="hint mono">{palette.length}/{MAX_PALETTE} colours · right-click a swatch to remove it</p>
          </div>
        )}

        {rightTab === "reference" && (
          <div className="panel">
            {refUrl ? (
              <>
                <img src={refUrl} alt="Your reference" className="ref-img" onClick={pickFromReference} title="Click to add this colour to your palette" />
                <p className="hint">Click the picture to sample a colour into your palette.</p>
                <label className="row toggle-row">
                  <input type="checkbox" checked={refUnderlay} onChange={(e) => setRefUnderlay(e.target.checked)} />
                  Trace over it on the canvas
                </label>
                <label className="row slider">
                  <span>Opacity</span>
                  <input type="range" min={0.05} max={1} step={0.05} value={refOpacity} onChange={(e) => setRefOpacity(+e.target.value)} />
                  <span className="mono">{Math.round(refOpacity * 100)}%</span>
                </label>
                <div className="row">
                  <button className={`btn small ${refMove ? "primary" : ""}`} onClick={() => toggleRefMove(!refMove)} aria-pressed={refMove} title="Drag the picture on the canvas to line it up (V)">
                    ✥ {refMove ? "Done moving" : "Move on canvas"}
                  </button>
                  <button className="btn small ghost" onClick={() => setRefTransform(REF_IDENTITY)} disabled={refTransform.x === 0 && refTransform.y === 0 && refTransform.scale === 1}>Reset position</button>
                </div>
                <label className="row slider">
                  <span>Size</span>
                  <input type="range" min={REF_MIN_SCALE} max={REF_MAX_SCALE} step={0.05} value={refTransform.scale} onChange={(e) => setRefTransform((t) => ({ ...t, scale: +e.target.value }))} />
                  <span className="mono">{Math.round(refTransform.scale * 100)}%</span>
                </label>
                <p className="hint">Tip: hold Alt and drag on the canvas to nudge the picture without switching modes.</p>
                <div className="row">
                  <span className="toggle-row">Show beside canvas</span>
                  <div className="segmented" role="group" aria-label="Show reference beside canvas">
                    {REF_VIEWS.map((v) => (
                      <button key={v.id} className={refView === v.id ? "on" : ""} onClick={() => setRefView(v.id)} title={v.title} aria-pressed={refView === v.id}>{v.label}</button>
                    ))}
                  </div>
                </div>
                <div className="row">
                  <label className="slider">
                    <span>Extract</span>
                    <input type="number" min={2} max={32} value={extractCount} onChange={(e) => setExtractCount(Math.max(2, Math.min(32, +e.target.value || 2)))} />
                    <span>colours</span>
                  </label>
                  <button className="btn small" onClick={() => refImg && replacePalette(extractPalette(referencePixels(refImg), extractCount))}>Use as palette</button>
                </div>
                <button className="btn small ghost" onClick={blockIn}>Rough block-in from reference</button>
                <p className="hint">The block-in is only a starting point: refine shapes, clean lines and shade by hand.</p>
                <div className="row">
                  <label className="btn small ghost file-btn">
                    Replace picture
                    <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => e.target.files?.[0] && uploadReference(e.target.files[0])} />
                  </label>
                  <button className="btn small ghost danger" onClick={removeReference}>Remove</button>
                </div>
              </>
            ) : (
              <label className="dropzone">
                <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => e.target.files?.[0] && uploadReference(e.target.files[0])} />
                <span className="empty-icon" aria-hidden>⬚</span>
                <span>{refBusy ? "Uploading…" : "Add a reference picture of your own"}</span>
                <small className="muted">PNG, JPEG, WebP or GIF · stored privately with this piece</small>
              </label>
            )}
          </div>
        )}

        {rightTab === "guide" && <GuidePanel />}
      </aside>

      <footer className="timeline">
        {live.place === "timeline" && livePreview}
        <div className="timeline-main">
        <div className="timeline-controls">
          <button className={`btn small ${playing ? "primary" : ""}`} onClick={() => setPlaying((p) => !p)} title="Play / pause (Space)">{playing ? "❚❚" : "▶"}</button>
          <label className="slider mono">
            <input type="number" min={1} max={30} value={fps} onChange={(e) => { setFps(Math.max(1, Math.min(30, +e.target.value || 1))); setSaveState("dirty"); }} aria-label="Frames per second" />
            fps
          </label>
          <button className="btn small" onClick={() => addFrame(false)} disabled={frames.length >= MAX_FRAMES} title="New blank frame">+ Frame</button>
          <button className="btn small" onClick={() => addFrame(true)} disabled={frames.length >= MAX_FRAMES} title="Duplicate this frame">Duplicate</button>
          <button className="btn small ghost" onClick={() => moveFrame(-1)} disabled={current === 0} aria-label="Move frame left">◀</button>
          <button className="btn small ghost" onClick={() => moveFrame(1)} disabled={current === frames.length - 1} aria-label="Move frame right">▶</button>
          <button className="btn small ghost" onClick={flipFrame} title="Flip frame horizontally">Flip</button>
          <button className="btn small ghost" onClick={clearFrame}>Clear</button>
          <button className="btn small ghost danger" onClick={deleteFrame} disabled={frames.length <= 1}>Delete</button>
        </div>
        <div className="frames">
          {frames.map((f, i) => (
            <button key={i} className={`frame-thumb ${i === current ? "on" : ""}`} onClick={() => setCurrent(i)} aria-label={`Frame ${i + 1}`}>
              <FrameThumb frame={f} palette={palette} w={W} h={H} />
              <span className="mono">{i + 1}</span>
            </button>
          ))}
        </div>
        </div>
      </footer>
    </div>
  );
}

function Toggle({ on, set, label, icon }: { on: boolean; set: (v: boolean) => void; label: string; icon: string }) {
  return (
    <button className={`tool toggle ${on ? "on" : ""}`} onClick={() => set(!on)} title={label} aria-label={label} aria-pressed={on}>
      <span aria-hidden>{icon}</span>
    </button>
  );
}

function FrameThumb({ frame, palette, w, h }: { frame: Frame; palette: string[]; w: number; h: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const ctx = c.getContext("2d")!;
    ctx.clearRect(0, 0, w, h);
    drawFrame(ctx, frame, palette, w, h, 1);
  }, [frame, palette, w, h]);
  return <canvas ref={ref} width={w} height={h} className="pixelated" />;
}

function Preview({ frames, current, palette, w, h, fps, playing, scale }: { frames: Frame[]; current: number; palette: string[]; w: number; h: number; fps: number; playing: boolean; scale: number }) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!playing || frames.length < 2) return;
    const t = setInterval(() => setTick((n) => n + 1), 1000 / fps);
    return () => clearInterval(t);
  }, [playing, fps, frames.length]);
  const idx = playing && frames.length > 1 ? tick % frames.length : current;
  return (
    <figure className="preview">
      <div className="preview-box" style={{ width: w * scale, height: h * scale }}>
        <FrameThumb frame={frames[idx] ?? frames[0]} palette={palette} w={w} h={h} />
      </div>
      <figcaption className="mono">{scale}×</figcaption>
    </figure>
  );
}

function LivePreview({ prefs, setPrefs, scale, maxScale, w, h, onCanvas, frames, palette, fps, playing }: {
  prefs: LivePrefs; setPrefs: React.Dispatch<React.SetStateAction<LivePrefs>>; scale: number; maxScale: number;
  w: number; h: number; onCanvas: (c: HTMLCanvasElement | null) => void;
  frames: Frame[]; palette: string[]; fps: number; playing: boolean;
}) {
  const tiles = prefs.tile ? 3 : 1;
  const cw = w * tiles, ch = h * tiles;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const figRef = useRef<HTMLElement>(null);
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
  const setCanvas = useCallback((el: HTMLCanvasElement | null) => { canvasRef.current = el; onCanvas(el); }, [onCanvas]);

  // While the animation plays, step through the frames here; otherwise the editor draws the live stroke.
  useEffect(() => {
    if (!playing || frames.length < 2) return;
    let i = 0;
    const step = () => { const c = canvasRef.current; if (c) paintLive(c, frames[i++ % frames.length], palette, w, h, tiles); };
    step();
    const t = setInterval(step, 1000 / fps);
    return () => clearInterval(t);
  }, [playing, frames, palette, fps, w, h, tiles]);

  const floating = prefs.place === "float";
  function onDown(e: React.PointerEvent) {
    if (!floating || e.button !== 0 || (e.target as Element).closest("button")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { px: e.clientX, py: e.clientY, x: prefs.x, y: prefs.y };
  }
  function onMove(e: React.PointerEvent) {
    const d = drag.current, fig = figRef.current;
    if (!d || !fig) return;
    const parent = fig.offsetParent as HTMLElement | null;
    const maxX = parent ? Math.max(0, parent.clientWidth - fig.offsetWidth) : Infinity;
    const maxY = parent ? Math.max(0, parent.clientHeight - fig.offsetHeight) : Infinity;
    const x = Math.min(maxX, Math.max(0, d.x + e.clientX - d.px));
    const y = Math.min(maxY, Math.max(0, d.y + e.clientY - d.py));
    setPrefs((p) => ({ ...p, x, y }));
  }
  function onUp() { drag.current = null; }

  const nextBg = LIVE_BGS[(LIVE_BGS.indexOf(prefs.bg) + 1) % LIVE_BGS.length];
  return (
    <figure
      ref={figRef}
      className={`live live-${prefs.place}`}
      style={floating ? { left: prefs.x, top: prefs.y } : undefined}
      aria-label="Live preview"
    >
      <div className={`live-bar ${floating ? "draggable" : ""}`} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <span className="live-name" title={floating ? "Drag to move" : undefined}>{floating && <span aria-hidden>⠿ </span>}{scale === 1 ? "Actual size" : `${scale}×`}</span>
        <button
          className="live-btn mono"
          onClick={() => setPrefs((p) => ({ ...p, scale: scale >= maxScale ? 1 : scale + 1 }))}
          disabled={maxScale === 1}
          title="Change preview zoom (whole numbers only, so pixels stay crisp)"
        >{scale}×</button>
        <button className="live-btn" onClick={() => setPrefs((p) => ({ ...p, bg: nextBg }))} title={`Backdrop: ${prefs.bg} — click for ${nextBg}`} aria-label={`Backdrop: ${prefs.bg}`}>
          <span className={`live-bg-dot bg-${prefs.bg}`} aria-hidden />
        </button>
        <button className={`live-btn ${prefs.tile ? "on" : ""}`} onClick={() => setPrefs((p) => ({ ...p, tile: !p.tile }))} aria-pressed={prefs.tile} title="Repeat 3×3 to check how it tiles">⊞</button>
        <button className="live-btn" onClick={() => setPrefs((p) => ({ ...p, place: "off" }))} title="Hide live preview" aria-label="Hide live preview">×</button>
      </div>
      <div className={`live-box bg-${prefs.bg}`} style={{ width: cw * scale, height: ch * scale }}>
        <canvas ref={setCanvas} width={cw} height={ch} />
      </div>
    </figure>
  );
}

function ExportMenu({ onPng, onSheet, onGif, defaultScale }: { onPng: (s: number) => void; onSheet: (s: number) => void; onGif: (s: number) => void; defaultScale: number }) {
  const [open, setOpen] = useState(false);
  const [scale, setScale] = useState(defaultScale);
  return (
    <div className="menu">
      <button className="btn small" onClick={() => setOpen((o) => !o)} aria-expanded={open}>Export ▾</button>
      {open && (
        <div className="menu-pop" onMouseLeave={() => setOpen(false)}>
          <label className="slider">
            <span>Scale</span>
            <input type="number" min={1} max={32} value={scale} onChange={(e) => setScale(Math.max(1, Math.min(32, +e.target.value || 1)))} />
            <span>×</span>
          </label>
          <button onClick={() => { onPng(scale); setOpen(false); }}>PNG of this frame</button>
          <button onClick={() => { onSheet(scale); setOpen(false); }}>Sprite sheet (all frames)</button>
          <button onClick={() => { onGif(scale); setOpen(false); }}>Animated GIF</button>
          <p className="hint">Always scale by whole numbers so pixels stay crisp.</p>
        </div>
      )}
    </div>
  );
}
