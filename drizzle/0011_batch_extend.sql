ALTER TABLE "generation_batches" DROP CONSTRAINT "generation_batches_count_chk";--> statement-breakpoint
ALTER TABLE "generation_items" DROP CONSTRAINT "generation_items_idx_chk";--> statement-breakpoint
ALTER TABLE "generation_items" ADD COLUMN "prompt_override" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "generation_items" ADD COLUMN "template_id" uuid;--> statement-breakpoint
ALTER TABLE "generation_items" ADD COLUMN "user_note" text;--> statement-breakpoint
ALTER TABLE "generation_items" ADD COLUMN "scene_text" text;--> statement-breakpoint
ALTER TABLE "generation_items" ADD CONSTRAINT "generation_items_template_id_prompt_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."prompt_templates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "generation_items_template_idx" ON "generation_items" USING btree ("template_id");--> statement-breakpoint
ALTER TABLE "generation_batches" ADD CONSTRAINT "generation_batches_count_chk" CHECK ("generation_batches"."count" between 1 and 100);--> statement-breakpoint
ALTER TABLE "generation_items" ADD CONSTRAINT "generation_items_idx_chk" CHECK ("generation_items"."idx" >= 0);