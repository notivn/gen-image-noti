CREATE TABLE "background_images" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"background_id" uuid NOT NULL,
	"asset_id" uuid NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "background_tags" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"name" text NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "backgrounds" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"name" text NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"asset_id" uuid NOT NULL,
	"created_by" text,
	"hidden" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assets" DROP CONSTRAINT "assets_kind_chk";--> statement-breakpoint
ALTER TABLE "generation_batches" ADD COLUMN "background_id" uuid;--> statement-breakpoint
ALTER TABLE "background_images" ADD CONSTRAINT "background_images_background_id_backgrounds_id_fk" FOREIGN KEY ("background_id") REFERENCES "public"."backgrounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "background_images" ADD CONSTRAINT "background_images_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "background_tags" ADD CONSTRAINT "background_tags_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "backgrounds" ADD CONSTRAINT "backgrounds_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "backgrounds" ADD CONSTRAINT "backgrounds_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "background_images_background_asset_uq" ON "background_images" USING btree ("background_id","asset_id");--> statement-breakpoint
CREATE INDEX "background_images_background_idx" ON "background_images" USING btree ("background_id","position");--> statement-breakpoint
CREATE INDEX "background_images_asset_idx" ON "background_images" USING btree ("asset_id");--> statement-breakpoint
CREATE UNIQUE INDEX "background_tags_name_uq" ON "background_tags" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "backgrounds_asset_idx" ON "backgrounds" USING btree ("asset_id");--> statement-breakpoint
CREATE INDEX "backgrounds_created_by_idx" ON "backgrounds" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "backgrounds_visible_idx" ON "backgrounds" USING btree ("created_at" DESC NULLS LAST) WHERE "backgrounds"."hidden" = false;--> statement-breakpoint
ALTER TABLE "generation_batches" ADD CONSTRAINT "generation_batches_background_id_backgrounds_id_fk" FOREIGN KEY ("background_id") REFERENCES "public"."backgrounds"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "generation_batches_background_idx" ON "generation_batches" USING btree ("background_id");--> statement-breakpoint
ALTER TABLE "assets" ADD CONSTRAINT "assets_kind_chk" CHECK ("assets"."kind" in ('source','product','mask','character','background','logo','master','output','thumb','raw','preview'));