# QRUB-007.4A · Local D1 pilot

> Historical results. The [integrated trial](../maintenance/entity-rollout.md) supersedes the proposed next steps below. Hosted storage has not changed.

**Decision** Keep the [hosted snapshot path](../decisions/001-library-authority.md) unchanged. The [per-series design](entity-sync.md) recovered interrupted copies and kept owners separate. A full rollout would exceed a free day's write allowance in one of the scenarios below. No real libraries, Cloudflare resources or OAuth accounts are required for the pilot.

## Reproduce

Start with the [Node 24 setup](../DEVELOPMENT_SETUP.md). Run from the repository root in a disposable checkout. The outbox check needs Chromium. Miniflare starts a temporary loopback runtime for the optional measurements.

```sh
npm run typecheck
npm test
node tests/outbox.mts
npm ci --prefix experiments/pilot --ignore-scripts --no-audit --no-fund
node experiments/pilot/run.mts
node experiments/pilot/run.mts --extra-index
node experiments/pilot/load.mts
```

The [optional manifest](../../experiments/pilot/package.json) pins Miniflare 5.20261217.1 and its lock includes workerd 1.20261217.1. This provides local D1 metadata and a Worker RPC boundary without adding a runtime or root dependency. The scripts disable persistence, telemetry and Cloudflare request metadata lookup. They have no remote binding configuration or credential input. Run them only with the supplied fictional data. The optional tools stay outside the application build and normal CI.

## Measured work

The [pilot runner](../../experiments/pilot/run.mts) inserts 67 synthetic series with 100 edits each and no uploads. It interrupts after the third committed page, verifies invisibility and resumes. It then runs 32 progress edits, replays the first receipt, restores the latest state through the existing handler in an empty memory store and resets the synthetic collection. A second owner remains intact. Account deletion is tested on that smaller owner with three series and nine events.

| Operation | Local D1 rows read | Local D1 rows written |
| --- | ---: | ---: |
| Stage, interrupt, resume and verify 6,767 events | 7,496 | 6,976 |
| Apply one 237-byte correction | 14 | 5 |
| Pull the changed series | 6 | 0 |
| Replay a committed command | 3 | 0 |
| Reconstruct all records after the edits | 7,298 | 0 |
| Start fresh after the edits | 20,806 | 6,901 |
| Delete the separate small account | 63 | 17 |

The [meter](../../experiments/pilot/meter.mjs) sums simulator metadata for each SQL result, including statements inside batches. Application-level login and rate checks are excluded here. Recovery queries use 16 rows per page. The pilot issued 73 write batches. The largest serialized statement list was 77,832 bytes. Measured size changes vary with IDs and SQLite page layout.

**Index choice.** Walking the existing primary key by series and descending sequence lets the offline client reconstruct each history chain, then sort the combined log. An extra index on owner and event sequence increased staging from 6,976 to 13,743 writes and each correction from five to six. Allocated growth was about 4.1 MB without it and 5.7 MB with it. Both variants used the same recovery query and validated the same shape of library. Keep the primary key alone unless a new query justifies the cost.

**CPU and latency.** On one Linux x64 run, the median per-edit CPU cost across ten warmed groups of 67 operations was about 0.60 ms on a Node thread including SQLite. Separately, local workerd RPC took about 3.8 ms at the median and 4.7 ms at the 95th percentile across 30 warmed calls. The offline controller used about 3.5 seconds of thread CPU for staging, retry and verification together. Keep that work outside a single request. These figures cannot establish compliance with the [Workers Free CPU limit](https://developers.cloudflare.com/workers/platform/limits/) of 10 ms per invocation.

## Capacity and stop conditions

[D1 Free pricing](https://developers.cloudflare.com/d1/platform/pricing/) includes 100,000 writes and 5 million reads per day across the account. The [database size limit](https://developers.cloudflare.com/d1/platform/limits/) is 500 MB per free database, with 5 GB across the account. These are shared ceilings. Local counts are planning inputs only.

- The [load exercise](../../experiments/pilot/load.mts) used in-memory SQLite for 20 owners with identical book and operation IDs, 300 edits each and 600 extra deliveries. All 6,000 effects appeared exactly once, all 1,340 final positions matched their owner, and all 20 copies round-tripped through the old handler. This checks isolation and correctness without an HTTP rate limiter.
- A separate Miniflare test of the [current two write counters](../../beta/worker.mjs) measured four writes when both buckets were new and two on reuse. For 6,000 ordinary successful edits, a rough envelope is 42,000 to 54,000 writes including those counters. A replay still costs rate checks. Production counts attempts and may throttle sooner. Session maintenance, rejected requests, other applications, files and bulk jobs need additional room.
- Twenty initial copies like the large fixture would cost about **139,520 writes** before normal use. Even storage that fits comfortably can exceed the daily write limit. Avoid concurrent bulk cutovers. Reserve capacity for cleanup and rollback. Pause optional work if usage or the remaining recovery budget is unknown.
- The [offline controller](../../experiments/sync/pilot.ts) allows at most 96 statements and 384,000 serialized bytes per write batch, including its checkpoint. It defaults to a simulation allowance of 16,000 writes per run, reserving two per statement and one final write. It pauses before an unaffordable page. This is a conservative planning rule for this schema. A hosted scheduler would have to share a budget across accounts, retries and concurrent requests. Restarting this script does not enforce a real daily quota.

## Recovery and deletion

1. Reject sources outside the old raw, gzip or encoded limits before staging. Fingerprint the input, preferences and batch format. A stale driver cannot commit the next page after another driver moves its checkpoint. The first transaction stores a hidden root and the checkpoint. Later pages advance the checkpoint atomically with the writes.
2. Reject changed input and keep partial data hidden after a failed page, revoked authorization or failed rollback. Rebuild by keyset pages, compare the entire library and preferences, check portable contents and pass a new snapshot through the [old handler](../../tests/pilot-rollback.mts). Recheck the session and generation before clearing the staging marker. Source and reconstructed export still reside in client memory. A restart can repeat validation work.
3. Preserve history until explicit deletion or a user-approved retention policy. For [maintenance](../../experiments/sync/retention.ts), rotate the generation before forgetting receipts or deletion markers. Clean at most 50 of each per transaction, restricted to the retired sequence range. Stale commands must resync. Newer receipts and deletion markers survive.
4. A failed request leaves pending edits in IndexedDB. After reviewing a confirmed generation change, a client can explicitly discard just the retired profile, owner and generation. A persistent marker prevents an old tab from queuing more edits there. [Browser checks](../../tests/outbox.mts) exercise this through three restarts. This does not remotely erase disconnected devices, independent backups or Companion profiles.

## Release gates still open

The next review should cover account lifecycle and production safety. Separate registration from the first linked owner, require real single-use reauthentication, and test session expiry and restored backups against deletion records. Complete mixed-client rejection, bounded bulk erasure, upload and import handling, and a shared capacity guard. Measure hosted CPU and D1 usage only in a separately authorized disposable environment. Require a verified rollback of the latest revision, including edits after staging. Keep the old reader available and refuse cutover if the latest snapshot no longer fits. The three proposed controls remain experimental. No schema should be applied to an existing database from this directory.
