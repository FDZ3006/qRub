-- Disposable lab schema only. Never apply this file to a hosted database.
CREATE TABLE roots (
  owner TEXT PRIMARY KEY REFERENCES accounts(owner) ON DELETE CASCADE,
  epoch TEXT NOT NULL, seq INTEGER NOT NULL, floor INTEGER NOT NULL DEFAULT 0,
  titles INTEGER NOT NULL CHECK(titles BETWEEN 0 AND 5000),
  history INTEGER NOT NULL CHECK(history BETWEEN 0 AND 30000),
  preferences TEXT NOT NULL, extra TEXT NOT NULL, base_revision INTEGER NOT NULL
) WITHOUT ROWID;

-- One concurrency boundary per series. A tombstone keeps only keys and clocks.
CREATE TABLE works (
  owner TEXT REFERENCES roots(owner) ON DELETE CASCADE,
  id TEXT, revision INTEGER NOT NULL, seq INTEGER NOT NULL, ordinal INTEGER NOT NULL,
  work TEXT, aliases TEXT, sources TEXT, progress TEXT, observations TEXT, cover TEXT,
  PRIMARY KEY(owner,id)
) WITHOUT ROWID;
CREATE INDEX changes ON works(owner,seq);

CREATE TABLE events (
  owner TEXT, id TEXT, seq INTEGER, event TEXT NOT NULL,
  PRIMARY KEY(owner,id,seq),
  FOREIGN KEY(owner,id) REFERENCES works(owner,id) ON DELETE CASCADE
) WITHOUT ROWID;
CREATE TABLE media (
  owner TEXT REFERENCES roots(owner) ON DELETE CASCADE,
  hash TEXT, part INTEGER, data TEXT NOT NULL,
  PRIMARY KEY(owner,hash,part)
) WITHOUT ROWID;
CREATE TABLE refs (
  owner TEXT, id TEXT, hash TEXT,
  PRIMARY KEY(owner,id,hash),
  FOREIGN KEY(owner,id) REFERENCES works(owner,id) ON DELETE CASCADE
) WITHOUT ROWID;
CREATE INDEX owners_of_asset ON refs(owner,hash);
CREATE TABLE receipts (
  owner TEXT REFERENCES roots(owner) ON DELETE CASCADE,
  operation TEXT, digest TEXT NOT NULL, seq INTEGER NOT NULL,
  PRIMARY KEY(owner,operation)
) WITHOUT ROWID;

-- Simulate a migration fence. Older clients must upgrade before writing.
CREATE TRIGGER block_snapshot BEFORE INSERT ON libraries
WHEN EXISTS (SELECT 1 FROM roots WHERE owner=NEW.owner)
BEGIN SELECT RAISE(ABORT,'upgrade required'); END;

-- The old account close handler checks only the legacy snapshot table. A
-- staged account must go through a freshly confirmed, revision-bound delete.
CREATE TRIGGER block_old_close BEFORE DELETE ON accounts
WHEN EXISTS (SELECT 1 FROM roots WHERE owner=OLD.owner)
AND NOT EXISTS (SELECT 1 FROM receipts WHERE owner=OLD.owner AND digest='delete')
BEGIN SELECT RAISE(ABORT,'upgrade required'); END;

-- A staged copy is invisible until every page and a recovery check have passed.
CREATE TABLE staging (
  owner TEXT PRIMARY KEY REFERENCES roots(owner) ON DELETE CASCADE,
  fingerprint TEXT NOT NULL,
  page INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX event_sequence ON events(owner,seq);
