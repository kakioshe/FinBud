CREATE TABLE IF NOT EXISTS grocery_edits (
 owner TEXT NOT NULL, scope TEXT NOT NULL CHECK(scope IN ('personal','shared')),
 proposal TEXT NOT NULL, item TEXT NOT NULL, expires INTEGER NOT NULL,
 snapshot TEXT NOT NULL, changeset TEXT NOT NULL, consumed INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(owner,scope)
);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS apply_grocery_edit AFTER UPDATE OF consumed ON grocery_edits
WHEN OLD.consumed=0 AND NEW.consumed=1 BEGIN
 UPDATE groceries SET quantity=json_extract(OLD.changeset,'$.quantityMilli'),
 price=json_extract(OLD.changeset,'$.estimatedUnitCents'),
 store=coalesce(json_extract(OLD.changeset,'$.store'),''),
 source=coalesce(json_extract(OLD.changeset,'$.source'),''),
 pricedOn=coalesce(json_extract(OLD.changeset,'$.pricedOn'),''),
 done=json_extract(OLD.changeset,'$.purchased'),generated=0
 WHERE owner=OLD.owner AND scope=OLD.scope AND id=OLD.item;
 SELECT CASE WHEN changes()!=1 THEN RAISE(ABORT,'Stale grocery edit') END;
END;
