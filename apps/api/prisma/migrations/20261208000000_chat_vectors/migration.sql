CREATE TABLE `KnowledgeChatVector` (
    `id` VARCHAR(191) NOT NULL,
    `profile` VARCHAR(64) NOT NULL,
    `textHash` VARCHAR(64) NOT NULL,
    `text` TEXT NOT NULL,
    `vector` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE INDEX `KnowledgeChatVector_profile_textHash_key`(`profile`, `textHash`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
