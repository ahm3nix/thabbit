--- Hand-written first: drizzle-kit generates schema, not intent.
--- A category has one name now. Where the Latin one is blank — which a restored
--- backup can carry even though the editor never let you save one — the Arabic
--- name is the only name that row has, so it becomes *the* name rather than
--- going over the side with the column.
UPDATE `categories` SET `name` = `name_ar`
  WHERE trim(`name`) = '' AND `name_ar` IS NOT NULL AND trim(`name_ar`) <> '';--> statement-breakpoint
ALTER TABLE `categories` DROP COLUMN `name_ar`;
