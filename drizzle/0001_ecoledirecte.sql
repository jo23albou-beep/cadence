ALTER TABLE `school_connections` ADD `account_label` text;--> statement-breakpoint
CREATE UNIQUE INDEX `school_connections_provider_idx` ON `school_connections` (`user_id`,`provider`);