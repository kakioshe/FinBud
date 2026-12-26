CREATE TABLE IF NOT EXISTS recipe_proposals (
 owner TEXT NOT NULL, scope TEXT NOT NULL CHECK(scope IN ('personal','shared')),
 proposal TEXT NOT NULL, expires INTEGER NOT NULL, snapshot TEXT NOT NULL,
 additions TEXT NOT NULL, consumed INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(owner,scope)
);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS apply_recipe_proposal AFTER UPDATE OF consumed ON recipe_proposals
WHEN OLD.consumed=0 AND NEW.consumed=1 BEGIN
 INSERT INTO groceries(owner,scope,id,name,quantity,unit,store,source,pricedOn)
 SELECT NEW.owner,NEW.scope,NEW.proposal||'_'||j.key,json_extract(j.value,'$.name'),
 json_extract(j.value,'$.quantity'),json_extract(j.value,'$.unit'),'','',''
 FROM json_each(OLD.additions) j;
END;
