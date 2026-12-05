CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_usage_event" (
	"id" text PRIMARY KEY NOT NULL,
	"learner_id" text NOT NULL,
	"operation" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chapter" (
	"id" text PRIMARY KEY NOT NULL,
	"path_id" text NOT NULL,
	"order_index" integer NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"summary_markdown" text,
	"summary_generated_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "completion" (
	"learner_id" text NOT NULL,
	"step_id" text NOT NULL,
	"method" text DEFAULT 'manual' NOT NULL,
	"completed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "completion_learner_id_step_id_pk" PRIMARY KEY("learner_id","step_id")
);
--> statement-breakpoint
CREATE TABLE "intake" (
	"id" text PRIMARY KEY NOT NULL,
	"learner_id" text NOT NULL,
	"topic" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'in_progress' NOT NULL,
	"draft_path_json" text,
	"generation_status" text DEFAULT 'idle' NOT NULL,
	"generation_attempts" integer DEFAULT 0 NOT NULL,
	"generation_error" text,
	"generation_started_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "intake_message" (
	"id" text PRIMARY KEY NOT NULL,
	"intake_id" text NOT NULL,
	"role" text NOT NULL,
	"content" text NOT NULL,
	"order_index" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "path" (
	"id" text PRIMARY KEY NOT NULL,
	"learner_id" text NOT NULL,
	"intake_id" text,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "quiz_attempt" (
	"id" text PRIMARY KEY NOT NULL,
	"quiz_id" text NOT NULL,
	"step_id" text NOT NULL,
	"learner_id" text NOT NULL,
	"answers_json" text NOT NULL,
	"score_percent" integer NOT NULL,
	"passed" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "resource" (
	"id" text PRIMARY KEY NOT NULL,
	"step_id" text NOT NULL,
	"order_index" integer NOT NULL,
	"title" text NOT NULL,
	"url" text NOT NULL,
	"kind" text DEFAULT 'article' NOT NULL,
	"og_image_url" text
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "step" (
	"id" text PRIMARY KEY NOT NULL,
	"chapter_id" text NOT NULL,
	"order_index" integer NOT NULL,
	"title" text NOT NULL,
	"study_brief_markdown" text DEFAULT '' NOT NULL,
	"xp" integer NOT NULL,
	"completion_mode" text DEFAULT 'quiz' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "step_note" (
	"learner_id" text NOT NULL,
	"step_id" text NOT NULL,
	"content_markdown" text NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "step_note_learner_id_step_id_pk" PRIMARY KEY("learner_id","step_id")
);
--> statement-breakpoint
CREATE TABLE "step_quiz" (
	"id" text PRIMARY KEY NOT NULL,
	"step_id" text NOT NULL,
	"learner_id" text NOT NULL,
	"version" integer NOT NULL,
	"questions_json" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"timezone" text DEFAULT 'UTC' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_usage_event" ADD CONSTRAINT "ai_usage_event_learner_id_user_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter" ADD CONSTRAINT "chapter_path_id_path_id_fk" FOREIGN KEY ("path_id") REFERENCES "public"."path"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "completion" ADD CONSTRAINT "completion_learner_id_user_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "completion" ADD CONSTRAINT "completion_step_id_step_id_fk" FOREIGN KEY ("step_id") REFERENCES "public"."step"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intake" ADD CONSTRAINT "intake_learner_id_user_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intake_message" ADD CONSTRAINT "intake_message_intake_id_intake_id_fk" FOREIGN KEY ("intake_id") REFERENCES "public"."intake"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "path" ADD CONSTRAINT "path_learner_id_user_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "path" ADD CONSTRAINT "path_intake_id_intake_id_fk" FOREIGN KEY ("intake_id") REFERENCES "public"."intake"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_attempt" ADD CONSTRAINT "quiz_attempt_quiz_id_step_quiz_id_fk" FOREIGN KEY ("quiz_id") REFERENCES "public"."step_quiz"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_attempt" ADD CONSTRAINT "quiz_attempt_step_id_step_id_fk" FOREIGN KEY ("step_id") REFERENCES "public"."step"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_attempt" ADD CONSTRAINT "quiz_attempt_learner_id_user_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resource" ADD CONSTRAINT "resource_step_id_step_id_fk" FOREIGN KEY ("step_id") REFERENCES "public"."step"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "step" ADD CONSTRAINT "step_chapter_id_chapter_id_fk" FOREIGN KEY ("chapter_id") REFERENCES "public"."chapter"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "step_note" ADD CONSTRAINT "step_note_learner_id_user_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "step_note" ADD CONSTRAINT "step_note_step_id_step_id_fk" FOREIGN KEY ("step_id") REFERENCES "public"."step"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "step_quiz" ADD CONSTRAINT "step_quiz_step_id_step_id_fk" FOREIGN KEY ("step_id") REFERENCES "public"."step"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "step_quiz" ADD CONSTRAINT "step_quiz_learner_id_user_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_user_id_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "ai_usage_event_learner_op_created_idx" ON "ai_usage_event" USING btree ("learner_id","operation","created_at");--> statement-breakpoint
CREATE INDEX "chapter_path_order_idx" ON "chapter" USING btree ("path_id","order_index");--> statement-breakpoint
CREATE INDEX "completion_learner_id_idx" ON "completion" USING btree ("learner_id");--> statement-breakpoint
CREATE INDEX "completion_step_id_idx" ON "completion" USING btree ("step_id");--> statement-breakpoint
CREATE INDEX "intake_learner_id_idx" ON "intake" USING btree ("learner_id");--> statement-breakpoint
CREATE INDEX "intake_learner_status_idx" ON "intake" USING btree ("learner_id","status");--> statement-breakpoint
CREATE INDEX "intake_learner_generation_idx" ON "intake" USING btree ("learner_id","generation_status");--> statement-breakpoint
CREATE INDEX "intake_message_intake_order_idx" ON "intake_message" USING btree ("intake_id","order_index");--> statement-breakpoint
CREATE INDEX "path_learner_id_idx" ON "path" USING btree ("learner_id");--> statement-breakpoint
CREATE INDEX "path_learner_status_idx" ON "path" USING btree ("learner_id","status");--> statement-breakpoint
CREATE INDEX "path_intake_id_idx" ON "path" USING btree ("intake_id");--> statement-breakpoint
CREATE UNIQUE INDEX "path_intake_id_unique_idx" ON "path" USING btree ("intake_id") WHERE "path"."intake_id" is not null;--> statement-breakpoint
CREATE INDEX "quiz_attempt_learner_step_created_idx" ON "quiz_attempt" USING btree ("learner_id","step_id","created_at");--> statement-breakpoint
CREATE INDEX "quiz_attempt_quiz_id_idx" ON "quiz_attempt" USING btree ("quiz_id");--> statement-breakpoint
CREATE INDEX "resource_step_order_idx" ON "resource" USING btree ("step_id","order_index");--> statement-breakpoint
CREATE INDEX "session_user_id_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "step_chapter_order_idx" ON "step" USING btree ("chapter_id","order_index");--> statement-breakpoint
CREATE INDEX "step_note_learner_id_idx" ON "step_note" USING btree ("learner_id");--> statement-breakpoint
CREATE INDEX "step_note_step_id_idx" ON "step_note" USING btree ("step_id");--> statement-breakpoint
CREATE UNIQUE INDEX "step_quiz_learner_step_version_uidx" ON "step_quiz" USING btree ("learner_id","step_id","version");--> statement-breakpoint
CREATE INDEX "step_quiz_learner_step_idx" ON "step_quiz" USING btree ("learner_id","step_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");