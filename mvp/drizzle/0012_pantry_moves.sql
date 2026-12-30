CREATE TABLE IF NOT EXISTS pantry_moves (
 owner TEXT NOT NULL, scope TEXT NOT NULL CHECK(scope IN ('personal','shared')),
 item TEXT NOT NULL, snapshot TEXT NOT NULL, name TEXT NOT NULL, unit TEXT NOT NULL,
 quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 999999),
 movedAt INTEGER NOT NULL, PRIMARY KEY(owner,scope,item)
);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS move_checked_item AFTER INSERT ON pantry_moves BEGIN
 INSERT INTO pantry(owner,scope,name,unit,quantity)
 VALUES(NEW.owner,NEW.scope,NEW.name,NEW.unit,NEW.quantity)
 ON CONFLICT(owner,scope,name,unit) DO UPDATE SET quantity=quantity+excluded.quantity;
 DELETE FROM groceries WHERE owner=NEW.owner AND scope=NEW.scope AND id=NEW.item AND done=1;
 SELECT CASE WHEN changes()!=1 THEN RAISE(ABORT,'Purchase changed') END;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS prevent_purchase_replay BEFORE INSERT ON groceries
WHEN EXISTS(SELECT 1 FROM pantry_moves WHERE owner=NEW.owner AND scope=NEW.scope AND item=NEW.id)
BEGIN SELECT RAISE(IGNORE); END;
