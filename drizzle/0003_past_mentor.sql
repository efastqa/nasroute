ALTER TABLE `nasrouteState` ADD `masterItems` text NULL;
--> statement-breakpoint
UPDATE `nasrouteState` SET `masterItems` = '[]' WHERE `masterItems` IS NULL;
--> statement-breakpoint
ALTER TABLE `nasrouteState` MODIFY COLUMN `masterItems` text NOT NULL;
