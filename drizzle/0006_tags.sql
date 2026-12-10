CREATE TABLE "character_tags" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"name" text NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "prompt_templates" ADD COLUMN "tags" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "character_tags" ADD CONSTRAINT "character_tags_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "character_tags_name_uq" ON "character_tags" USING btree (lower("name"));--> statement-breakpoint
-- backfill: every label already used on a character joins the catalog (first spelling wins per lower-case name)
INSERT INTO "character_tags" ("name")
SELECT DISTINCT ON (lower(t.tag)) t.tag
FROM "characters" c, unnest(c."tags") AS t(tag)
WHERE btrim(t.tag) <> ''
ORDER BY lower(t.tag), t.tag
ON CONFLICT DO NOTHING;