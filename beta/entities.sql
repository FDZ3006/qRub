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

CREATE TABLE staging (
  owner TEXT PRIMARY KEY REFERENCES roots(owner) ON DELETE CASCADE,
  fingerprint TEXT NOT NULL,
  page INTEGER NOT NULL
) WITHOUT ROWID;

-- Additive candidate schema. Only use on isolated copies before cutover.
CREATE TABLE erasures (
 owner TEXT PRIMARY KEY, action TEXT NOT NULL, epoch TEXT NOT NULL, started INTEGER NOT NULL
) WITHOUT ROWID;
CREATE TABLE delete_proofs (
 session TEXT PRIMARY KEY REFERENCES sessions(digest) ON DELETE CASCADE,
 tag TEXT NOT NULL, expires INTEGER NOT NULL
) WITHOUT ROWID;
CREATE TABLE allowance (
 day INTEGER PRIMARY KEY, reserved INTEGER NOT NULL CHECK(reserved BETWEEN 0 AND 55000)
);
CREATE TABLE footprint (
 owner TEXT PRIMARY KEY REFERENCES roots(owner) ON DELETE CASCADE,
 bytes INTEGER NOT NULL CHECK(bytes BETWEEN 0 AND 14000000)
) WITHOUT ROWID;
CREATE TABLE effects (
 owner TEXT REFERENCES roots(owner) ON DELETE CASCADE,
 operation TEXT, result TEXT NOT NULL, PRIMARY KEY(owner,operation)
) WITHOUT ROWID;
CREATE TRIGGER fence_create BEFORE INSERT ON libraries
WHEN EXISTS(SELECT 1 FROM roots WHERE owner=NEW.owner)
BEGIN SELECT RAISE(ABORT,'upgrade required'); END;
CREATE TRIGGER fence_update BEFORE UPDATE ON libraries
WHEN EXISTS(SELECT 1 FROM roots WHERE owner=OLD.owner)
BEGIN SELECT RAISE(ABORT,'upgrade required'); END;
CREATE TRIGGER fence_close BEFORE DELETE ON accounts
WHEN EXISTS(SELECT 1 FROM roots WHERE owner=OLD.owner)
BEGIN SELECT RAISE(ABORT,'upgrade required'); END;
CREATE TRIGGER fence_session BEFORE INSERT ON sessions
WHEN EXISTS(SELECT 1 FROM erasures WHERE owner=NEW.owner AND action='delete')
BEGIN SELECT RAISE(ABORT,'closed'); END;
CREATE TRIGGER fence_delete BEFORE DELETE ON libraries
WHEN EXISTS(SELECT 1 FROM staging WHERE owner=OLD.owner)
BEGIN SELECT RAISE(ABORT,'frozen snapshot'); END;

-- Carry only an opaque owner hash and retirement decision through the
-- recovery window. Export the current fence before isolating a restore.
CREATE TABLE retirements (
 fingerprint TEXT PRIMARY KEY, action TEXT NOT NULL, expires INTEGER NOT NULL
) WITHOUT ROWID;
