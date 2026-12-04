CREATE TABLE `step_note` (
	`learner_id` text NOT NULL,
	`step_id` text NOT NULL,
	`content_markdown` text NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`learner_id`, `step_id`),
	FOREIGN KEY (`learner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`step_id`) REFERENCES `step`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `step_note_learner_id_idx` ON `step_note` (`learner_id`);--> statement-breakpoint
CREATE INDEX `step_note_step_id_idx` ON `step_note` (`step_id`);