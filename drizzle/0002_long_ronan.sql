CREATE TABLE `nasrouteSessions` (
	`id` varchar(128) NOT NULL,
	`userId` int NOT NULL,
	`expiresAt` timestamp NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `nasrouteSessions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `nasrouteUsers` (
	`id` int AUTO_INCREMENT NOT NULL,
	`username` varchar(64) NOT NULL,
	`passwordHash` varchar(255) NOT NULL,
	`role` enum('admin','driver') NOT NULL DEFAULT 'driver',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `nasrouteUsers_id` PRIMARY KEY(`id`),
	CONSTRAINT `nasrouteUsers_username_unique` UNIQUE(`username`)
);
--> statement-breakpoint
ALTER TABLE `users` MODIFY COLUMN `role` enum('user','admin','driver') NOT NULL DEFAULT 'user';