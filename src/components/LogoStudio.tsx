import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  acceptInvite,
  AuthError,
  login,
  logout,
  MissingIdentityError,
  onAuthChange,
  requestPasswordRecovery,
  updateUser,
  getUser,
  type User,
} from "@netlify/identity";
import { adminApi, isAdmin, type SavedLogo } from "../lib/admin";
import { api } from "../lib/api";
import {
  defaultSettings,
  downloadLogo,
  drawLogo,
  ICONS,
  LOGO_PALETTES,
  logoThumbnail,
  MAX_TAGLINE,
  MAX_TEXT,
  normalizeSettings,
  renderLogo,
  type IconId,
  type LogoSettings,
} from "../lib/logo";
import { FONTS, supportedChars, type FontId } from "../lib/pixelfont";

export type AuthCallbackState = { type: "invite"; token: string } | { type: "recovery" } | null;

type Props = { onClose: () => void; onOpenArtwork: (id: string) => void; callback: AuthCallbackState };

export default function LogoStudio({ onClose, onOpenArtwork, callback }: Props) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [pending, setPending] = useState<AuthCallbackState>(callback);

  useEffect(() => {
    getUser().then(setUser).catch(() => setUser(null));
    return onAuthChange((_e, u) => setUser(u));
  }, []);

  let body;
  if (pending) body = <SetPassword state={pending} onDone={(u) => { setPending(null); setUser(u); }} />;
  else if (user === undefined) body = <p className="muted">Checking your login…</p>;
  else if (!user) body = <LoginForm onLogin={setUser} />;
  else if (!isAdmin(user)) {
    body = (
      <div className="auth-card">
        <h2>No access</h2>
        <p className="muted">You're signed in as {user.email}, but this account doesn't have the admin role.</p>
        <button className="btn" onClick={() => logout().then(() => setUser(null))}>Log out</button>
      </div>
    );
  } else body = <Generator onOpenArtwork={onOpenArtwork} />;

  return (
    <div className="home logo-studio">
      <header className="ls-top">
        <button className="link" onClick={onClose}>← Back to gallery</button>
        <span className="ls-badge mono">admin · private</span>
        {user && isAdmin(user) && (
          <span className="ls-who">
            <span className="muted">{user.email}</span>
            <button className="btn small ghost" onClick={() => logout().then(() => setUser(null))}>Log out</button>
          </span>
        )}
      </header>
      <h1 className="ls-title">Logo studio</h1>
      {body}
    </div>
  );
}

/* ---------------- auth ---------------- */

function authMessage(error: unknown) {
  if (error instanceof MissingIdentityError) return "Login isn't available on this deploy yet.";
  if (error instanceof AuthError) {
    if (error.status === 401) return "Invalid email or password.";
    if (error.status === 429) return "Too many attempts. Check your inbox or try again in a few minutes.";
    return error.message;
  }
  return "Something went wrong. Please try again.";
}

