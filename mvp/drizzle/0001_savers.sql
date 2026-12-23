CREATE TABLE saver_metadata (
 owner TEXT NOT NULL, id TEXT NOT NULL, accountId TEXT, ownership TEXT NOT NULL,
 saverType TEXT NOT NULL, name TEXT NOT NULL, goalAmount INTEGER, goalDate TEXT,
 autoTransferEnabled INTEGER, autoTransferPaused INTEGER, asOf TEXT NOT NULL,
 PRIMARY KEY(owner,id), UNIQUE(owner,accountId)
);
