CREATE TABLE `ai_usage_event` (
	`id` text PRIMARY KEY NOT NULL,
	`learner_id` text NOT NULL,
	`operation` text NOT NULL,
	`created_at` integer DEFAULT (CAST(unixepoch('subsecond') * 1000 AS INTEGER)) NOT NULL,
	FOREIGN KEY (`learner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ai_usage_event_learner_op_created_idx` ON `ai_usage_event` (`learner_id`,`operation`,`created_at`);--> statement-breakpoint
CREATE TABLE `intake` (
	`id` text PRIMARY KEY NOT NULL,
	`learner_id` text NOT NULL,
	`topic` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'in_progress' NOT NULL,
	`draft_path_json` text,
	`created_at` integer DEFAULT (CAST(unixepoch('subsecond') * 1000 AS INTEGER)) NOT NULL,
	`updated_at` integer DEFAULT (CAST(unixepoch('subsecond') * 1000 AS INTEGER)) NOT NULL,
	FOREIGN KEY (`learner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `intake_learner_id_idx` ON `intake` (`learner_id`);--> statement-breakpoint
CREATE INDEX `intake_learner_status_idx` ON `intake` (`learner_id`,`status`);--> statement-breakpoint
CREATE TABLE `intake_message` (
	`id` text PRIMARY KEY NOT NULL,
	`intake_id` text NOT NULL,
	`role` text NOT NULL,
	`content` text NOT NULL,
	`order_index` integer NOT NULL,
	`created_at` integer DEFAULT (CAST(unixepoch('subsecond') * 1000 AS INTEGER)) NOT NULL,
	FOREIGN KEY (`intake_id`) REFERENCES `intake`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `intake_message_intake_order_idx` ON `intake_message` (`intake_id`,`order_index`);--> statement-breakpoint
ALTER TABLE `path` ADD `intake_id` text REFERENCES intake(id);--> statement-breakpoint
CREATE INDEX `path_intake_id_idx` ON `path` (`intake_id`);