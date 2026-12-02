import { useState } from "react";
import { PRESETS, STARTER_PALETTE } from "../lib/presets";
import { api } from "../lib/api";
import { blankFrame } from "../lib/pixel";
import { prepareReference } from "../lib/reference";

type Props = { onClose: () => void; onCreated: (id: string) => void };

export default function NewCanvasDialog({ onClose, onCreated }: Props) {
  const [preset, setPreset] = useState("16");
  const [custom, setCustom] = useState({ w: 24, h: 24 });
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const p = PRESETS.find((x) => x.id === preset);
  const w = p ? p.size : custom.w;
  const h = p ? p.size : custom.h;

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const { id } = await api.create({
        title: title.trim() || "Untitled",
        width: w,
        height: h,
        preset,
        palette: STARTER_PALETTE,
        frames: [blankFrame(w, h)],
        fps: 6,
      });
      if (file) {
        const blob = await prepareReference(file);
        await api.uploadReference(id, blob);
      }
      onCreated(id);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="new-title">
        <h2 id="new-title">New canvas</h2>

        <label className="field">
          <span>Title</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Sleepy cat, my bike, grandma's teapot…" maxLength={80} autoFocus />
        </label>

        <fieldset className="levels">
          <legend>Detail level</legend>
          {PRESETS.map((x) => (
            <button key={x.id} type="button" className={`level ${preset === x.id ? "on" : ""}`} onClick={() => setPreset(x.id)}>
              <span className="level-grid" style={{ ["--n" as string]: Math.min(x.size, 16) }} aria-hidden />
              <strong>{x.label}</strong>
              <span className="mono">{x.size}×{x.size} · ~{x.colors} colours</span>
              <span className="level-blurb">{x.blurb}</span>
            </button>
          ))}
          <button type="button" className={`level ${preset === "custom" ? "on" : ""}`} onClick={() => setPreset("custom")}>
            <strong>Custom</strong>
            <span className="mono">any size up to 128</span>
            {preset === "custom" && (
              <span className="custom-size" onClick={(e) => e.stopPropagation()}>
                <input type="number" min={1} max={128} value={custom.w} onChange={(e) => setCustom({ ...custom, w: clamp(+e.target.value) })} aria-label="Width" />
                ×
                <input type="number" min={1} max={128} value={custom.h} onChange={(e) => setCustom({ ...custom, h: clamp(+e.target.value) })} aria-label="Height" />
              </span>
            )}
          </button>
        </fieldset>

        <label className="field file">
          <span>Reference picture (optional)</span>
          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <small className="muted">Your own photo or drawing. It is stored privately with this artwork and only shown in your studio.</small>
        </label>

        {error && <p className="error">{error}</p>}

        <div className="modal-actions">
          <button className="btn ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn primary" onClick={create} disabled={busy}>{busy ? "Setting up…" : `Create ${w}×${h} canvas`}</button>
        </div>
      </div>
    </div>
  );
}

function clamp(n: number) {
  return Math.max(1, Math.min(128, Math.round(n) || 1));
}
