CREATE TABLE `quiz_attempt` (
	`id` text PRIMARY KEY NOT NULL,
	`quiz_id` text NOT NULL,
	`step_id` text NOT NULL,
	`learner_id` text NOT NULL,
	`answers_json` text NOT NULL,
	`score_percent` integer NOT NULL,
	`passed` integer NOT NULL,
	`created_at` integer DEFAULT (CAST(unixepoch('subsecond') * 1000 AS INTEGER)) NOT NULL,
	FOREIGN KEY (`quiz_id`) REFERENCES `step_quiz`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`step_id`) REFERENCES `step`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`learner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `quiz_attempt_learner_step_created_idx` ON `quiz_attempt` (`learner_id`,`step_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `quiz_attempt_quiz_id_idx` ON `quiz_attempt` (`quiz_id`);--> statement-breakpoint
CREATE TABLE `step_quiz` (
	`id` text PRIMARY KEY NOT NULL,
	`step_id` text NOT NULL,
	`learner_id` text NOT NULL,
	`version` integer NOT NULL,
	`questions_json` text NOT NULL,
	`created_at` integer DEFAULT (CAST(unixepoch('subsecond') * 1000 AS INTEGER)) NOT NULL,
	FOREIGN KEY (`step_id`) REFERENCES `step`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`learner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `step_quiz_learner_step_version_uidx` ON `step_quiz` (`learner_id`,`step_id`,`version`);--> statement-breakpoint
CREATE INDEX `step_quiz_learner_step_idx` ON `step_quiz` (`learner_id`,`step_id`);