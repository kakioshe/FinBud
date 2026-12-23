CREATE TABLE groceries (
 owner TEXT NOT NULL, scope TEXT NOT NULL CHECK(scope IN ('personal','shared')), id TEXT NOT NULL,
 name TEXT NOT NULL, quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 999999),
 unit TEXT NOT NULL, price INTEGER CHECK(price BETWEEN 0 AND 9999999),
 store TEXT NOT NULL, source TEXT NOT NULL, pricedOn TEXT NOT NULL,
 done INTEGER NOT NULL DEFAULT 0 CHECK(done IN (0,1)),
 PRIMARY KEY(owner,scope,id)
);
