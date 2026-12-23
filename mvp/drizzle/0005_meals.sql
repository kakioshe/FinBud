ALTER TABLE groceries ADD COLUMN generated INTEGER NOT NULL DEFAULT 0;
CREATE TABLE meals (
 owner TEXT NOT NULL, scope TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL,
 day TEXT NOT NULL, servings INTEGER NOT NULL, ingredients TEXT NOT NULL,
 selected INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(owner,scope,id)
);
CREATE TABLE pantry (
 owner TEXT NOT NULL, scope TEXT NOT NULL, name TEXT NOT NULL, unit TEXT NOT NULL,
 quantity INTEGER NOT NULL, PRIMARY KEY(owner,scope,name,unit)
);
CREATE UNIQUE INDEX one_open_need ON groceries(owner,scope,name,unit) WHERE generated=1 AND done=0;
