CREATE TABLE `recovery_code_states` (
	`userId` text PRIMARY KEY NOT NULL,
	`attemptWindowStartedAt` integer NOT NULL,
	`attemptCount` integer NOT NULL,
	`lastUsedAt` integer
);
--> statement-breakpoint
CREATE TABLE `recovery_codes` (
	`codeId` text PRIMARY KEY NOT NULL,
	`userId` text NOT NULL,
	`codeHash` text NOT NULL,
	`createdAt` integer NOT NULL,
	`usedAt` integer,
	`confirmedAt` integer,
	FOREIGN KEY (`userId`) REFERENCES `users`(`userId`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `recovery_codes_user_id_code_hash_unique` ON `recovery_codes` (`userId`,`codeHash`);--> statement-breakpoint
CREATE TABLE `recovery_registration_grants` (
	`sessionId` text PRIMARY KEY NOT NULL,
	`userId` text NOT NULL,
	`expiresAt` integer NOT NULL
);
