import { pgTable, uuid, text, integer, jsonb, timestamp, index } from "drizzle-orm/pg-core";

/**
 * One saved piece of pixel art (single image or a short animation).
 * Ownership is an anonymous "studio": the browser holds a random key and the
 * server only stores its SHA-256 hash in `studio_hash`.
 */
export const artworks = pgTable(
  "artworks",
  {
    id: uuid().primaryKey().defaultRandom(),
    studioHash: text("studio_hash").notNull(),
    title: text().notNull().default("Untitled"),
    width: integer().notNull(),
    height: integer().notNull(),
    preset: text().notNull().default("custom"),
    /** Array of hex colours, e.g. ["#1a1c2c", ...] */
    palette: jsonb().$type<string[]>().notNull(),
    /** Array of frames; each frame is a flat array (width*height) of palette indices, -1 = transparent */
    frames: jsonb().$type<number[][]>().notNull(),
    fps: integer().notNull().default(6),
    /** Small PNG data URL used for the gallery */
    thumbnail: text(),
    /** Whether a reference image exists in Blobs for this artwork */
    hasReference: integer("has_reference").notNull().default(0),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [index("artworks_studio_idx").on(t.studioHash, t.updatedAt)],
);

/**
 * A pixel-art text logo made in the admin-only logo studio. `settings` holds
 * everything needed to re-render it (text, font options, colours, effects),
 * so downloads can be re-exported at any scale.
 */
export const logos = pgTable(
  "logos",
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Netlify Identity user id of the admin who saved it */
    createdBy: text("created_by").notNull(),
    createdByEmail: text("created_by_email"),
    name: text().notNull(),
    settings: jsonb().$type<Record<string, unknown>>().notNull(),
    /** Small PNG data URL used for the history list */
    thumbnail: text(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("logos_created_idx").on(t.createdAt)],
);
