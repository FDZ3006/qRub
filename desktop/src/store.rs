mod parts;
use rusqlite::{params, Connection, OpenFlags, TransactionBehavior};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};
use tempfile::NamedTempFile;

pub type Result<T> = std::result::Result<T, &'static str>;
pub const LIMIT: usize = 64 * 1024 * 1024;
pub const IO: &str = "desktopStorage";
const BAD: &str = "damaged";
const STALE: &str = "conflict";

pub fn valid(id: &str) -> bool {
    id == "primary" || (id.len() == 32 && id.bytes().all(|c| matches!(c,b'0'..=b'9'|b'a'..=b'f')))
}
fn hash(body: &str) -> String {
    format!("{:x}", Sha256::digest(body.as_bytes()))
}

#[derive(Deserialize)]
struct Header {
    revision: u64,
    state: Identity,
}
#[derive(Deserialize)]
struct Identity {
    version: u8,
    generation: String,
    mode: String,
}
fn header(body: &str) -> Result<Header> {
    if body.len() > LIMIT {
        return Err("limit");
    }
    let h: Header = serde_json::from_str(body).map_err(|_| BAD)?;
    if h.state.version != 2 {
        return Err("newSchema");
    }
    if !(1..=9007199254740991).contains(&h.revision)
        || h.state.mode != "off"
        || h.state.generation.len() != 36
        || !h
            .state
            .generation
            .bytes()
            .all(|c| c.is_ascii_hexdigit() || c == b'-')
    {
        return Err(BAD);
    }
    Ok(h)
}

#[derive(Serialize, Debug)]
pub struct Version {
    pub revision: u64,
    pub created: u64,
}
pub struct Store {
    root: PathBuf,
    pub id: String,
}

pub fn stage(dir: &Path, bytes: &[u8]) -> Result<NamedTempFile> {
    let mut temp = NamedTempFile::new_in(dir).map_err(|_| IO)?;
    temp.write_all(bytes).map_err(|_| IO)?;
    temp.as_file().sync_all().map_err(|_| IO)?;
    Ok(temp)
}

