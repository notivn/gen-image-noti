ALTER TABLE "prompt_templates" DROP CONSTRAINT "prompt_templates_provider_chk";--> statement-breakpoint
ALTER TABLE "generation_batches" DROP CONSTRAINT "generation_batches_provider_chk";--> statement-breakpoint
ALTER TABLE "prompt_templates" ADD CONSTRAINT "prompt_templates_provider_chk" CHECK ("prompt_templates"."provider_pref" in ('auto','random','chatgpt','gemini'));--> statement-breakpoint
ALTER TABLE "generation_batches" ADD CONSTRAINT "generation_batches_provider_chk" CHECK ("generation_batches"."provider_pref" in ('auto','random','chatgpt','gemini'));