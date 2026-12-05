ALTER TABLE `intake` ADD `generation_status` text DEFAULT 'idle' NOT NULL;--> statement-breakpoint
ALTER TABLE `intake` ADD `generation_attempts` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `intake` ADD `generation_error` text;--> statement-breakpoint
ALTER TABLE `intake` ADD `generation_started_at` integer;--> statement-breakpoint
CREATE INDEX `intake_learner_generation_idx` ON `intake` (`learner_id`,`generation_status`);