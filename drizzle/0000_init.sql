CREATE TABLE `event_exceptions` (
	`id` text PRIMARY KEY NOT NULL,
	`event_id` text NOT NULL,
	`date` text NOT NULL,
	FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `event_exceptions_unique` ON `event_exceptions` (`event_id`,`date`);--> statement-breakpoint
CREATE TABLE `events` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`subject_id` text,
	`location` text,
	`notes` text,
	`recurrence` text NOT NULL,
	`weekday` integer,
	`date` text,
	`start_minute` integer NOT NULL,
	`end_minute` integer NOT NULL,
	`week_parity` text DEFAULT 'all' NOT NULL,
	`valid_from` text,
	`valid_until` text,
	`source` text DEFAULT 'manual' NOT NULL,
	`external_id` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`subject_id`) REFERENCES `subjects`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `events_user_idx` ON `events` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `events_external_idx` ON `events` (`user_id`,`source`,`external_id`);--> statement-breakpoint
CREATE TABLE `plan_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`unplaced` text NOT NULL,
	`session_count` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `preferences` (
	`user_id` text PRIMARY KEY NOT NULL,
	`availability` text NOT NULL,
	`daily_target_weekday` integer DEFAULT 90 NOT NULL,
	`daily_target_weekend` integer DEFAULT 120 NOT NULL,
	`daily_max_minutes` integer DEFAULT 180 NOT NULL,
	`session_minutes` integer DEFAULT 45 NOT NULL,
	`min_session_minutes` integer DEFAULT 20 NOT NULL,
	`break_minutes` integer DEFAULT 10 NOT NULL,
	`buffer_minutes` integer DEFAULT 15 NOT NULL,
	`preferred_period` text DEFAULT 'early' NOT NULL,
	`rest_days` text NOT NULL,
	`horizon_days` integer DEFAULT 14 NOT NULL,
	`auto_replan` integer DEFAULT true NOT NULL,
	`week_a_reference` text NOT NULL,
	`timezone` text DEFAULT 'Europe/Paris' NOT NULL,
	`calendar_start_hour` integer DEFAULT 7 NOT NULL,
	`calendar_end_hour` integer DEFAULT 22 NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `school_connections` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`provider` text NOT NULL,
	`status` text NOT NULL,
	`encrypted_token` text,
	`last_sync_at` text,
	`last_error` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `subjects` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`color` text NOT NULL,
	`weight` integer DEFAULT 1 NOT NULL,
	`weekly_goal_minutes` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `subjects_user_idx` ON `subjects` (`user_id`);--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`subject_id` text,
	`title` text NOT NULL,
	`kind` text DEFAULT 'devoir' NOT NULL,
	`work_type` text DEFAULT 'exercices' NOT NULL,
	`due_date` text,
	`estimated_minutes` integer DEFAULT 30 NOT NULL,
	`priority` integer DEFAULT 2 NOT NULL,
	`notes` text,
	`status` text DEFAULT 'todo' NOT NULL,
	`completed_at` text,
	`source` text DEFAULT 'manual' NOT NULL,
	`external_id` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`subject_id`) REFERENCES `subjects`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `tasks_user_status_idx` ON `tasks` (`user_id`,`status`);--> statement-breakpoint
CREATE UNIQUE INDEX `tasks_external_idx` ON `tasks` (`user_id`,`source`,`external_id`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text DEFAULT '' NOT NULL,
	`level` text,
	`onboarded_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `work_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`task_id` text,
	`subject_id` text,
	`kind` text DEFAULT 'task' NOT NULL,
	`label` text DEFAULT '' NOT NULL,
	`date` text NOT NULL,
	`start_minute` integer NOT NULL,
	`end_minute` integer NOT NULL,
	`status` text DEFAULT 'planned' NOT NULL,
	`locked` integer DEFAULT false NOT NULL,
	`origin` text DEFAULT 'auto' NOT NULL,
	`actual_minutes` integer,
	`plan_run_id` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`subject_id`) REFERENCES `subjects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`plan_run_id`) REFERENCES `plan_runs`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `work_sessions_user_date_idx` ON `work_sessions` (`user_id`,`date`);