impl Store {
    pub fn start(root: PathBuf) -> Result<Self> {
        let fresh = match fs::create_dir(&root) {
            Ok(()) => true,
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => false,
            _ => return Err(IO),
        };
        let id = fs::read_to_string(root.join("active"))
            .ok()
            .filter(|s| valid(s))
            .unwrap_or_else(|| "primary".into());
        let store = Self { root, id };
        if fresh {
            store.create("primary", None)?;
        }
        Ok(store)
    }
    fn dir(&self) -> PathBuf {
        self.root.join(&self.id)
    }
    pub fn profiles(&self) -> Result<Vec<String>> {
        let mut ids = vec![self.id.clone()];
        for entry in fs::read_dir(&self.root).map_err(|_| IO)? {
            let entry = entry.map_err(|_| IO)?;
            let id = entry.file_name().to_string_lossy().into_owned();
            if valid(&id) && id != self.id && entry.file_type().map_err(|_| IO)?.is_dir() {
                ids.push(id);
            }
        }
        ids.sort();
        Ok(ids)
    }
    pub fn select(&self, id: &str) -> Result<()> {
        if !valid(id) || !self.root.join(id).is_dir() {
            return Err(IO);
        }
        stage(&self.root, id.as_bytes())?
            .persist(self.root.join("active"))
            .map_err(|_| IO)?;
        Ok(())
    }
    // The row exists even before the first UI save. A missing row is corruption.
    pub fn create(&self, id: &str, body: Option<&str>) -> Result<()> {
        if !valid(id) {
            return Err(IO);
        }
        if let Some(text) = body {
            if header(text)?.revision != 1 {
                return Err(STALE);
            }
        }
        let staging = tempfile::tempdir_in(&self.root).map_err(|_| IO)?;
        let path = staging.path().join("library.sqlite");
        let conn = Connection::open(&path).map_err(|_| IO)?;
        conn.execute_batch("PRAGMA user_version=1;
          CREATE TABLE library(id INTEGER PRIMARY KEY CHECK(id=1),profile TEXT NOT NULL, revision INTEGER NOT NULL,body TEXT NOT NULL,digest TEXT NOT NULL) STRICT;").map_err(|_|IO)?;
        let text = body.unwrap_or_default();
        conn.execute(
            "INSERT INTO library VALUES(1,?1,?2,?3,?4)",
            params![id, body.is_some(), text, hash(text)],
        )
        .map_err(|_| IO)?;
        drop(conn);
        let reopened =
            Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(|_| IO)?;
        if read(&reopened, id)? != text {
            return Err(BAD);
        }
        drop(reopened);
        let dest = self.root.join(id);
        if dest.exists() {
            return Err(STALE);
        }
        fs::rename(staging.path(), dest).map_err(|_| IO)?;
        Ok(())
    }
    fn connect(&self) -> Result<Connection> {
        let path = self.dir().join("library.sqlite");
        if !path.try_exists().map_err(|_| IO)? {
            return Err("missingProfile");
        }
        let conn =
            Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_WRITE).map_err(|_| IO)?;
        let schema: i64 = conn
            .query_row("PRAGMA user_version", [], |r| r.get(0))
            .map_err(|_| BAD)?;
        if schema > 2 {
            return Err("newSchema");
        }
        if schema < 1 {
            return Err(BAD);
        }
        Ok(conn)
    }
    pub fn load(&self) -> Result<String> {
        self.document(false)
    }
    pub fn save(&self, body: &str) -> Result<()> {
        let mut conn = self.connect()?;
        Self::commit(&mut conn, &self.id, body)
    }
    fn commit(conn: &mut Connection, id: &str, body: &str) -> Result<()> {
        let next = header(body)?;
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|_| IO)?;
        if tx
            .query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))
            .map_err(|_| IO)?
            != 1
        {
            return Err(STALE);
        }
        let current = read(&tx, id)?;
        let previous = if current.is_empty() {
            0
        } else {
            let h = header(&current)?;
            if next.state.generation != h.state.generation {
                return Err(STALE);
            }
            h.revision
        };
        if previous + 1 != next.revision {
            return Err(STALE);
        }
        let updated = tx.execute(
            "UPDATE library SET revision=?1,body=?2,digest=?3 WHERE id=1 AND revision=?4 AND profile=?5",
            params![next.revision as i64, body, hash(body), previous as i64, id],
        ).map_err(|_| IO)?;
        if updated != 1 {
            return Err(STALE);
        }
        tx.commit().map_err(|_| IO)
    }
    pub fn versions(&self) -> Result<Vec<Version>> {
        let mut out = Vec::new();
        if !self.dir().try_exists().map_err(|_| IO)? {
            return Ok(out);
        }
        for entry in fs::read_dir(self.dir()).map_err(|_| IO)? {
            let item = entry.map_err(|_| IO)?;
            let name = item.file_name().to_string_lossy().into_owned();
            if let Some(revision) = name
                .strip_suffix(".snapshot")
                .and_then(|s| s.parse::<u64>().ok())
            {
                if name != format!("{revision}.snapshot")
                    || !item.file_type().map_err(|_| IO)?.is_file()
                {
                    continue;
                }
                let created = item
                    .metadata()
                    .and_then(|v| v.modified())
                    .map_err(|_| IO)?
                    .duration_since(UNIX_EPOCH)
                    .map_err(|_| IO)?
                    .as_millis() as u64;
                out.push(Version { revision, created });
            }
        }
        out.sort_unstable_by_key(|v| std::cmp::Reverse(v.revision));
        Ok(out)
    }
    fn path(&self, revision: u64) -> PathBuf {
        self.dir().join(format!("{revision}.snapshot"))
    }
    fn verify(&self, path: &Path, revision: u64) -> Result<String> {
        let mut raw = String::new();
        fs::File::open(path)
            .map_err(|_| IO)?
            .take((LIMIT + 128) as u64)
            .read_to_string(&mut raw)
            .map_err(|_| BAD)?;
        let (stamp, body) = raw.split_once('\n').ok_or(BAD)?;
        if stamp != format!("{}:{}", self.id, hash(body)) || header(body)?.revision != revision {
            return Err(BAD);
        }
        Ok(body.into())
    }
    pub fn snapshot(&self, revision: u64) -> Result<String> {
        self.verify(&self.path(revision), revision)
    }
    // Poll only the revision and snapshot metadata while idle. The transaction
    // checks them again after the UI finishes validating the proposed snapshot.
    pub fn due(&self) -> Result<bool> {
        let revision: i64 = self
            .connect()?
            .query_row(
                "SELECT revision FROM library WHERE id=1 AND profile=?1",
                [&self.id],
                |r| r.get(0),
            )
            .map_err(|_| BAD)?;
        if revision < 1 {
            return Ok(false);
        }
        let Some(last) = self.versions()?.into_iter().next() else {
            return Ok(true);
        };
        if last.revision > revision as u64 {
            return Err(STALE);
        }
        let now = UNIX_EPOCH.elapsed().map_err(|_| IO)?.as_millis() as u64;
        Ok(last.revision != revision as u64 && now.saturating_sub(last.created) >= 900000)
    }
    // The UI has validated the complete document, including referenced images.
    // Hold the SQLite write reservation until the byte-identical copy is published.
    pub fn backup(&self, body: &str, manual: bool) -> Result<()> {
        let revision = header(body)?.revision;
        let mut conn = self.connect()?;
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|_| IO)?;
        if parts::assemble(&tx, &self.id, false)? != body {
            return Err(STALE);
        }
        let all = self.versions()?;
        if let Some(last) = all.first() {
            if last.revision == revision {
                return if self.snapshot(revision)? == body {
                    Ok(())
                } else {
                    Err(BAD)
                };
            }
            if last.revision > revision {
                return Err(STALE);
            }
            let now = UNIX_EPOCH.elapsed().map_err(|_| IO)?.as_millis() as u64;
            if !manual && now.saturating_sub(last.created) < 900000 {
                return Ok(());
            }
        }
        let temp = stage(
            &self.dir(),
            format!("{}:{}\n{}", self.id, hash(body), body).as_bytes(),
        )?;
        if self.verify(temp.path(), revision)? != body {
            return Err(BAD);
        }
        temp.persist_noclobber(self.path(revision))
            .map_err(|_| IO)?;
        if self.snapshot(revision)? != body {
            return Err(BAD);
        }
        for item in all.iter().skip(4) {
            fs::remove_file(self.path(item.revision)).map_err(|_| IO)?;
        }
        Ok(())
    }
}
fn read(conn: &Connection, id: &str) -> Result<String> {
    let (rev, body, digest): (i64, String, String) = conn.query_row(
        "SELECT revision,body,digest FROM library WHERE id=1 AND profile=?1 AND length(CAST(body AS BLOB))<=?2",
        params![id, LIMIT as i64],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    ).map_err(|_| BAD)?;
    if hash(&body) != digest
        || (if body.is_empty() {
            0
        } else {
            header(&body)?.revision
        }) as i64
            != rev
    {
        return Err(BAD);
    }
    Ok(body)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Arc, Barrier};
    fn fixture() -> (tempfile::TempDir, Store) {
        let temp = tempfile::tempdir().unwrap();
        let store = Store::start(temp.path().join("profiles")).unwrap();
        (temp, store)
    }
    fn body(rev: u64) -> String {
        serde_json::json!({"revision":rev,"meta":{},"files":{},"state":{"generation":"90000123-1234-4234-a234-567812345678","mode":"off","version":2,"books":[],"history":[],"next":0,"unassigned":[]}}).to_string()
    }

    #[test]
    fn competing_writers_and_stale_generation() {
        let (_temp, store) = fixture();
        let wait = Arc::new(Barrier::new(2));
        let workers: Vec<_> = (0..2)
            .map(|_| {
                let barrier = wait.clone();
                let root = store.root.clone();
                std::thread::spawn(move || {
                    let db = Store::start(root).unwrap();
                    assert_eq!(db.load().unwrap(), "");
                    barrier.wait();
                    db.save(&body(1))
                })
            })
            .collect();
        let results: Vec<_> = workers.into_iter().map(|t| t.join().unwrap()).collect();
        assert!(results.contains(&Ok(())) && results.contains(&Err(STALE)));
        assert_eq!(
            store.save(&body(2).replace("90000123", "80000123")),
            Err(STALE)
        );
        assert_eq!(store.load(), Ok(body(1)));
    }

    #[test]
    fn rollback_and_disk_full() {
        let (_temp, store) = fixture();
        store.save(&body(1)).unwrap();
        let mut db = store.connect().unwrap();
        {
            let tx = db.transaction().unwrap();
            tx.execute("DELETE FROM library", []).unwrap();
        }
        assert_eq!(store.load(), Ok(body(1)));
        db.execute_batch("PRAGMA max_page_count=2").unwrap();
        let large = body(2).replace(
            "\"meta\":{}",
            &format!("\"meta\":{{\"a\":\"{}\"}}", "a".repeat(50000)),
        );
        assert_eq!(Store::commit(&mut db, &store.id, &large), Err(IO));
        assert_eq!(store.load(), Ok(body(1)));
    }

    #[test]
    fn missing_and_damaged_profiles_are_never_reinitialized() {
        let (_temp, store) = fixture();
        assert_eq!(store.select("../"), Err(IO));
        assert_eq!(store.create("../", None), Err(IO));
        store.save(&body(1)).unwrap();
        store.backup(&body(1), false).unwrap();
        let path = store.dir().join("library.sqlite");
        store
            .connect()
            .unwrap()
            .execute_batch("UPDATE library SET digest='bad'")
            .unwrap();
        assert_eq!(store.load(), Err(BAD));
        assert_eq!(store.save(&body(2)), Err(BAD));
        store
            .connect()
            .unwrap()
            .execute_batch("PRAGMA user_version=3")
            .unwrap();
        assert_eq!(store.load(), Err("newSchema"));
        fs::remove_file(&path).unwrap();
        let again = Store::start(store.root.clone()).unwrap();
        assert_eq!(again.load(), Err("missingProfile"));
        assert!(!path.exists());
        let id = "d".repeat(32);
        again
            .create(&id, Some(&again.snapshot(1).unwrap()))
            .unwrap();
        again.select(&id).unwrap();
        let restored = Store::start(again.root.clone()).unwrap();
        assert_eq!(restored.load(), Ok(body(1)));
        assert_eq!(restored.profiles().unwrap().len(), 2);
        assert_eq!(restored.create(&id, Some(&body(1))), Err(STALE));
    }

    #[test]
    fn backup_retention_and_failed_publication() {
        let (_temp, store) = fixture();
        for i in 1..=5 {
            store.save(&body(i)).unwrap();
            assert_eq!(store.due(), Ok(i == 1));
            store.backup(&body(i), false).unwrap();
            if i == 2 {
                assert_eq!(store.versions().unwrap().len(), 1)
            }
            store.backup(&body(i), true).unwrap();
            assert_eq!(store.due(), Ok(false));
        }
        store.save(&body(6)).unwrap();
        fs::create_dir(store.path(6)).unwrap();
        assert_eq!(store.backup(&body(6), true), Err(IO));
        assert_eq!(store.versions().unwrap().len(), 5);
        assert_eq!(store.snapshot(1), Ok(body(1)));
        fs::remove_dir(store.path(6)).unwrap();
        store.backup(&body(6), true).unwrap();
        assert!(!store.path(1).exists());
        assert_eq!(store.versions().unwrap().len(), 5);
        fs::write(store.path(6), body(6)).unwrap();
        assert_eq!(store.snapshot(6), Err(BAD));
        assert_eq!(store.backup(&body(6), true), Err(BAD));
        assert_eq!(store.snapshot(5), Ok(body(5)));
        assert_eq!(store.load(), Ok(body(6)));
    }

    #[test]
    fn document_limit() {
        let (_temp, store) = fixture();
        let mut text = body(1).replace(
            "\"files\":{}",
            &format!("\"files\":{{\"sample\":\"{}\"}}", "a".repeat(LIMIT - 1024)),
        );
        let start = std::time::Instant::now();
        store.save(&text).unwrap();
        let elapsed = start.elapsed();
        assert_eq!(store.load().unwrap(), text);
        let bytes = store.dir().join("library.sqlite").metadata().unwrap().len();
        println!(
            "Native payload {} bytes, SQLite {} bytes, save {:?}, reopen {:?}",
            text.len(),
            bytes,
            elapsed,
            start.elapsed() - elapsed
        );
        text.push_str(&" ".repeat(1025));
        assert_eq!(store.save(&text), Err("limit"));
    }
}

