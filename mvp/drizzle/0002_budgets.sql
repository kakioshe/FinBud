CREATE TABLE budgets (
 owner TEXT NOT NULL, month TEXT NOT NULL, scope TEXT NOT NULL CHECK(scope IN ('JOINT','INDIVIDUAL')),
 category TEXT COLLATE NOCASE NOT NULL, cents INTEGER NOT NULL CHECK(typeof(cents)='integer' AND cents BETWEEN 1 AND 9999999999),
 PRIMARY KEY(owner,month,scope,category)
);
