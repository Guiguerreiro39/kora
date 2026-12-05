CREATE TABLE `chapter` (
	`id` text PRIMARY KEY NOT NULL,
	`path_id` text NOT NULL,
	`order_index` integer NOT NULL,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`path_id`) REFERENCES `path`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `chapter_path_order_idx` ON `chapter` (`path_id`,`order_index`);--> statement-breakpoint
CREATE TABLE `path` (
	`id` text PRIMARY KEY NOT NULL,
	`learner_id` text NOT NULL,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` integer DEFAULT (CAST(unixepoch('subsecond') * 1000 AS INTEGER)) NOT NULL,
	`updated_at` integer DEFAULT (CAST(unixepoch('subsecond') * 1000 AS INTEGER)) NOT NULL,
	FOREIGN KEY (`learner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `path_learner_id_idx` ON `path` (`learner_id`);--> statement-breakpoint
CREATE INDEX `path_learner_status_idx` ON `path` (`learner_id`,`status`);--> statement-breakpoint
CREATE TABLE `resource` (
	`id` text PRIMARY KEY NOT NULL,
	`step_id` text NOT NULL,
	`order_index` integer NOT NULL,
	`title` text NOT NULL,
	`url` text NOT NULL,
	`kind` text DEFAULT 'article' NOT NULL,
	FOREIGN KEY (`step_id`) REFERENCES `step`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `resource_step_order_idx` ON `resource` (`step_id`,`order_index`);--> statement-breakpoint
CREATE TABLE `step` (
	`id` text PRIMARY KEY NOT NULL,
	`chapter_id` text NOT NULL,
	`order_index` integer NOT NULL,
	`title` text NOT NULL,
	`study_brief_markdown` text DEFAULT '' NOT NULL,
	`xp` integer NOT NULL,
	`completion_mode` text DEFAULT 'quiz' NOT NULL,
	FOREIGN KEY (`chapter_id`) REFERENCES `chapter`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `step_chapter_order_idx` ON `step` (`chapter_id`,`order_index`);--> statement-breakpoint
DROP TABLE `completion`;--> statement-breakpoint
CREATE TABLE `completion` (
	`learner_id` text NOT NULL,
	`step_id` text NOT NULL,
	`method` text DEFAULT 'manual' NOT NULL,
	`completed_at` integer NOT NULL,
	PRIMARY KEY(`learner_id`, `step_id`),
	FOREIGN KEY (`learner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`step_id`) REFERENCES `step`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `completion_learner_id_idx` ON `completion` (`learner_id`);--> statement-breakpoint
CREATE INDEX `completion_step_id_idx` ON `completion` (`step_id`);