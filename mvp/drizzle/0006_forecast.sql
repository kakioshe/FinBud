CREATE TABLE forecast_entries (
 owner TEXT NOT NULL, scope TEXT NOT NULL CHECK(scope IN ('personal','shared')),
 month TEXT NOT NULL, id TEXT NOT NULL, label TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('income','regular','irregular','saving')),
 cents INTEGER NOT NULL CHECK(typeof(cents)='integer' AND cents BETWEEN 1 AND 9999999999),
 PRIMARY KEY(owner,scope,month,id)
);
