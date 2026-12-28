# QRUB-007.4 · Per-series sync experiment

> Historical results. The [integrated trial](../maintenance/entity-rollout.md) supersedes the proposed next steps below. Hosted storage has not changed.

**Decision:** continue testing one revision per series. Keep the [current snapshot service](../decisions/001-library-authority.md) in use. A progress correction should cost about the same to send regardless of how many other series or history entries a reader has. The tradeoff is more database writes and space.

The [experiment](../../experiments/sync/) runs on a fresh in-memory SQLite database. Its schema, simulated sessions and browser queue have no production entry point. Never apply this SQL to a hosted database. The three controls below are design proposals.

See the [local D1 pilot](sync-pilot.md) for the follow-up measurements, restartable staging and cleanup checks.

## Reproduce with fictional data

Use the [Node 24 setup](../DEVELOPMENT_SETUP.md) and run from the repository root.

```sh
npm run typecheck
npm test
node tests/snapshot-baseline.mts --entities
node tests/outbox.mts
```

The [paired measurement](../../tests/snapshot-baseline.mts) starts both paths with the same deterministic clock and ID stream. It checks raw and gzip seed sizes, verifies the reconstructed collection, and runs nine edit and refresh cycles on the candidate. The [browser test](../../tests/outbox.mts) needs Chromium. It restarts a disposable profile three times, intercepts requests locally and exercises lost responses, invalid receipts, concurrent retries and a reset.

## What changes for a reader

Two devices signed into the same account can independently save changes to different series. A stale edit to the same series stops for review, even if it advances the chapter. A reader can deliberately move backwards. A retry after an interrupted response has one effect. The [regression tests](../../tests/entity.test.mts) also cover failed transactions, account isolation, old clients, deletion, portable recovery and rollback.

| Titles | Edits per title | Current PUT | Proposed command | Pull response | SQLite growth at staging |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 67 | 1 | 15,780 | 234 | 812 | 135,168 |
| 67 | 10 | 79,692 | 236 | 815 | 380,928 |
| 67 | 100 | 717,088 | 238 | 819 | 4,194,304 |
| 67 | 250 | Over budget | 238 | 820 | 11,558,912 |
| 300 | 10 | 355,904 | 236 | 818 | 1,732,608 |
| 1,000 | 1 | 230,052 | 234 | 815 | 1,986,560 |

All sizes are bytes. Each row starts with one add per title and the stated edit history, without uploads. The first edit compares the [current request body](baseline.md) with serialized command and pull JSON. HTTP headers, authentication, acknowledgements and initial downloads are excluded. Each ordinary command stayed below the 5,000-byte target. The largest history exceeded both snapshot limits at 24,764,250 raw and 1,333,849 compressed bytes. The candidate could process that edit locally. This does not establish that the collection can be migrated or rolled back online.

SQLite growth is the difference in allocated pages after loading the seed, including indexes and excluding empty schema pages. At 67 titles and 100 edits each, event JSON alone used 1,787,627 bytes. The existing **entire** compressed seed was 537,706 bytes. Future receipts and uploaded images require additional space. The code paths do different work, so local timings cannot predict network or Worker speed.

### Free tier considerations

- Each measured progress edit changed four SQLite rows (receipt, root, series, event). At 6,000 such edits per day this is 24,000 direct changes before indexes, login, housekeeping, imports and deletes. [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) counts index writes too. The Free allowance is 100,000 rows written and 5 million rows read per day across the account. SQLite change counts cannot substitute for D1 metering.
- Twenty copies of the largest seed would allocate about 231 MB locally. [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) include 500 MB per free database, 5 GB across the account and 2 MB per row. A single bulk reset with thousands of events could also consume much of a day's writes. Measure real row counts, space, CPU and recovery headroom with synthetic accounts before setting pilot limits. Pause imports and retain unsent changes when capacity runs low. No paid services are required to reproduce this experiment.

## Protocol and boundaries