#[cfg(test)]
mod partition_tests {
    use super::*;
    #[test]
    fn import_interruption() {
        // A separate process exits without dropping its SQLite transaction.
        if let Some(dir) = std::env::var_os("QRUB_IMPORT_TEST_DIR") {
            let store = Store::start(PathBuf::from(dir)).unwrap();
            let mut doc: serde_json::Value = serde_json::from_str(&store.load().unwrap()).unwrap();
            doc["revision"] = 3.into();
            doc["state"]["books"][0]["notes"] = "x".repeat(100000).into();
            assert_eq!(store.import_library(&doc.to_string(), false), Err(IO));
            return;
        }
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path().join("profiles");
        let store = Store::start(root.clone()).unwrap();
        let doc = serde_json::json!({"revision":1,"files":{},"meta":{},"state":{"generation":"90000123-1234-4234-a234-567812345678","mode":"off","version":2,"books":[{"id":"one"}],"history":[]}});
        store.save(&doc.to_string()).unwrap();
        store.migrate(1).unwrap();
        let saved = store.load().unwrap();
        store.backup(&saved, true).unwrap();
        for (mode, code) in [("full", 0), ("exit", 73)] {
            let status = std::process::Command::new(std::env::current_exe().unwrap())
                .args(["--exact", "store::partition_tests::import_interruption"])
                .env("QRUB_IMPORT_TEST_DIR", &root)
                .env("QRUB_IMPORT_FAILURE", mode)
                .status()
                .unwrap();
            assert_eq!(status.code(), Some(code));
            assert_eq!(store.load().unwrap(), saved);
            assert_eq!(store.snapshot(2).unwrap(), saved);
        }
    }
    #[test]
    fn migration_delta_and_rollback() {
        let temp = tempfile::tempdir().unwrap();
        let store = Store::start(temp.path().join("profiles")).unwrap();
        let key = format!("{:x}", Sha256::digest(b"data"));
        let mut doc = serde_json::json!({"revision":1,"files":{key.clone():"ZGF0YQ=="},"meta":{},"state":{"generation":"90000123-1234-4234-a234-567812345678","mode":"off","version":2,"books":[{"id":"one"},{"id":"two"}],"history":[{"id":"open"}]}});
        let alpha = doc.to_string();
        store.save(&alpha).unwrap();
        doc["revision"] = 2.into();
        store.migrate(1).unwrap();
        assert_eq!(store.snapshot(1).unwrap(), alpha);
        assert_eq!(store.asset(&key).unwrap(), "ZGF0YQ==");
        assert_eq!(store.load().unwrap(), doc.to_string());
        let mut delta = doc.clone();
        delta["files"][&key] = "".into();
        assert_eq!(store.document(true).unwrap(), delta.to_string());
        delta["revision"] = 3.into();
        delta["state"]["books"][0]["position"] = "17.5".into();
        delta["state"]["books"][1] = "two".into();
        delta["state"]["history"][0] = "unknown".into();
        assert_eq!(store.patch(&delta.to_string()), Err(BAD));
        assert_eq!(store.load().unwrap(), doc.to_string());
        delta["state"]["history"][0] = "open".into();
        store.patch(&delta.to_string()).unwrap();
        assert_eq!(store.patch(&delta.to_string()), Err(STALE));
        let full = store.load().unwrap();
        store.backup(&full, true).unwrap();
        assert_eq!(store.snapshot(3).unwrap(), full);
        assert!(full.contains("17.5") && full.contains("ZGF0YQ=="));
        let mut incoming: serde_json::Value = serde_json::from_str(&full).unwrap();
        incoming["revision"] = 4.into();
        incoming["state"]["books"][0]["position"] = "19.5".into();
        assert_eq!(
            store.import_library(&incoming.to_string(), true),
            Err(STALE)
        );
        store.import_library(&incoming.to_string(), false).unwrap();
        assert_eq!(store.snapshot(3).unwrap(), full);
        let saved = store.load().unwrap();
        incoming["revision"] = 5.into();
        incoming["state"]["generation"] = "90000123-1234-4234-a234-567812345679".into();
        assert!(store.import_library(&incoming.to_string(), true).is_err());
        assert_eq!(store.load().unwrap(), saved);
        store.backup(&saved, true).unwrap();
        incoming["files"][&key] = "YWJj".into();
        assert_eq!(store.import_library(&incoming.to_string(), true), Err(BAD));
        assert_eq!(store.load().unwrap(), saved);
        incoming["files"][&key] = "ZGF0YQ==".into();
        store.import_library(&incoming.to_string(), true).unwrap();
        assert_eq!(store.snapshot(4).unwrap(), saved);
        assert_eq!(store.load().unwrap(), incoming.to_string());
    }
}
