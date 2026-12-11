CREATE TABLE "generation_batch_products" (
	"batch_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"asset_id" uuid NOT NULL,
	"mask_asset_id" uuid,
	"label" text,
	CONSTRAINT "generation_batch_products_batch_id_position_pk" PRIMARY KEY("batch_id","position"),
	CONSTRAINT "generation_batch_products_position_chk" CHECK ("generation_batch_products"."position" between 0 and 5),
	CONSTRAINT "generation_batch_products_label_chk" CHECK ("generation_batch_products"."label" is null or char_length("generation_batch_products"."label") between 1 and 60)
);
--> statement-breakpoint
ALTER TABLE "generation_batch_products" ADD CONSTRAINT "generation_batch_products_batch_id_generation_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."generation_batches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generation_batch_products" ADD CONSTRAINT "generation_batch_products_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generation_batch_products" ADD CONSTRAINT "generation_batch_products_mask_asset_id_assets_id_fk" FOREIGN KEY ("mask_asset_id") REFERENCES "public"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "generation_batch_products_asset_idx" ON "generation_batch_products" USING btree ("asset_id");--> statement-breakpoint
CREATE INDEX "generation_batch_products_mask_idx" ON "generation_batch_products" USING btree ("mask_asset_id");