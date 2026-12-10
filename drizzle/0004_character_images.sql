CREATE TABLE "character_images" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"character_id" uuid NOT NULL,
	"asset_id" uuid NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "character_images" ADD CONSTRAINT "character_images_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "character_images" ADD CONSTRAINT "character_images_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "character_images_character_asset_uq" ON "character_images" USING btree ("character_id","asset_id");--> statement-breakpoint
CREATE INDEX "character_images_character_idx" ON "character_images" USING btree ("character_id","position");--> statement-breakpoint
CREATE INDEX "character_images_asset_idx" ON "character_images" USING btree ("asset_id");--> statement-breakpoint
-- backfill: the existing single photo of every character becomes its first (cover) sample
INSERT INTO "character_images" ("character_id", "asset_id", "position", "created_at")
SELECT "id", "asset_id", 0, "created_at" FROM "characters";