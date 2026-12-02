CREATE TABLE "artworks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"studio_hash" text NOT NULL,
	"title" text DEFAULT 'Untitled' NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"preset" text DEFAULT 'custom' NOT NULL,
	"palette" jsonb NOT NULL,
	"frames" jsonb NOT NULL,
	"fps" integer DEFAULT 6 NOT NULL,
	"thumbnail" text,
	"has_reference" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "artworks_studio_idx" ON "artworks" ("studio_hash","updated_at");