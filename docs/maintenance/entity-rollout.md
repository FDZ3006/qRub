# QRUB-007.4 · Integrated sync trial and recovery

The hosted service uses entity sync. This procedure runs independently of production. No SQL, credentials, hosted login or paid service is needed for this trial. The candidate uses the [per-series decision](../decisions/003-entity-authority.md). Never run the experimental schema on a hosted database.

The localhost provider simulates a fresh Google authentication. For live verification, check that the OAuth client has the [Google authentication time claim](https://developers.google.com/identity/openid-connect/openid-connect) enabled. A missing time, a stale login, a different subject and a changed session or library have separate failure messages. No deletion happens on callback. Never share callback URLs or tokens. Use a disposable account for any hosted deletion test.

## Try it on loopback

Use the [development setup](../DEVELOPMENT_SETUP.md) in an unserved checkout, with no release variables. Run these commands from the repository root.

```sh
npm run beta
npm run test:sync
npm run preview:sync
```

Set `QRUB_PREVIEW_PORT` to use a separate loopback port. By default open [localhost:4394](http://localhost:4394/) in a disposable profile and choose **Open test account**. The preview serves the built site through the bundled Worker. It substitutes an in-memory SQLite D1 adapter and locally signed synthetic Google responses. No real Google account is involved, including when the button says **Verify with Google**. The server binds IPv4 loopback, checks the host and origin, and blocks outbound provider requests. Use fictional input only. Stop with Ctrl+C before rebuilding. A restart creates a new server identity and four sample series. Browser storage can persist until the disposable profile is removed.

1. Open a second independent browser context. Edit different titles, then return to the first tab. Try conflicting edits to a single series. Download an unconfirmed change before discarding it. An ordinary backup covers confirmed data only.
2. Test an upload, a title import and a portable download. In **Settings → Data & Privacy**, try an incorrect phrase or cancel. Check the account and copy shown. Resolve pending imports and queued changes first.
3. **Clear library** requires CLEAR and removes the selected library, including archives, progress, history, metadata and uploads. Display preferences remain. Image grants are scoped to the previous generation. **Start fresh** requires RESET and also restores device defaults for layout, folds, view, scrolling, motion, language, theme and image permissions. Account sync stays connected. Shared appearance resets on other synced browsers when they refresh. Device-only options stay local.
4. **Delete account** requires reauthentication, then DELETE. It revokes all qRub sessions and removes the account, server data and this account's local browser records here. Download the independent browser copy separately if present. Google, saved downloads, other devices, Standalone and historical SQLite remain outside this action. A new registration gets a new owner and an empty browser library.
5. To simulate interruption, take the second editor offline before saving. Clear the synced library on the first device. Reconnect and reload the second. The retired command must remain unsent.

For the actual local D1 engine and workerd, install the existing optional lab tools and test the built bundle.

```sh
npm ci --prefix experiments/pilot --ignore-scripts --no-audit --no-fund
node experiments/pilot/integrated.mts
```

The [browser scenario](../../tests/entity-browser.mts) covers two devices, response loss, conflict recovery, offline reset, backup, preferences, reauthentication, registration and enabling sync. [Service tests](../../tests/integrated.test.mts) cover interrupted migration, rollback after a correction, uploads, imports, undo, budgets, stale clients and recovery fences. [Google tests](../../tests/google.test.mts) exercise missing, expired, mismatched and reused proofs with signed fixtures.

## Capacity and retention

The [old measurements](../development/sync-pilot.md) exclude these new guards. The new numbers below are policy inputs, not hosted measurements.

- Reserve estimated writes atomically across owners by UTC day. Stop normal work at 40,000 units. Allow cleanup through 55,000. An ordinary edit reserves ten units. The existing daily 6,000 and per-owner 30/minute checks count attempts separately. Login, throttling, D1 index overhead, other applications, reads, Worker requests and CPU can exhaust shared capacity sooner. Track actual account totals and pause admissions and migration when headroom is unknown. Never enable paid overages.
- A cumulative per-owner estimate stops at 14 MB. It includes rewritten data and can overestimate live storage. Reset clears the estimate. Check actual database size separately. Requests stop at 1,800,000 bytes, with additional serialized row and rollback limits. Uploads use content hashes and 256,000-character parts. The bounded bulk path allows 28 read pages including end checks. Oversize operations need a smaller batch or offline recovery. The old rollback envelope still applies to enablement, bulk mutations and cutover. A later ordinary edit can outgrow that envelope. Recheck before any rollback.
- A confirmed erasure immediately fences the library. Account deletion also revokes sessions in that transaction. The [cleanup job](../../beta/lifecycle.mjs) consumes up to 256 child records at a time, scoped by an immutable job ID. A request can finish a small job. Larger jobs continue on reads or the scheduled handler. A scheduler is required before rollout, especially after session revocation. Exhaustion pauses cleanup until capacity returns. Check the job table before declaring physical removal complete.
- [D1 Free recovery](https://developers.cloudflare.com/d1/platform/limits/) can retain earlier data for seven days. Keep an owner hash and retirement decision for eight days and expire them with scheduled cleanup. This safeguard lives in the database being protected. Preserve a trusted current copy separately **before** any recovery. Never rely on a restored database's own deletion list.

## Authorized rollout only

1. Keep the current Worker and database untouched until approved. Rehearse against a disposable hosted fixture first. Verify Google claim availability, provider behavior on an old login, callback origin, cookie isolation, session expiry, backup, scheduled cleanup and failure alerts. Measure Worker CPU, request counts, D1 reads, writes and storage with representative uploads and history. Stop on any mismatch, excessive cost or missing evidence.
2. Preserve the previous build and every binding and secret. Use direct Google mode with registration closed. Apply only [the candidate schema](../../beta/entities.sql) alongside the existing snapshot and auth tables on the authorized target. The Worker gate is `ENTITY_SYNC=enabled` in Google mode only. Existing snapshots remain on their reader until conversion. Upgraded accounts reject legacy writes, reads and account closure. Never publish the local fixture or give a browser direct database access.
3. Work on one approved account at a time. Finish pending reviews, export a protected portable backup, verify its assets and freeze writes at the recorded revision. The [offline operator functions](../../beta/migrate.mts) require an explicitly supplied trusted database adapter and verified session. No remote execution command is included. Use `migrate` with a verifier that restores through the old handler into an independent empty store. The [synthetic verifier](../../tests/pilot-rollback.mts) demonstrates the contract.
4. The first page freezes the legacy row. Resume only the same fingerprint. Compare all books, order, IDs, links, aliases, progress, history, metadata and hashes. The final transaction checks the exact old payload and revision and replaces it with the verified authority. An interrupted or failed copy stays hidden. Stop and keep the reader available. Resume verification or revert to the verified pre-cutover copy in isolation while writes remain frozen.
5. Verify a second device, a stale client, a lost response, a backward correction and a fresh portable restore. Rehearse `latestRollback` again after edits. Keep admissions closed until the current copy fits and all gates pass. Do not combine this change with a domain or login migration.

## Rollback and incident recovery

Freeze all writers and registrations first. Before any switch, record the latest epoch and sequence and run `latestRollback` against each current owner. Restore the returned payload with a new revision into an empty, separate snapshot destination. Recheck the original tag under the freeze. Compare portable contents and open the restored library with the matching snapshot reader. A changed revision, pending erasure, missing upload, unsupported size or failed restore blocks the switch. Preserve the latest entity data and offer read-only recovery. Turning off the flag alone is unsafe after conversion.

For database recovery, quarantine a separate candidate and revoke its sessions and login attempts. Run `verifyRecovery` with the trusted current source and isolated candidate. It blocks missing or retired owners, changed revisions and unfinished maintenance. Rebuild rejected data from the verified current authority. If current deletion evidence is unavailable, keep access closed. Validate every payload separately, reapply session revocations and check owner mapping before any reopening. Never expose a stale point-in-time copy or restore the original migration seed over later edits.
