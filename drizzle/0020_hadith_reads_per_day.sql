DROP INDEX `hadith_reads_unique_idx`;--> statement-breakpoint
CREATE UNIQUE INDEX `hadith_reads_unique_idx` ON `hadith_reads` (`category_id`,`book`,`ord`,`date`);