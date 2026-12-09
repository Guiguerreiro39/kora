CREATE TABLE "step_tutor_message" (
	"id" text PRIMARY KEY NOT NULL,
	"learner_id" text NOT NULL,
	"step_id" text NOT NULL,
	"role" text NOT NULL,
	"content" text NOT NULL,
	"order_index" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "step" ADD COLUMN "study_guide_markdown" text;--> statement-breakpoint
ALTER TABLE "step" ADD COLUMN "study_guide_generated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "step_tutor_message" ADD CONSTRAINT "step_tutor_message_learner_id_user_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "step_tutor_message" ADD CONSTRAINT "step_tutor_message_step_id_step_id_fk" FOREIGN KEY ("step_id") REFERENCES "public"."step"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "step_tutor_message_learner_step_order_idx" ON "step_tutor_message" USING btree ("learner_id","step_id","order_index");--> statement-breakpoint
CREATE INDEX "step_tutor_message_step_id_idx" ON "step_tutor_message" USING btree ("step_id");