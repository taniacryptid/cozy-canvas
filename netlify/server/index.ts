import { Hono } from "hono";
import type { Context as HonoContext } from "hono";
import { createHash } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { getStore } from "@netlify/blobs";
import type { Config } from "@netlify/server";
import { getUser } from "@netlify/identity";
import { db } from "../../db/index.js";
import { artworks, logos } from "../../db/schema.js";

const MAX_SIDE = 128;
const MAX_FRAMES = 48;
const MAX_PALETTE = 64;
const MAX_REFERENCE_BYTES = 8 * 1024 * 1024;
const MAX_THUMB_CHARS = 200_000;
const HEX = /^#[0-9a-f]{6}$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const references = getStore("references");

const app = new Hono().basePath("/api");

/** Resolve the anonymous studio from the request header. */
function studioHash(c: HonoContext): string | null {
  const key = c.req.header("x-studio-key");
  if (!key || key.length < 20 || key.length > 200) return null;
  return createHash("sha256").update(key).digest("hex");
}

type ArtworkInput = {
  title: string;
  width: number;
  height: number;
  preset: string;
  palette: string[];
  frames: number[][];
  fps: number;
  thumbnail: string | null;
};

function validate(body: unknown): ArtworkInput | string {
  if (!body || typeof body !== "object") return "Invalid body";
  const b = body as Record<string, unknown>;
  const width = Number(b.width);
  const height = Number(b.height);
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > MAX_SIDE || height > MAX_SIDE) {
    return `Canvas must be between 1 and ${MAX_SIDE} pixels per side`;
  }
  const palette = b.palette;
  if (!Array.isArray(palette) || palette.length < 1 || palette.length > MAX_PALETTE || !palette.every((p) => typeof p === "string" && HEX.test(p))) {
    return "Invalid palette";
  }
  const frames = b.frames;
  if (!Array.isArray(frames) || frames.length < 1 || frames.length > MAX_FRAMES) return "Invalid frames";
  for (const f of frames) {
    if (!Array.isArray(f) || f.length !== width * height) return "Frame size does not match canvas";
    for (const v of f) {
      if (!Number.isInteger(v) || v < -1 || v >= palette.length) return "Frame contains invalid colour index";
    }
  }
  const fps = Math.min(30, Math.max(1, Math.round(Number(b.fps) || 6)));
  const title = (typeof b.title === "string" ? b.title : "Untitled").trim().slice(0, 80) || "Untitled";
  const preset = (typeof b.preset === "string" ? b.preset : "custom").slice(0, 20);
  let thumbnail: string | null = null;
  if (typeof b.thumbnail === "string" && b.thumbnail.startsWith("data:image/png;base64,") && b.thumbnail.length < MAX_THUMB_CHARS) {
    thumbnail = b.thumbnail;
  }
  return { title, width, height, preset, palette: palette as string[], frames: frames as number[][], fps, thumbnail };
}

const listColumns = {
  id: artworks.id,
  title: artworks.title,
  width: artworks.width,
  height: artworks.height,
  preset: artworks.preset,
  thumbnail: artworks.thumbnail,
  updatedAt: artworks.updatedAt,
};

app.get("/artworks", async (c) => {
  const owner = studioHash(c);
  if (!owner) return c.json({ error: "Missing studio key" }, 401);
  const rows = await db.select(listColumns).from(artworks).where(eq(artworks.studioHash, owner)).orderBy(desc(artworks.updatedAt)).limit(200);
  return c.json(rows);
});

app.post("/artworks", async (c) => {
  const owner = studioHash(c);
  if (!owner) return c.json({ error: "Missing studio key" }, 401);
  const input = validate(await c.req.json().catch(() => null));
  if (typeof input === "string") return c.json({ error: input }, 400);
  const [row] = await db.insert(artworks).values({ ...input, studioHash: owner }).returning({ id: artworks.id });
  return c.json(row, 201);
});

async function findOwned(c: HonoContext) {
  const owner = studioHash(c);
  const id = c.req.param("id") ?? "";
  if (!owner || !UUID.test(id)) return null;
  const [row] = await db.select().from(artworks).where(and(eq(artworks.id, id), eq(artworks.studioHash, owner)));
  return row ?? null;
}

app.get("/artworks/:id", async (c) => {
  const row = await findOwned(c);
  if (!row) return c.json({ error: "Not found" }, 404);
  const { studioHash: _hidden, ...rest } = row;
  return c.json({ ...rest, hasReference: row.hasReference === 1 });
});

app.put("/artworks/:id", async (c) => {
  const row = await findOwned(c);
  if (!row) return c.json({ error: "Not found" }, 404);
  const input = validate(await c.req.json().catch(() => null));
  if (typeof input === "string") return c.json({ error: input }, 400);
  await db.update(artworks).set({ ...input, updatedAt: new Date() }).where(eq(artworks.id, row.id));
  return c.json({ ok: true });
});

