CREATE TABLE IF NOT EXISTS budget_preview (
 owner TEXT PRIMARY KEY NOT NULL, preview TEXT NOT NULL, expires INTEGER NOT NULL,
 month TEXT NOT NULL, scope TEXT NOT NULL, category TEXT COLLATE NOCASE NOT NULL,
 cents INTEGER NOT NULL, previous INTEGER
);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS invalidate_preview_insert AFTER INSERT ON budgets BEGIN
 DELETE FROM budget_preview WHERE owner=NEW.owner AND scope=NEW.scope AND month=NEW.month AND category=NEW.category;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS invalidate_preview_update AFTER UPDATE ON budgets BEGIN
 DELETE FROM budget_preview WHERE owner=OLD.owner AND scope=OLD.scope AND month=OLD.month AND category=OLD.category;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS invalidate_preview_delete AFTER DELETE ON budgets BEGIN
 DELETE FROM budget_preview WHERE owner=OLD.owner AND scope=OLD.scope AND month=OLD.month AND category=OLD.category;
END;
