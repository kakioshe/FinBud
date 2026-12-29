CREATE TABLE IF NOT EXISTS pantry_edits (
 owner TEXT NOT NULL, scope TEXT NOT NULL CHECK(scope IN ('personal','shared')),
 proposal TEXT NOT NULL, expires INTEGER NOT NULL, name TEXT NOT NULL, unit TEXT NOT NULL,
 prior INTEGER, target INTEGER NOT NULL CHECK(target BETWEEN 0 AND 999999),
 consumed INTEGER NOT NULL DEFAULT 0 CHECK(consumed IN (0,1)),
 PRIMARY KEY(owner,scope)
);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS apply_pantry_edit AFTER UPDATE OF consumed ON pantry_edits
WHEN OLD.consumed=0 AND NEW.consumed=1 BEGIN
 DELETE FROM pantry WHERE OLD.target=0 AND owner=OLD.owner AND scope=OLD.scope AND name=OLD.name AND unit=OLD.unit;
 INSERT INTO pantry(owner,scope,name,unit,quantity)
 SELECT OLD.owner,OLD.scope,OLD.name,OLD.unit,OLD.target WHERE OLD.target>0
 ON CONFLICT(owner,scope,name,unit) DO UPDATE SET quantity=excluded.quantity;
END;
