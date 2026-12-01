CREATE TABLE `completion` (
	`step_id` text PRIMARY KEY NOT NULL,
	`completed_at` integer NOT NULL,
	`created_at` integer DEFAULT (CAST(unixepoch('subsecond') * 1000 AS INTEGER)) NOT NULL
);