1. The server resolves the owner from a verified session. The harness supplies that identity and simulates revocation. A root tracks a random generation (epoch), change sequence, cursor floor, counts and export metadata. Stable qRub IDs survive changes to source URLs. Separate columns hold series details, aliases, source links and editions, progress, chapter observations and cover references. Unknown language stays unset. All fields in a series share one revision.
2. The [queue](../../experiments/sync/outbox.ts) persists validated commands by profile, owner and epoch in IndexedDB. Web Locks serialize delivery. Remove the oldest item only after a matching receipt. Stop on failure. Acknowledging a write never advances the read cursor. The harness does not integrate optimistic UI edits or purge old profiles.
3. A [command](../../src/sync/protocol.ts) carries a protocol version, operation UUID, epoch, series ID and expected revision. Reusing an operation ID with different contents fails. A conditional receipt insert guards the transaction against changes to the session, generation or series revision. SQLite simulates [D1 batch rollback](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch). A replay returns the original receipt while the same session scope is valid.
4. [Pull](../../src/sync/engine.ts) returns the latest changed state per series, including deletion markers, in sequence order with at most 20 entries per page. Restart from an empty replica after an expired cursor or changed epoch. Keep offline work from the old epoch separate. Never replay it into a fresh collection. The baseline simulates expiry. The pilot tests explicit retirement before cleanup.
5. [History](../../src/sync/codec.ts) stores reverse field changes. A second patch preserves gaps between legacy events. Undo checks the latest event for that series. Staged cover files use owner-scoped content hashes and 256,000-character base64 parts. References include historical covers. Deleting a series removes its history and releases unshared files.

## Proposed Settings → Data & Privacy

Before confirmation, show the signed-in account, selected copy, affected counts, unsent changes and optional export. Cancel on a stale preview. Explain that independent browser libraries, downloaded backups, Companion Standalone and legacy local databases stay separate. A disconnected device can still hold data. It must reconcile before sending any changes.

| Action | Confirmation in the lab | Effect on the selected account |
| --- | --- | --- |
| Clear library | CLEAR | Remove series, archives, progress, history and files. Preserve account and preferences. |
| Start fresh | RESET | Clear the same data and restore default preferences. Keep the account. |
| Delete account | DELETE and recent reauthentication | Remove the qRub account, its synced data and sessions. Leave Google intact. |

[Clear and reset](../../experiments/sync/controls.ts) rotate the epoch. Preferences are simulated. Production needs an explicit list of device and synced preferences. Account deletion uses simulated server evidence for the same owner, session, purpose and epoch within five minutes. Real, single-use reauthentication and expired-session enforcement must precede release. The first linked owner is protected because [registration](../../beta/auth.mjs) still depends on that row. Remove this dependency before making deletion available to everyone.

Disclose the [seven-day D1 Free recovery window](https://developers.cloudflare.com/d1/platform/limits/) separately from active storage. Define a retention period for any other recovery copies and ensure a database restore reapplies deletions and session revocations before reopening access.

## Before a migration

- Keep old reads and exports available. Finish pending Companion reviews first. The [staging rehearsal](../../src/sync/recovery.ts) refuses unsupported metadata, unreferenced files and an occupied snapshot destination. It exercises an empty, separate database. Production needs resumable, byte-bounded batches, bounded export memory, enforceable input limits, upload and import handling, duplicate review and tested interruption recovery. The baseline uses a single batch. The pilot pages writes and reads, with final assembly on the offline client.
- Freeze writes briefly at a verified revision. Rebuild a hidden copy and compare IDs, order, favorites, sources, progress, observations, history, metadata and file hashes. Abort on drift or any mismatch. Test the latest state through portable restore and the old handler in a separate empty database before switching authority. If old limits prevent rollback, hold the switch. Never overwrite newer work with the original seed.
- Require one authoritative writer. Explicitly reject obsolete create, update and account-close requests for migrated profiles. The lab uses triggers to model some of these checks. Test mixed clients, retries, conflicting edits and account changes with the real session layer. Keep the existing portable format.
- Set and test receipt, tombstone and queue cleanup policies. Rotate generations or invalidate old writers before forgetting deletion markers. Bound large purges and account for the 5,000-series and 30,000-event checks. Verify actual D1 costs and rollback on disposable fixtures before any opt-in pilot. No live migration, login change or release is part of this experiment.