function LoginForm({ onLogin }: { onLogin: (u: User) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ error?: string; info?: string }>({});

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg({});
    try {
      onLogin(await login(email.trim(), password));
    } catch (err) {
      setMsg({ error: authMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  async function forgot() {
    if (!email.trim()) return setMsg({ error: "Enter your email first." });
    try {
      await requestPasswordRecovery(email.trim());
      setMsg({ info: "If that account exists, a reset link is on its way." });
    } catch (err) {
      setMsg({ error: authMessage(err) });
    }
  }

  return (
    <form className="auth-card" onSubmit={submit}>
      <h2>Admin login</h2>
      <p className="muted">This area is private. Sign in with an admin account to continue.</p>
      <label className="field">
        <span>Email</span>
        <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label className="field">
        <span>Password</span>
        <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      {msg.error && <p className="error">{msg.error}</p>}
      {msg.info && <p className="muted">{msg.info}</p>}
      <div className="row">
        <button className="btn primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        <button type="button" className="link" onClick={forgot}>Forgot password?</button>
      </div>
    </form>
  );
}

function SetPassword({ state, onDone }: { state: NonNullable<AuthCallbackState>; onDone: (u: User | null) => void }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const u = state.type === "invite" ? await acceptInvite(state.token, password) : await updateUser({ password });
      onDone(u);
    } catch (err) {
      setError(authMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="auth-card" onSubmit={submit}>
      <h2>{state.type === "invite" ? "Accept your invite" : "Choose a new password"}</h2>
      <label className="field">
        <span>New password</span>
        <input type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      {error && <p className="error">{error}</p>}
      <button className="btn primary" disabled={busy}>{busy ? "Saving…" : "Save password"}</button>
    </form>
  );
}

/* ---------------- generator ---------------- */

const ZOOMS = [2, 4, 6, 8, 12];
const EXPORT_SCALES = [1, 2, 4, 8, 16];

function Generator({ onOpenArtwork }: { onOpenArtwork: (id: string) => void }) {
  const [s, setS] = useState<LogoSettings>(defaultSettings);
  const [zoom, setZoom] = useState(6);
  const [exportScale, setExportScale] = useState(8);
  const [name, setName] = useState("");
  const [history, setHistory] = useState<SavedLogo[] | null>(null);
  const [status, setStatus] = useState<{ error?: string; info?: string }>({});
  const [busy, setBusy] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const grid = useMemo(() => renderLogo(s), [s]);
  const set = <K extends keyof LogoSettings>(k: K, v: LogoSettings[K]) => setS((p) => ({ ...p, [k]: v }));

  useEffect(() => {
    if (canvasRef.current) drawLogo(grid, zoom, canvasRef.current);
  }, [grid, zoom]);

  const loadHistory = () => adminApi.listLogos().then(setHistory).catch((e) => setStatus({ error: e.message }));
  useEffect(() => { loadHistory(); }, []);

  function applyPalette(id: string) {
    const p = LOGO_PALETTES.find((x) => x.id === id);
    if (!p) return;
    setS((prev) => ({
      ...prev,
      fill: [...p.fill],
      shineColor: p.shine,
      outlineColor: p.outline,
      shadowColor: p.shadow,
      taglineColor: p.tagline,
      backgroundColor: p.bg,
    }));
  }

  const logoName = name.trim() || s.text.trim() || "Untitled logo";
  const hasInk = Boolean(s.text.trim() || s.tagline.trim() || s.icon !== "none");
  const fitsStudio = grid.width <= 128 && grid.height <= 128;
  const unsupported = useMemo(() => {
    const ok = new Set(supportedChars(FONTS[s.font]));
    const okTag = new Set(supportedChars(FONTS.ember));
    const bad = new Set<string>();
    for (const ch of s.text.toUpperCase()) if (!ok.has(ch)) bad.add(ch);
    for (const ch of s.tagline.toUpperCase()) if (!okTag.has(ch)) bad.add(ch);
    return [...bad].join(" ");
  }, [s.text, s.tagline, s.font]);

  async function save() {
    setBusy(true);
    setStatus({});
    try {
      await adminApi.saveLogo({ name: logoName, settings: s, thumbnail: logoThumbnail(grid) });
      setStatus({ info: `Saved “${logoName}” to your logo history.` });
      setName("");
      loadHistory();
    } catch (e) {
      setStatus({ error: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function sendToStudio() {
    setBusy(true);
    setStatus({});
    try {
      const { id } = await api.create({
        title: logoName,
        width: grid.width,
        height: grid.height,
        preset: "custom",
        palette: grid.palette,
        frames: [grid.pixels],
        fps: 6,
        thumbnail: logoThumbnail(grid),
      });
      onOpenArtwork(id);
    } catch (e) {
      setStatus({ error: (e as Error).message });
      setBusy(false);
    }
  }

  async function remove(l: SavedLogo) {
    if (!confirm(`Delete “${l.name}” from the history?`)) return;
    await adminApi.deleteLogo(l.id).catch((e) => setStatus({ error: e.message }));
    loadHistory();
  }

  return (
    <>
      <div className="ls-layout">
        <aside className="ls-controls">
          <fieldset>
            <legend>Words</legend>
            <label className="field">
              <span>Title</span>
              <input value={s.text} maxLength={MAX_TEXT} onChange={(e) => set("text", e.target.value)} />
            </label>
            <label className="field">
              <span>Tagline <small className="muted">(optional)</small></span>
              <input value={s.tagline} maxLength={MAX_TAGLINE} onChange={(e) => set("tagline", e.target.value)} />
            </label>
            {unsupported && <p className="hint">Skipping characters the pixel fonts don't have: {unsupported}</p>}
          </fieldset>

          <fieldset>
            <legend>Lettering</legend>
            <div className="ls-seg">
              {(Object.keys(FONTS) as FontId[]).map((f) => (
                <button key={f} className={s.font === f ? "on" : ""} onClick={() => set("font", f)}>
                  {f === "hearth" ? "Hearth 5×7" : "Ember 3×5"}
                </button>
              ))}
            </div>
            <Range label="Pixel size" min={1} max={4} value={s.scale} onChange={(v) => set("scale", v)} suffix="×" />
            <Range label="Letter gap" min={0} max={3} value={s.spacing} onChange={(v) => set("spacing", v)} />
            <label className="toggle-row"><input type="checkbox" checked={s.bold} onChange={(e) => set("bold", e.target.checked)} /> Bold strokes</label>
          </fieldset>

          <fieldset>
            <legend>Icon</legend>
            <div className="ls-icons">
              {(Object.keys(ICONS) as IconId[]).map((id) => (
                <button key={id} className={s.icon === id ? "on" : ""} onClick={() => set("icon", id)} title={id} aria-label={`Icon: ${id}`}>
                  <IconPreview id={id} />
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend>Colour</legend>
            <div className="ls-palettes">
              {LOGO_PALETTES.map((p) => (
                <button key={p.id} onClick={() => applyPalette(p.id)} title={p.label}>
                  {p.fill.map((c) => <span key={c} style={{ background: c }} />)}
                  <small>{p.label}</small>
                </button>
              ))}
            </div>
            <div className="ls-colors">
              <Color label="Top" value={s.fill[0]} onChange={(v) => set("fill", [v, s.fill[1], s.fill[2]])} />
              <Color label="Middle" value={s.fill[1]} onChange={(v) => set("fill", [s.fill[0], v, s.fill[2]])} />
              <Color label="Bottom" value={s.fill[2]} onChange={(v) => set("fill", [s.fill[0], s.fill[1], v])} />
              <Color label="Shine" value={s.shineColor} onChange={(v) => set("shineColor", v)} />
              <Color label="Tagline" value={s.taglineColor} onChange={(v) => set("taglineColor", v)} />
            </div>
            <label className="toggle-row"><input type="checkbox" checked={s.gradient} onChange={(e) => set("gradient", e.target.checked)} /> Banded gradient</label>
            <label className="toggle-row"><input type="checkbox" checked={s.shine} onChange={(e) => set("shine", e.target.checked)} /> Top highlight</label>
          </fieldset>

          <fieldset>
            <legend>Effects</legend>
            <div className="row">
              <span className="ls-lbl">Outline</span>
              <div className="ls-seg">
                {(["none", "soft", "square"] as const).map((o) => (
                  <button key={o} className={s.outline === o ? "on" : ""} onClick={() => set("outline", o)}>{o}</button>
                ))}
              </div>
              <Color value={s.outlineColor} onChange={(v) => set("outlineColor", v)} />
            </div>
            <div className="row">
              <span className="ls-lbl">Shadow</span>
              <div className="ls-seg">
                {(["none", "drop", "long"] as const).map((o) => (
                  <button key={o} className={s.shadow === o ? "on" : ""} onClick={() => set("shadow", o)}>{o}</button>
                ))}
              </div>
              <Color value={s.shadowColor} onChange={(v) => set("shadowColor", v)} />
            </div>
            <div className="row">
              <span className="ls-lbl">Backdrop</span>
              <div className="ls-seg">
                {(["transparent", "solid"] as const).map((o) => (
                  <button key={o} className={s.background === o ? "on" : ""} onClick={() => set("background", o)}>{o}</button>
                ))}
              </div>
              {s.background === "solid" && <Color value={s.backgroundColor} onChange={(v) => set("backgroundColor", v)} />}
            </div>
            <Range label="Padding" min={0} max={8} value={s.padding} onChange={(v) => set("padding", v)} />
          </fieldset>
        </aside>

        <section className="ls-stage">
          <div className="ls-preview">
            <canvas ref={canvasRef} aria-label="Logo preview" />
          </div>
          <div className="ls-meta row">
            <span className="mono muted">{grid.width}×{grid.height} px · {new Set(grid.pixels.filter((v) => v >= 0)).size} colours</span>
            <span className="spacer" />
            <span className="mono muted">Zoom</span>
            {ZOOMS.map((z) => (
              <button key={z} className={`chip ${zoom === z ? "on" : ""}`} onClick={() => setZoom(z)}>{z}×</button>
            ))}
          </div>

          <div className="ls-export">
            <label className="field">
              <span>Name</span>
              <input value={name} placeholder={s.text || "Untitled logo"} maxLength={80} onChange={(e) => setName(e.target.value)} />
            </label>
            <div className="row">
              <span className="ls-lbl">PNG size</span>
              <div className="ls-seg">
                {EXPORT_SCALES.map((x) => (
                  <button key={x} className={exportScale === x ? "on" : ""} onClick={() => setExportScale(x)}>{x}×</button>
                ))}
              </div>
              <span className="mono muted">{grid.width * exportScale}×{grid.height * exportScale}</span>
            </div>
            <div className="row">
              <button className="btn primary" disabled={!hasInk} onClick={() => downloadLogo(grid, exportScale, logoName)}>Download PNG</button>
              <button className="btn" disabled={!hasInk || busy} onClick={save}>Save to history</button>
              <button
                className="btn ghost"
                disabled={!hasInk || busy || !fitsStudio}
                title={fitsStudio ? "Open as a new canvas in your studio" : "Canvases are limited to 128 px per side"}
                onClick={sendToStudio}
              >
                Edit in canvas
              </button>
              <button className="link" onClick={() => setS(defaultSettings())}>Reset</button>
            </div>
            {status.error && <p className="error">{status.error}</p>}
            {status.info && <p className="muted">{status.info}</p>}
          </div>
        </section>
      </div>

      <section className="shelf">
        <div className="shelf-head">
          <h2>Logo history</h2>
          <span className="mono muted">visible to admins only</span>
        </div>
        {!history && !status.error && <p className="muted">Loading…</p>}
        {history && history.length === 0 && <p className="muted">Nothing saved yet. Saved logos show up here for every admin.</p>}
        {history && history.length > 0 && (
          <ul className="grid ls-history">
            {history.map((l) => (
              <li key={l.id} className="card">
                <button className="card-open" onClick={() => { setS(normalizeSettings(l.settings)); setName(l.name); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
                  <span className="thumb ls-thumb">{l.thumbnail ? <img src={l.thumbnail} alt="" /> : <span className="muted">no preview</span>}</span>
                  <span className="card-title">{l.name}</span>
                  <span className="mono muted">{new Date(l.createdAt).toLocaleDateString()}{l.createdByEmail ? ` · ${l.createdByEmail}` : ""}</span>
                </button>
                <button className="card-del" title="Delete" aria-label={`Delete ${l.name}`} onClick={() => remove(l)}>×</button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function Range({ label, min, max, value, onChange, suffix = "" }: { label: string; min: number; max: number; value: number; onChange: (v: number) => void; suffix?: string }) {
  return (
    <label className="slider">
      <span className="ls-lbl">{label}</span>
      <input type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="mono">{value}{suffix}</span>
    </label>
  );
}

function Color({ label, value, onChange }: { label?: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="ls-color" title={label ?? value}>
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} />
      {label && <small>{label}</small>}
    </label>
  );
}

function IconPreview({ id }: { id: IconId }) {
  const rows = ICONS[id];
  if (!rows.length) return <span className="mono">none</span>;
  return (
    <svg viewBox={`0 0 ${rows[0].length} ${rows.length}`} width="28" height="28" shapeRendering="crispEdges" aria-hidden>
      {rows.flatMap((r, y) => r.split("").map((c, x) => (c === "#" ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="currentColor" /> : null)))}
    </svg>
  );
}
