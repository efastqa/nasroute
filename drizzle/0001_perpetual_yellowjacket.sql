CREATE TABLE `nasrouteState` (
	`id` int NOT NULL,
	`products` text NOT NULL,
	`deliveries` text NOT NULL,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `nasrouteState_id` PRIMARY KEY(`id`)
);
