CREATE TABLE `KnowledgeDocument` (
    `id` VARCHAR(191) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `content` LONGTEXT NOT NULL,
    `category` VARCHAR(40) NOT NULL,
    `tags` JSON NOT NULL,
    `source` VARCHAR(255) NULL,
    `sourceKey` VARCHAR(100) NULL,
    `sourceHash` VARCHAR(64) NULL,
    `evidence` VARCHAR(255) NOT NULL,
    `favorite` BOOLEAN NOT NULL DEFAULT false,
    `reviewedAt` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    UNIQUE INDEX `KnowledgeDocument_sourceKey_key`(`sourceKey`),
    INDEX `KnowledgeDocument_category_updatedAt_idx`(`category`, `updatedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
