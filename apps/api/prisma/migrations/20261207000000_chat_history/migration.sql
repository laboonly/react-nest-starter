CREATE TABLE `ChatSession` (
  `id` VARCHAR(36) NOT NULL,
  `title` VARCHAR(100) NOT NULL,
  `version` INTEGER NOT NULL DEFAULT 0,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `ChatRecord` (
  `id` VARCHAR(36) NOT NULL,
  `sessionId` VARCHAR(36) NOT NULL,
  `ordinal` INTEGER NOT NULL,
  `payload` JSON NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE INDEX `ChatRecord_sessionId_ordinal_key` (`sessionId`, `ordinal`),
  CONSTRAINT `ChatRecord_sessionId_fkey` FOREIGN KEY (`sessionId`) REFERENCES `ChatSession` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
