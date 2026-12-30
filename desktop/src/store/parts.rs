// Schema 2 stores ordered keys in the head. Each content row is immutable
// until the corresponding record changes. Transactions also collect orphans.
use super::*;
use base64::{engine::general_purpose::STANDARD, Engine};
use serde_json::Value;
use std::collections::HashSet;

fn schema(c: &Connection) -> Result<i64> {
    c.query_row("PRAGMA user_version", [], |r| r.get(0))
        .map_err(|_| BAD)
}
fn asset(data: &str, key: &str) -> Result<()> {
    let raw = STANDARD.decode(data).map_err(|_| BAD)?;
    if raw.len() > 6000000 || format!("{:x}", Sha256::digest(raw)) != key {
        return Err(BAD);
    }
    Ok(())
}
fn part(c: &Connection, kind: &str, key: &str) -> Result<String> {
    let (data, digest): (String, String) = c
        .query_row(
            "SELECT data,digest FROM parts WHERE kind=? AND key=?",
            params![kind, key],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(|_| BAD)?;
    if hash(&data) != digest {
        return Err(BAD);
    }
    Ok(data)
}
pub(super) fn assemble(c: &Connection, id: &str, sparse: bool) -> Result<String> {
    let raw = read(c, id)?;
    if schema(c)? == 1 {
        return Ok(raw);
    }
    let mut doc: Value = serde_json::from_str(&raw).map_err(|_| BAD)?;
    for kind in ["books", "history"] {
        let mut stmt = c
            .prepare_cached("SELECT data,digest FROM parts WHERE kind=? AND key=?")
            .map_err(|_| IO)?;
        for v in doc["state"][kind].as_array_mut().ok_or(BAD)? {
            let k = v.as_str().ok_or(BAD)?;
            let (data, digest): (String, String) = stmt
                .query_row(params![kind, k], |r| Ok((r.get(0)?, r.get(1)?)))
                .map_err(|_| BAD)?;
            if hash(&data) != digest {
                return Err(BAD);
            }
            let row: Value = serde_json::from_str(&data).map_err(|_| BAD)?;
            if row["id"] != k {
                return Err(BAD);
            }
            *v = row;
        }
    }
    if !sparse {
        for (k, v) in doc["files"].as_object_mut().ok_or(BAD)? {
            let data = part(c, "files", k)?;
            asset(&data, k)?;
            *v = Value::String(data)
        }
    }
    Ok(doc.to_string())
}
impl Store {
    pub fn partitioned(&self) -> Result<bool> {
        Ok(schema(&self.connect()?)? == 2)
    }
    pub fn document(&self, sparse: bool) -> Result<String> {
        let mut db = self.connect()?;
        let tx = db.transaction().map_err(|_| IO)?;
        assemble(&tx, &self.id, sparse)
    }
    pub fn asset(&self, key: &str) -> Result<String> {
        let data = part(&self.connect()?, "files", key)?;
        asset(&data, key)?;
        Ok(data)
    }
    // Migrate a UI-validated revision without a second base64 round trip.
    pub fn migrate(&self, revision: u64) -> Result<()> {
        let raw = self.load()?;
        if header(&raw)?.revision != revision || self.partitioned()? {
            return Err(STALE);
        }
        let mut doc: Value = serde_json::from_str(&raw).map_err(|_| BAD)?;
        drop(raw);
        doc["revision"] = (revision + 1).into();
        self.apply(doc, true, None)
    }
    pub fn patch(&self, body: &str) -> Result<()> {
        header(body)?;
        self.apply(serde_json::from_str(body).map_err(|_| BAD)?, false, None)
    }
    pub fn import_library(&self, body: &str, replace: bool) -> Result<()> {
        header(body)?;
        self.apply(
            serde_json::from_str(body).map_err(|_| BAD)?,
            false,
            Some(replace),
        )
    }
    fn apply(&self, mut doc: Value, migration: bool, import: Option<bool>) -> Result<()> {
        let next = header(&doc.to_string())?;
        let mut db = self.connect()?;
        #[cfg(test)]
        if import.is_some() && std::env::var("QRUB_IMPORT_FAILURE").as_deref() == Ok("full") {
            db.execute_batch("PRAGMA max_page_count=2").unwrap();
        }
        // The first edit after a validated Alpha read must have a recovery point.
        if schema(&db)? == 1 {
            let old = read(&db, &self.id)?;
            if !old.is_empty() {
                self.backup(&old, true)?;
            }
        }
        let tx = db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|_| IO)?;
        if migration && schema(&tx)? != 1 {
            return Err(STALE);
        }
        let old = read(&tx, &self.id)?;
        // Verify the exact pre-import document under the same write reservation.
        if import.is_some() {
            if old.is_empty()
                || schema(&tx)? != 2
                || self.snapshot(header(&old)?.revision)? != assemble(&tx, &self.id, false)?
            {
                return Err(STALE);
            }
            for kind in ["books", "history"] {
                if doc["state"][kind]
                    .as_array()
                    .ok_or(BAD)?
                    .iter()
                    .any(|v| !v.is_object())
                {
                    return Err(BAD);
                }
            }
            if doc["files"]
                .as_object()
                .ok_or(BAD)?
                .values()
                .any(|v| v.as_str().is_none_or(str::is_empty))
            {
                return Err(BAD);
            }
        }
        let rev = if old.is_empty() {
            0
        } else {
            let h = header(&old)?;
            if (h.state.generation != next.state.generation) != (import == Some(true)) {
                return Err(STALE);
            }
            h.revision
        };
        if rev + 1 != next.revision {
            return Err(STALE);
        }
        if schema(&tx)? == 1 {
            if rev > 0 && self.snapshot(rev)? != old {
                return Err(STALE);
            }
            tx.execute_batch("CREATE TABLE parts(kind TEXT NOT NULL,key TEXT NOT NULL,data TEXT NOT NULL,digest TEXT NOT NULL,PRIMARY KEY(kind,key)) STRICT; PRAGMA user_version=2;").map_err(|_|IO)?;
        }

        drop(old);
        {
            let mut keep = HashSet::new();
            let mut put = tx
                .prepare("INSERT OR REPLACE INTO parts VALUES(?,?,?,?)")
                .map_err(|_| IO)?;
            for kind in ["books", "history"] {
                for row in doc["state"][kind].as_array_mut().ok_or(BAD)? {
                    let key = if let Some(k) = row.as_str() {
                        k.to_owned()
                    } else {
                        let key = row["id"].as_str().ok_or(BAD)?.to_owned();
                        let text = row.to_string();
                        put.execute(params![kind, key, text, hash(&text)])
                            .map_err(|_| IO)?;
                        *row = Value::String(key.clone());
                        key
                    };
                    if !keep.insert((kind.to_owned(), key)) {
                        return Err(BAD);
                    }
                }
            }
            for (key, v) in doc["files"].as_object_mut().ok_or(BAD)? {
                let data = v.as_str().ok_or(BAD)?;
                if !data.is_empty() {
                    asset(data, key)?;
                    put.execute(params!["files", key, data, hash(data)])
                        .map_err(|_| IO)?;
                    *v = Value::String(String::new())
                }
                keep.insert(("files".to_owned(), key.clone()));
            }
            let mut total = doc.to_string().len();
            let mut stmt = tx
                .prepare("SELECT kind,key,octet_length(data) FROM parts")
                .map_err(|_| IO)?;
            let mut obsolete = Vec::new();
            for pair in stmt
                .query_map([], |r| {
                    Ok((
                        (r.get::<_, String>(0)?, r.get::<_, String>(1)?),
                        r.get::<_, i64>(2)? as usize,
                    ))
                })
                .map_err(|_| IO)?
            {
                let (key, n) = pair.map_err(|_| IO)?;
                if keep.remove(&key) {
                    total += n;
                    if key.0 != "files" {
                        total = total.checked_sub(key.1.len() + 2).ok_or(BAD)?;
                    }
                } else {
                    obsolete.push(key)
                }
            }
            if total > LIMIT {
                return Err("limit");
            }
            if !keep.is_empty() {
                return Err(BAD);
            }
            for (kind, key) in obsolete {
                tx.execute(
                    "DELETE FROM parts WHERE kind=? AND key=?",
                    params![kind, key],
                )
                .map_err(|_| IO)?;
            }
        }
        let text = doc.to_string();
        tx.execute(
            "UPDATE library SET revision=?,body=?,digest=? WHERE id=1",
            params![next.revision as i64, text, hash(&text)],
        )
        .map_err(|_| IO)?;
        #[cfg(test)]
        if import.is_some() && std::env::var("QRUB_IMPORT_FAILURE").as_deref() == Ok("exit") {
            std::process::exit(73);
        }
        tx.commit().map_err(|_| IO)
    }
}
