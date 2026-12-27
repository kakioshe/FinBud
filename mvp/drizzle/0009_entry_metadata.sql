CREATE TABLE IF NOT EXISTS entry_metadata (
 owner TEXT NOT NULL, id TEXT NOT NULL,
 categoryId TEXT, parentCategoryId TEXT,
 tags TEXT CHECK(tags IS NULL OR json_type(tags)='array'),
 isCategorizable INTEGER CHECK(isCategorizable IN (0,1)),
 PRIMARY KEY(owner,id)
);
