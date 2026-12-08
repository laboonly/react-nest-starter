CREATE TABLE `KnowledgeEmbeddingCopy` (
  `id` VARCHAR(191) NOT NULL,
  `documentId` VARCHAR(191) NOT NULL,
  `contentHash` VARCHAR(64) NOT NULL,
  `title` VARCHAR(200) NOT NULL,
  `splitter` VARCHAR(40) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `KnowledgeEmbeddingCopy_documentId_contentHash_splitter_key` (`documentId`, `contentHash`, `splitter`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `KnowledgeEmbeddingChunk` (
  `id` VARCHAR(191) NOT NULL,
  `copyId` VARCHAR(191) NOT NULL,
  `ordinal` INTEGER NOT NULL,
  `start` INTEGER NOT NULL,
  `end` INTEGER NOT NULL,
  `heading` TEXT NOT NULL,
  `text` TEXT NOT NULL,
  UNIQUE INDEX `KnowledgeEmbeddingChunk_copyId_ordinal_key` (`copyId`, `ordinal`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `KnowledgeEmbeddingIndex` (
  `id` VARCHAR(191) NOT NULL,
  `copyId` VARCHAR(191) NOT NULL,
  `profile` VARCHAR(64) NOT NULL,
  `model` VARCHAR(200) NOT NULL,
  `status` VARCHAR(20) NOT NULL DEFAULT 'pending',
  `dimensions` INTEGER NULL,
  `vectors` JSON NULL,
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `KnowledgeEmbeddingIndex_copyId_profile_key` (`copyId`, `profile`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `KnowledgeRetrievalRun` (
  `id` VARCHAR(191) NOT NULL,
  `kind` VARCHAR(30) NOT NULL,
  `status` VARCHAR(20) NOT NULL,
  `model` VARCHAR(200) NULL,
  `profile` VARCHAR(64) NULL,
  `elapsedMs` INTEGER NOT NULL,
  `inputTokens` INTEGER NULL,
  `estimatedCost` DOUBLE NULL,
  `currency` VARCHAR(10) NULL,
  `details` JSON NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `KnowledgeEmbeddingCopy` ADD CONSTRAINT `KnowledgeEmbeddingCopy_documentId_fkey`
  FOREIGN KEY (`documentId`) REFERENCES `KnowledgeDocument`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `KnowledgeEmbeddingChunk` ADD CONSTRAINT `KnowledgeEmbeddingChunk_copyId_fkey`
  FOREIGN KEY (`copyId`) REFERENCES `KnowledgeEmbeddingCopy`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `KnowledgeEmbeddingIndex` ADD CONSTRAINT `KnowledgeEmbeddingIndex_copyId_fkey`
  FOREIGN KEY (`copyId`) REFERENCES `KnowledgeEmbeddingCopy`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
