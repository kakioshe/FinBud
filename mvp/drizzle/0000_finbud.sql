CREATE TABLE accounts(owner TEXT NOT NULL,id TEXT NOT NULL,ownership TEXT NOT NULL,type TEXT NOT NULL,name TEXT NOT NULL,balance INTEGER NOT NULL,currency TEXT NOT NULL,asOf TEXT NOT NULL,PRIMARY KEY(owner,id));
--> statement-breakpoint
CREATE TABLE entries(owner TEXT NOT NULL,id TEXT NOT NULL,accountId TEXT NOT NULL,amount INTEGER NOT NULL,currency TEXT NOT NULL,status TEXT NOT NULL,description TEXT NOT NULL,category TEXT,createdAt TEXT NOT NULL,settledAt TEXT,transferAccountId TEXT,asOf TEXT NOT NULL,PRIMARY KEY(owner,id),FOREIGN KEY(owner,accountId) REFERENCES accounts(owner,id));
