-- Additive migration. One Google identity per account. The legacy Access
-- identity already has a stable digest, which remains the library key.
CREATE TABLE IF NOT EXISTS accounts (
 owner TEXT PRIMARY KEY CHECK(length(owner)=64),
 google TEXT UNIQUE NOT NULL,
 legacy INTEGER NOT NULL CHECK(legacy IN (0,1))
) WITHOUT ROWID;
CREATE UNIQUE INDEX IF NOT EXISTS single_legacy ON accounts(legacy) WHERE legacy=1;
CREATE TABLE IF NOT EXISTS sessions (
 digest TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES accounts(owner) ON DELETE CASCADE,
 started INTEGER NOT NULL, touched INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS by_account ON sessions(owner,started);
CREATE TABLE IF NOT EXISTS login_attempts (
 digest TEXT PRIMARY KEY, browser TEXT NOT NULL, proof TEXT NOT NULL,
 verifier TEXT NOT NULL, nonce TEXT NOT NULL, expires INTEGER NOT NULL,
 google TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS by_expiry ON login_attempts(expires);
CREATE TABLE IF NOT EXISTS limits (bucket TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires INTEGER NOT NULL) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS limit_expiry ON limits(expires);
