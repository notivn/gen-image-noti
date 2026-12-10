ALTER TABLE "logo_presets" ADD COLUMN "pos_x" numeric(5, 4);--> statement-breakpoint
ALTER TABLE "logo_presets" ADD COLUMN "pos_y" numeric(5, 4);--> statement-breakpoint
ALTER TABLE "logo_presets" ADD CONSTRAINT "logo_presets_pos_chk" CHECK (("logo_presets"."pos_x" is null and "logo_presets"."pos_y" is null) or ("logo_presets"."pos_x" between 0 and 1 and "logo_presets"."pos_y" between 0 and 1));