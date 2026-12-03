CREATE TABLE "logos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"created_by" text NOT NULL,
	"created_by_email" text,
	"name" text NOT NULL,
	"settings" jsonb NOT NULL,
	"thumbnail" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "logos_created_idx" ON "logos" ("created_at");