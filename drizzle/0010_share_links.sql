CREATE TABLE "share_links" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"item_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"created_by" text NOT NULL,
	"token_hash" text NOT NULL,
	"token_enc" text,
	"mode" text NOT NULL,
	"password_hash" text,
	"access_version" integer DEFAULT 1 NOT NULL,
	"allow_download" boolean DEFAULT true NOT NULL,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"revoked_by" text,
	"view_count" integer DEFAULT 0 NOT NULL,
	"last_viewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "share_links_mode_chk" CHECK ("share_links"."mode" in ('account','public','password')),
	CONSTRAINT "share_links_password_chk" CHECK (("share_links"."mode" = 'password') = ("share_links"."password_hash" is not null)),
	CONSTRAINT "share_links_token_hash_chk" CHECK ("share_links"."token_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "share_links_views_chk" CHECK ("share_links"."view_count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_item_id_generation_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."generation_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_batch_id_generation_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."generation_batches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_revoked_by_user_id_fk" FOREIGN KEY ("revoked_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "share_links_token_hash_uq" ON "share_links" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "share_links_item_idx" ON "share_links" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "share_links_batch_idx" ON "share_links" USING btree ("batch_id");--> statement-breakpoint
CREATE INDEX "share_links_created_by_time_idx" ON "share_links" USING btree ("created_by","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "share_links_time_idx" ON "share_links" USING btree ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "share_links_revoked_by_idx" ON "share_links" USING btree ("revoked_by");