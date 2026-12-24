-- Lines revealed on a page already logged this round were written as a credit
-- as well, so the page counted twice: once whole, again as its lines. That is
-- what had Tracking say "46 pages 6 lines" and "6 pages ahead" (2026-09-30).
-- recordLinesRecited no longer writes them; this drops the ones already there.
DELETE FROM `page_credit`
WHERE EXISTS (
  SELECT 1 FROM `reviews` r
  JOIN `categories` c ON c.`id` = r.`category_id`
  WHERE r.`category_id` = `page_credit`.`category_id`
    AND r.`page` = `page_credit`.`page`
    AND r.`id` > c.`round_from`
);
