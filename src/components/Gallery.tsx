import { useEffect, useState } from "react";
import { api, getStudioKey, setStudioKey, type ArtworkSummary } from "../lib/api";
import { PRESETS } from "../lib/presets";
import NewCanvasDialog from "./NewCanvasDialog";
import Credits from "./Credits";
import { getAdmin } from "../lib/admin";

export default function Gallery({ onOpen, onOpenLogoStudio }: { onOpen: (id: string) => void; onOpenLogoStudio: () => void }) {
  // The logo studio entry point only appears for logged-in admins.
  const [admin, setAdmin] = useState(false);
  useEffect(() => { getAdmin().then((u) => setAdmin(Boolean(u))); }, []);
  const [items, setItems] = useState<ArtworkSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [keyInput, setKeyInput] = useState("");

  const load = () => {
    setError(null);
    api.list().then(setItems).catch((e) => setError(e.message));
  };
  useEffect(load, []);

  async function remove(id: string, title: string) {
    if (!confirm(`Delete “${title}”? This cannot be undone.`)) return;
    await api.remove(id);
    load();
  }

  function switchStudio() {
    if (keyInput.trim().length < 20) return;
    setStudioKey(keyInput);
    setKeyInput("");
    setItems(null);
    load();
  }

  return (
    <div className="home">
      <header className="home-hero">
        <div className="brand">
          <HearthMark />
          <span>Cozy Canvas</span>
        </div>
        <h1>A cozy canvas to help you create :)</h1>
        <p className="lede">
          Bring your own reference picture, pick from a range of <b>8-bit</b> to <b>64-bit</b>, and draw it pixel by pixel.
        </p>
        <div className="hero-actions">
          <button className="btn primary big" onClick={() => setShowNew(true)}>+ New canvas</button>
          <a className="btn ghost" href="#how">How it all goes down</a>
          {admin && <button className="btn ghost" onClick={onOpenLogoStudio}>✦ Logo studio</button>}
        </div>
      </header>

      <section className="shelf">
        <div className="shelf-head">
          <h2>Your studio</h2>
          <button className="link" onClick={() => setShowKey((s) => !s)}>{showKey ? "Hide" : "Use on another device"}</button>
        </div>

        {showKey && (
          <div className="studio-key">
            <p>
              Your art is saved to a private studio tied to this browser. To open it elsewhere, copy this studio key and paste
              it on the other device. Keep it to yourself — anyone with the key can edit your art.
            </p>
            <div className="key-row">
              <code>{getStudioKey()}</code>
              <button className="btn small" onClick={() => navigator.clipboard.writeText(getStudioKey())}>Copy</button>
            </div>
            <div className="key-row">
              <input value={keyInput} onChange={(e) => setKeyInput(e.target.value)} placeholder="Paste a studio key to switch" />
              <button className="btn small" onClick={switchStudio}>Switch</button>
            </div>
          </div>
        )}

        {error && <p className="error">Couldn’t load your studio: {error} <button className="link" onClick={load}>Retry</button></p>}
        {!items && !error && <p className="muted">Lighting the fire…</p>}
        {items && items.length === 0 && (
          <button className="empty" onClick={() => setShowNew(true)}>
            <span className="empty-icon" aria-hidden>✦</span>
            <span>None yet. Start your first canvas!</span>
          </button>
        )}
        {items && items.length > 0 && (
          <ul className="grid">
            {items.map((a) => (
              <li key={a.id} className="card">
                <button className="card-open" onClick={() => onOpen(a.id)}>
                  <span className="thumb">
                    {a.thumbnail ? <img src={a.thumbnail} alt="" /> : <span className="muted">empty</span>}
                  </span>
                  <span className="card-title">{a.title}</span>
                  <span className="mono muted">
                    {PRESETS.find((p) => p.id === a.preset)?.label ?? "Custom"} · {a.width}×{a.height}
                  </span>
                </button>
                <button className="card-del" title="Delete" aria-label={`Delete ${a.title}`} onClick={() => remove(a.id, a.title)}>×</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section id="how" className="how">
        <h2>How it goes down</h2>
        <ol>
          <li><b>Pick your bit!</b> 8×8 (8bit), 16×16 (16bit), 32×32 (32bit), or 64×64 (64bit).</li>
          <li><b>Upload your own reference.</b> The best way to practice is from your looking at references. You can trace over your own photos faintly, or pick colors for your canvas' palette.</li>
          <li><b>Guidance that helps you work better!</b> I've always wanted a canvas that helps me focus on drawing pixel by pixel. Now you can learn how to make lines pixel-perfect, mirror your work, shift hues, all with a 1× preview.</li>
          <li><b>Try your hand at animating your work!</b> I have always wanted to jump into animating my pixel art. You can add frames, set the speed, and export what you need: PNG, sprite sheet, or GIF.</li>
        </ol>
      </section>

      <footer className="home-foot">
        <Credits />
      </footer>

      {showNew && <NewCanvasDialog onClose={() => setShowNew(false)} onCreated={onOpen} />}
    </div>
  );
}

function HearthMark() {
  return (
    <svg viewBox="0 0 8 8" width="28" height="28" shapeRendering="crispEdges" aria-hidden>
      <rect x="3" y="1" width="1" height="1" fill="#ffd166" />
      <rect x="2" y="2" width="3" height="1" fill="#ff9f43" />
      <rect x="2" y="3" width="4" height="1" fill="#ff6b4a" />
      <rect x="1" y="4" width="5" height="1" fill="#e8434f" />
      <rect x="2" y="5" width="4" height="1" fill="#b8325a" />
      <rect x="1" y="6" width="6" height="1" fill="#8a6a52" />
    </svg>
  );
}
