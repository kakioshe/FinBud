CREATE TABLE upcoming_snapshots (
 owner TEXT NOT NULL, accountId TEXT NOT NULL, asOf TEXT NOT NULL, payload TEXT NOT NULL,
 PRIMARY KEY(owner,accountId)
);
