CREATE TABLE "batch_folders" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"name" text NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "batch_folders_name_chk" CHECK (char_length("batch_folders"."name") between 1 and 60)
);
--> statement-breakpoint
CREATE TABLE "batch_tags" (
	"batch_id" uuid NOT NULL,
	"tag" text NOT NULL,
	CONSTRAINT "batch_tags_batch_id_tag_pk" PRIMARY KEY("batch_id","tag"),
	CONSTRAINT "batch_tags_tag_chk" CHECK (char_length("batch_tags"."tag") between 1 and 30)
);
--> statement-breakpoint
ALTER TABLE "generation_batches" ADD COLUMN "name" text;--> statement-breakpoint
ALTER TABLE "generation_batches" ADD COLUMN "folder_id" uuid;--> statement-breakpoint
ALTER TABLE "batch_folders" ADD CONSTRAINT "batch_folders_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "batch_tags" ADD CONSTRAINT "batch_tags_batch_id_generation_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."generation_batches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "batch_folders_name_uq" ON "batch_folders" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "batch_folders_created_by_idx" ON "batch_folders" USING btree ("created_by");--> statement-breakpoint
CREATE UNIQUE INDEX "batch_tags_batch_lower_uq" ON "batch_tags" USING btree ("batch_id",lower("tag"));--> statement-breakpoint
CREATE INDEX "batch_tags_lower_idx" ON "batch_tags" USING btree (lower("tag"));--> statement-breakpoint
ALTER TABLE "generation_batches" ADD CONSTRAINT "generation_batches_folder_id_batch_folders_id_fk" FOREIGN KEY ("folder_id") REFERENCES "public"."batch_folders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "generation_batches_folder_idx" ON "generation_batches" USING btree ("folder_id");--> statement-breakpoint
ALTER TABLE "generation_batches" ADD CONSTRAINT "generation_batches_name_chk" CHECK ("generation_batches"."name" is null or char_length("generation_batches"."name") between 1 and 120);