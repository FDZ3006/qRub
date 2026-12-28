# Rehearse recovery with synthetic records

For reader-facing steps, see [saving a backup](../../README.md#save-your-first-series). For an engineering check, use a fresh profile and a disposable checkout following [development setup](../DEVELOPMENT_SETUP.md). Never bring a personal export, profile, session or database into a test.

| Input | Contents | Safe destination |
| --- | --- | --- |
| Portable JSON | State, history and referenced uploads, including images referenced only by history | Separate empty browser copy or disposable SQLite fixture |
| Plain JSON | State and history. Referenced uploads must already be present. | Compatible fixture with matching asset hashes |
| CSV | Summary for inspection | Spreadsheet or text viewer |
| Companion export | Independent extension records | Empty Standalone profile following [Companion recovery](../COMPANION.md) |
| Account snapshot | Current synced state including files and metadata | The authenticated owner's sync path |
| SQLite safety snapshot | Database and assets | Separate SQLite environment following the [historical runbook](../HANDOFF.md) |

## Checks before accepting a change

1. Create a fictional title with a decimal chapter, source link and an uploaded WebP. Edit it. Export Portable JSON. Record its ID, progress, history, and asset hashes. Keep the original export unchanged. Remote image bytes and Companion scroll points are outside this format.
2. In a second empty browser profile, open the local edition outside demo. Under **Settings → Import & export**, preview the JSON. Check incoming titles, overlap and upload count. Cancel and export again. Preview and cancellation must leave the destination unchanged.
3. Try a copy with a missing asset. Expect rejection. A checksum detects changed bytes but cannot identify who created the file. Treat even a valid archive as untrusted.
4. Preview the intact archive in the empty destination and choose **Replace everything**. This replaces the browser library without an automatic safety snapshot. Reload and re-export. Compare books, links, history, unassigned records and uploads. Expect a new generation, state version 2, lookup mode off and no imported receipts. Never compare the entire file for equality after replacement.
5. If the destination is synced, stop. The client rejects direct restore into an account snapshot. Export the correct copy first. Do not delete a synced library to test recovery.

## Automated coverage and limits

- [Browser tests](../../tests/beta.mts) use a synthetic 55-title transfer, a generated v1 state and the current state inside a v1 archive envelope. The legacy case models the format and does not prove compatibility with every historical release.
- [SQLite tests](../../tests/recovery.test.mts) exercise damaged files, history-only uploads, pending replacement and a newer edit after preview. SQLite takes a verified snapshot before replacement. [State migration tests](../../tests/intake.test.mts) check both versions.
- [Cloud tests](../../tests/cloud.test.mts) verify that stale edits, stale deletes, malformed writes and oversized requests leave the accepted revision and payload intact.
- [CI](../../.github/workflows/check.yml) runs unit tests and builds. Run browser and extension tests separately. These fixtures do not verify live accounts, actual recovery files or native Windows permission prompts.

## Unconfirmed browser edits

The browser starts warning at 85% of the largest fraction used by the synced snapshot (UTF-8 JSON, gzip or encoded body). This measures a single library against the upload limits. It does not measure the operator's database quota. A rejected upload leaves the last accepted snapshot intact. An interrupted response may mean a write succeeded. Check the library before repeating it.

For a failed Quick save, series edit, bulk entry or cover change, keep the tab open. **Download edit (manual recovery)** saves the submitted fields for inspection in a private, unencrypted JSON file. Copy values back manually after checking the latest version. It cannot be imported as a library backup. Normal exports only include committed data. Keep original import and image files. Retry an import from its review screen. Drafts are temporary and can disappear on closing the editor, replacing the library, reloading or losing the session.

Run `npm run beta && node tests/save.mts` on loopback for a synthetic interrupted edit, recovery download, account switch and capacity rejection. [Size tests](../../tests/snapshot.test.mts) cover each byte boundary.
