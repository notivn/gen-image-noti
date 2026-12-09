CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp,
	"refresh_token_expires_at" timestamp,
	"scope" text,
	"password" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rate_limit" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"count" integer NOT NULL,
	"last_request" bigint NOT NULL,
	CONSTRAINT "rate_limit_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	"impersonated_by" text,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "two_factor" (
	"id" text PRIMARY KEY NOT NULL,
	"secret" text NOT NULL,
	"backup_codes" text NOT NULL,
	"user_id" text NOT NULL,
	"verified" boolean DEFAULT true,
	"failed_verification_count" integer DEFAULT 0,
	"locked_until" timestamp
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"two_factor_enabled" boolean DEFAULT false,
	"role" text,
	"banned" boolean DEFAULT false,
	"ban_reason" text,
	"ban_expires" timestamp,
	"must_change_password" boolean DEFAULT false,
	"created_by_id" text,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "activity_log" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_id" text,
	"actor_email" text,
	"actor_role" text,
	"action" text NOT NULL,
	"target_type" text,
	"target_id" text,
	"target_label" text,
	"status" text DEFAULT 'success' NOT NULL,
	"ip" "inet",
	"user_agent" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "system_update_requests" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"from_version" text NOT NULL,
	"target_version" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"step" text,
	"message" text,
	"log" text,
	"requested_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "system_update_requests_status_chk" CHECK ("system_update_requests"."status" in ('pending','running','succeeded','failed','rolled_back')),
	CONSTRAINT "system_update_requests_step_chk" CHECK ("system_update_requests"."step" is null or "system_update_requests"."step" in ('drain','backup','pull','migrate','restart','healthcheck','rollback')),
	CONSTRAINT "system_update_requests_target_chk" CHECK ("system_update_requests"."target_version" ~ '^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$')
);
--> statement-breakpoint
CREATE TABLE "assets" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"kind" text NOT NULL,
	"storage_path" text NOT NULL,
	"mime" text NOT NULL,
	"width" integer,
	"height" integer,
	"bytes" bigint NOT NULL,
	"sha256" text NOT NULL,
	"owner_id" text,
	"download_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "assets_storage_path_unique" UNIQUE("storage_path"),
	CONSTRAINT "assets_kind_chk" CHECK ("assets"."kind" in ('source','product','mask','character','logo','master','output','thumb','raw','preview')),
	CONSTRAINT "assets_bytes_chk" CHECK ("assets"."bytes" >= 0),
	CONSTRAINT "assets_sha256_chk" CHECK ("assets"."sha256" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "characters" (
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
CREATE TABLE "logo_presets" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"name" text NOT NULL,
	"asset_id" uuid NOT NULL,
	"cell_row" integer DEFAULT 5 NOT NULL,
	"cell_col" integer DEFAULT 5 NOT NULL,
	"opacity" numeric(4, 3) DEFAULT 0.9 NOT NULL,
	"scale" numeric(4, 3) DEFAULT 0.8 NOT NULL,
	"padding" numeric(4, 3) DEFAULT 0.05 NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "logo_presets_cell_chk" CHECK ("logo_presets"."cell_row" between 0 and 5 and "logo_presets"."cell_col" between 0 and 5),
	CONSTRAINT "logo_presets_opacity_chk" CHECK ("logo_presets"."opacity" between 0 and 1),
	CONSTRAINT "logo_presets_scale_chk" CHECK ("logo_presets"."scale" between 0.1 and 1),
	CONSTRAINT "logo_presets_padding_chk" CHECK ("logo_presets"."padding" between 0 and 0.5)
);
--> statement-breakpoint
CREATE TABLE "ai_accounts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"provider" text NOT NULL,
	"label" text NOT NULL,
	"gateway_ref" text NOT NULL,
	"email_hint" text,
	"plan_hint" text,
	"status" text DEFAULT 'active' NOT NULL,
	"limited_until" timestamp with time zone,
	"default_model" text,
	"priority" integer DEFAULT 100 NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"auto_renew" boolean DEFAULT false NOT NULL,
	"access_expires_at" timestamp with time zone,
	"images_today" integer DEFAULT 0 NOT NULL,
	"last_checked_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_accounts_gateway_ref_unique" UNIQUE("gateway_ref"),
	CONSTRAINT "ai_accounts_provider_chk" CHECK ("ai_accounts"."provider" in ('chatgpt','gemini')),
	CONSTRAINT "ai_accounts_status_chk" CHECK ("ai_accounts"."status" in ('active','usage_limited','auth_failed','blocked','disabled')),
	CONSTRAINT "ai_accounts_images_today_chk" CHECK ("ai_accounts"."images_today" >= 0)
);
--> statement-breakpoint
CREATE TABLE "prompt_template_revisions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"template_id" uuid NOT NULL,
	"body" text NOT NULL,
	"variations" text[] DEFAULT '{}'::text[] NOT NULL,
	"edited_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "prompt_templates" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"mode" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"body" text NOT NULL,
	"variations" text[] DEFAULT '{}'::text[] NOT NULL,
	"default_count" integer DEFAULT 4 NOT NULL,
	"default_aspect" text DEFAULT '1:1' NOT NULL,
	"provider_pref" text DEFAULT 'auto' NOT NULL,
	"preview_asset_id" uuid,
	"active" boolean DEFAULT true NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"updated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "prompt_templates_mode_chk" CHECK ("prompt_templates"."mode" in ('feedback','compose')),
	CONSTRAINT "prompt_templates_aspect_chk" CHECK ("prompt_templates"."default_aspect" in ('1:1','4:5','3:4','9:16','16:9')),
	CONSTRAINT "prompt_templates_provider_chk" CHECK ("prompt_templates"."provider_pref" in ('auto','chatgpt','gemini')),
	CONSTRAINT "prompt_templates_count_chk" CHECK ("prompt_templates"."default_count" between 1 and 20)
);
--> statement-breakpoint
CREATE TABLE "generation_batches" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"mode" text NOT NULL,
	"owner_id" text NOT NULL,
	"template_id" uuid,
	"user_note" text,
	"scene_text" text,
	"count" integer NOT NULL,
	"aspect" text DEFAULT '1:1' NOT NULL,
	"provider_pref" text DEFAULT 'auto' NOT NULL,
	"logo_preset_id" uuid,
	"source_asset_id" uuid,
	"product_asset_id" uuid,
	"product_mask_asset_id" uuid,
	"character_id" uuid,
	"status" text DEFAULT 'queued' NOT NULL,
	"done_count" integer DEFAULT 0 NOT NULL,
	"failed_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "generation_batches_mode_chk" CHECK ("generation_batches"."mode" in ('feedback','compose')),
	CONSTRAINT "generation_batches_status_chk" CHECK ("generation_batches"."status" in ('queued','running','done','partial','failed','cancelled')),
	CONSTRAINT "generation_batches_aspect_chk" CHECK ("generation_batches"."aspect" in ('1:1','4:5','3:4','9:16','16:9')),
	CONSTRAINT "generation_batches_provider_chk" CHECK ("generation_batches"."provider_pref" in ('auto','chatgpt','gemini')),
	CONSTRAINT "generation_batches_count_chk" CHECK ("generation_batches"."count" between 1 and 20),
	CONSTRAINT "generation_batches_progress_chk" CHECK ("generation_batches"."done_count" >= 0 and "generation_batches"."failed_count" >= 0 and "generation_batches"."done_count" + "generation_batches"."failed_count" <= "generation_batches"."count")
);
--> statement-breakpoint
CREATE TABLE "generation_items" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"batch_id" uuid NOT NULL,
	"idx" integer NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"variation" text,
	"prompt_final" text,
	"provider" text,
	"ai_account_id" uuid,
	"model" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"error_code" text,
	"error_message" text,
	"raw_asset_id" uuid,
	"master_asset_id" uuid,
	"output_asset_id" uuid,
	"thumb_asset_id" uuid,
	"watermark_removed" boolean,
	"watermark_tier" text,
	"exif" jsonb,
	"logo_preset_id" uuid,
	"queued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	CONSTRAINT "generation_items_status_chk" CHECK ("generation_items"."status" in ('queued','generating','processing','done','failed','cancelled')),
	CONSTRAINT "generation_items_provider_chk" CHECK ("generation_items"."provider" is null or "generation_items"."provider" in ('chatgpt','gemini')),
	CONSTRAINT "generation_items_idx_chk" CHECK ("generation_items"."idx" >= 0 and "generation_items"."idx" < 20),
	CONSTRAINT "generation_items_attempts_chk" CHECK ("generation_items"."attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "output_versions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"item_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"logo_config" jsonb,
	"output_asset_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "output_versions_kind_chk" CHECK ("output_versions"."kind" in ('plain','logo'))
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "two_factor" ADD CONSTRAINT "two_factor_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_settings" ADD CONSTRAINT "app_settings_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "system_update_requests" ADD CONSTRAINT "system_update_requests_requested_by_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assets" ADD CONSTRAINT "assets_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "characters" ADD CONSTRAINT "characters_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "characters" ADD CONSTRAINT "characters_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "logo_presets" ADD CONSTRAINT "logo_presets_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "logo_presets" ADD CONSTRAINT "logo_presets_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prompt_template_revisions" ADD CONSTRAINT "prompt_template_revisions_template_id_prompt_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."prompt_templates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prompt_template_revisions" ADD CONSTRAINT "prompt_template_revisions_edited_by_user_id_fk" FOREIGN KEY ("edited_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prompt_templates" ADD CONSTRAINT "prompt_templates_preview_asset_id_assets_id_fk" FOREIGN KEY ("preview_asset_id") REFERENCES "public"."assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prompt_templates" ADD CONSTRAINT "prompt_templates_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generation_batches" ADD CONSTRAINT "generation_batches_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generation_batches" ADD CONSTRAINT "generation_batches_template_id_prompt_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."prompt_templates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generation_batches" ADD CONSTRAINT "generation_batches_logo_preset_id_logo_presets_id_fk" FOREIGN KEY ("logo_preset_id") REFERENCES "public"."logo_presets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generation_batches" ADD CONSTRAINT "generation_batches_source_asset_id_assets_id_fk" FOREIGN KEY ("source_asset_id") REFERENCES "public"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generation_batches" ADD CONSTRAINT "generation_batches_product_asset_id_assets_id_fk" FOREIGN KEY ("product_asset_id") REFERENCES "public"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generation_batches" ADD CONSTRAINT "generation_batches_product_mask_asset_id_assets_id_fk" FOREIGN KEY ("product_mask_asset_id") REFERENCES "public"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generation_batches" ADD CONSTRAINT "generation_batches_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generation_items" ADD CONSTRAINT "generation_items_batch_id_generation_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."generation_batches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generation_items" ADD CONSTRAINT "generation_items_ai_account_id_ai_accounts_id_fk" FOREIGN KEY ("ai_account_id") REFERENCES "public"."ai_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generation_items" ADD CONSTRAINT "generation_items_raw_asset_id_assets_id_fk" FOREIGN KEY ("raw_asset_id") REFERENCES "public"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generation_items" ADD CONSTRAINT "generation_items_master_asset_id_assets_id_fk" FOREIGN KEY ("master_asset_id") REFERENCES "public"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generation_items" ADD CONSTRAINT "generation_items_output_asset_id_assets_id_fk" FOREIGN KEY ("output_asset_id") REFERENCES "public"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generation_items" ADD CONSTRAINT "generation_items_thumb_asset_id_assets_id_fk" FOREIGN KEY ("thumb_asset_id") REFERENCES "public"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generation_items" ADD CONSTRAINT "generation_items_logo_preset_id_logo_presets_id_fk" FOREIGN KEY ("logo_preset_id") REFERENCES "public"."logo_presets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "output_versions" ADD CONSTRAINT "output_versions_item_id_generation_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."generation_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "output_versions" ADD CONSTRAINT "output_versions_output_asset_id_assets_id_fk" FOREIGN KEY ("output_asset_id") REFERENCES "public"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_userId_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "session_userId_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "twoFactor_secret_idx" ON "two_factor" USING btree ("secret");--> statement-breakpoint
CREATE INDEX "twoFactor_userId_idx" ON "two_factor" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");--> statement-breakpoint
CREATE INDEX "activity_log_actor_time_idx" ON "activity_log" USING btree ("actor_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "activity_log_action_time_idx" ON "activity_log" USING btree ("action","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "activity_log_target_time_idx" ON "activity_log" USING btree ("target_type","target_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "app_settings_updated_by_idx" ON "app_settings" USING btree ("updated_by");--> statement-breakpoint
CREATE UNIQUE INDEX "system_update_requests_open_uq" ON "system_update_requests" USING btree ((true)) WHERE "system_update_requests"."status" in ('pending','running');--> statement-breakpoint
CREATE INDEX "system_update_requests_created_idx" ON "system_update_requests" USING btree ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "system_update_requests_requested_by_idx" ON "system_update_requests" USING btree ("requested_by");--> statement-breakpoint
CREATE INDEX "assets_owner_time_idx" ON "assets" USING btree ("owner_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "assets_sha256_idx" ON "assets" USING btree ("sha256");--> statement-breakpoint
CREATE INDEX "assets_deleted_idx" ON "assets" USING btree ("deleted_at") WHERE "assets"."deleted_at" is not null;--> statement-breakpoint
CREATE INDEX "characters_asset_idx" ON "characters" USING btree ("asset_id");--> statement-breakpoint
CREATE INDEX "characters_created_by_idx" ON "characters" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "characters_visible_idx" ON "characters" USING btree ("created_at" DESC NULLS LAST) WHERE "characters"."hidden" = false;--> statement-breakpoint
CREATE INDEX "logo_presets_asset_idx" ON "logo_presets" USING btree ("asset_id");--> statement-breakpoint
CREATE INDEX "logo_presets_created_by_idx" ON "logo_presets" USING btree ("created_by");--> statement-breakpoint
CREATE UNIQUE INDEX "logo_presets_default_uq" ON "logo_presets" USING btree ("is_default") WHERE "logo_presets"."is_default" = true;--> statement-breakpoint
CREATE INDEX "ai_accounts_pick_idx" ON "ai_accounts" USING btree ("provider","enabled","priority");--> statement-breakpoint
CREATE INDEX "prompt_template_revisions_template_idx" ON "prompt_template_revisions" USING btree ("template_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "prompt_template_revisions_edited_by_idx" ON "prompt_template_revisions" USING btree ("edited_by");--> statement-breakpoint
CREATE INDEX "prompt_templates_list_idx" ON "prompt_templates" USING btree ("mode","active","sort");--> statement-breakpoint
CREATE INDEX "prompt_templates_preview_idx" ON "prompt_templates" USING btree ("preview_asset_id");--> statement-breakpoint
CREATE INDEX "prompt_templates_updated_by_idx" ON "prompt_templates" USING btree ("updated_by");--> statement-breakpoint
CREATE INDEX "generation_batches_owner_time_idx" ON "generation_batches" USING btree ("owner_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "generation_batches_time_idx" ON "generation_batches" USING btree ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "generation_batches_active_idx" ON "generation_batches" USING btree ("status") WHERE "generation_batches"."status" in ('queued', 'running');--> statement-breakpoint
CREATE INDEX "generation_batches_template_idx" ON "generation_batches" USING btree ("template_id");--> statement-breakpoint
CREATE INDEX "generation_batches_logo_idx" ON "generation_batches" USING btree ("logo_preset_id");--> statement-breakpoint
CREATE INDEX "generation_batches_character_idx" ON "generation_batches" USING btree ("character_id");--> statement-breakpoint
CREATE UNIQUE INDEX "generation_items_batch_idx_uq" ON "generation_items" USING btree ("batch_id","idx");--> statement-breakpoint
CREATE INDEX "generation_items_status_idx" ON "generation_items" USING btree ("status") WHERE "generation_items"."status" in ('queued', 'generating', 'processing');--> statement-breakpoint
CREATE INDEX "generation_items_account_idx" ON "generation_items" USING btree ("ai_account_id");--> statement-breakpoint
CREATE INDEX "generation_items_output_idx" ON "generation_items" USING btree ("output_asset_id");--> statement-breakpoint
CREATE INDEX "generation_items_logo_idx" ON "generation_items" USING btree ("logo_preset_id");--> statement-breakpoint
CREATE INDEX "output_versions_item_idx" ON "output_versions" USING btree ("item_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "output_versions_asset_idx" ON "output_versions" USING btree ("output_asset_id");