app.delete("/artworks/:id", async (c) => {
  const row = await findOwned(c);
  if (!row) return c.json({ error: "Not found" }, 404);
  await db.delete(artworks).where(eq(artworks.id, row.id));
  if (row.hasReference) await references.delete(row.id);
  return c.json({ ok: true });
});

app.put("/artworks/:id/reference", async (c) => {
  const row = await findOwned(c);
  if (!row) return c.json({ error: "Not found" }, 404);
  const type = c.req.header("content-type") ?? "";
  if (!/^image\/(png|jpeg|webp|gif)$/.test(type)) return c.json({ error: "Upload a PNG, JPEG, WebP or GIF image" }, 415);
  const data = await c.req.arrayBuffer();
  if (data.byteLength === 0 || data.byteLength > MAX_REFERENCE_BYTES) return c.json({ error: "Reference images must be under 8 MB" }, 413);
  await references.set(row.id, data, { metadata: { contentType: type } });
  await db.update(artworks).set({ hasReference: 1 }).where(eq(artworks.id, row.id));
  return c.json({ ok: true });
});

app.get("/artworks/:id/reference", async (c) => {
  const row = await findOwned(c);
  if (!row || !row.hasReference) return c.json({ error: "Not found" }, 404);
  const result = await references.getWithMetadata(row.id, { type: "arrayBuffer" });
  if (!result) return c.json({ error: "Not found" }, 404);
  const contentType = String(result.metadata?.contentType ?? "application/octet-stream");
  return new Response(result.data, { headers: { "content-type": contentType, "cache-control": "private, no-store" } });
});

app.delete("/artworks/:id/reference", async (c) => {
  const row = await findOwned(c);
  if (!row) return c.json({ error: "Not found" }, 404);
  await references.delete(row.id);
  await db.update(artworks).set({ hasReference: 0 }).where(eq(artworks.id, row.id));
  return c.json({ ok: true });
});

/* ---------- admin-only logo studio ---------- */

const MAX_LOGOS = 500;
const MAX_LOGO_SETTINGS_CHARS = 20_000;

type Admin = { id: string; email: string | null };

/** Only Netlify Identity users with the `admin` role may use the logo studio. */
async function requireAdmin(): Promise<Admin | null> {
  const user = await getUser();
  if (!user) return null;
  const roles = new Set([...(user.roles ?? []), ...(((user.appMetadata?.roles as string[] | undefined) ?? []))]);
  return roles.has("admin") ? { id: user.id, email: user.email ?? null } : null;
}

const adminApp = new Hono<{ Variables: { admin: Admin } }>();

adminApp.use("*", async (c, next) => {
  c.header("cache-control", "private, no-store");
  const admin = await requireAdmin();
  if (!admin) return c.json({ error: "Admins only" }, 403);
  c.set("admin", admin);
  await next();
});

adminApp.get("/me", (c) => c.json(c.get("admin")));

adminApp.get("/logos", async (c) => {
  const rows = await db
    .select({ id: logos.id, name: logos.name, settings: logos.settings, thumbnail: logos.thumbnail, createdByEmail: logos.createdByEmail, createdAt: logos.createdAt })
    .from(logos)
    .orderBy(desc(logos.createdAt))
    .limit(MAX_LOGOS);
  return c.json(rows);
});

adminApp.post("/logos", async (c) => {
  const admin = c.get("admin");
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return c.json({ error: "Invalid body" }, 400);
  const settings = body.settings;
  if (!settings || typeof settings !== "object" || Array.isArray(settings) || JSON.stringify(settings).length > MAX_LOGO_SETTINGS_CHARS) {
    return c.json({ error: "Invalid logo settings" }, 400);
  }
  const name = (typeof body.name === "string" ? body.name : "").trim().slice(0, 80) || "Untitled logo";
  let thumbnail: string | null = null;
  if (typeof body.thumbnail === "string" && body.thumbnail.startsWith("data:image/png;base64,") && body.thumbnail.length < MAX_THUMB_CHARS) {
    thumbnail = body.thumbnail;
  }
  const [row] = await db
    .insert(logos)
    .values({ name, settings: settings as Record<string, unknown>, thumbnail, createdBy: admin.id, createdByEmail: admin.email })
    .returning({ id: logos.id });
  return c.json(row, 201);
});

adminApp.delete("/logos/:id", async (c) => {
  const id = c.req.param("id");
  if (!UUID.test(id)) return c.json({ error: "Not found" }, 404);
  await db.delete(logos).where(eq(logos.id, id));
  return c.json({ ok: true });
});

app.route("/admin", adminApp);

app.notFound((c) => c.json({ error: "Not found" }, 404));
app.onError((err, c) => {
  console.error(err);
  return c.json({ error: "Something went wrong" }, 500);
});

export default app;

export const config: Config = { path: "/api/*" };
