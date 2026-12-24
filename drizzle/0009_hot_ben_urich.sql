ALTER TABLE `categories` ADD `daily_goal_from` text;--> statement-breakpoint
--
-- Hand-added below this line.
--
-- A target that was already set has no start date, because until now there was
-- nothing to store one in. The app measures "behind" from this day forward, so
-- the only honest value is the day the column arrived: nobody can owe pages for
-- a stretch the app was not counting. `date('now','localtime')` and not
-- `date('now')` — every other day in this database is a local calendar day, and
-- a UTC one would be tomorrow for half the world's evening.
--
UPDATE `categories` SET `daily_goal_from` = date('now','localtime') WHERE `daily_goal` > 0;
