# How qRub stores a reading position

Start by identifying the edition, origin, browser profile, account and demo flag. The same title on two screens can belong to independent libraries. The local ZIP runs the browser edition. The older SQLite edition has a different server and recovery process.

| Context | Authority | Entry points |
| --- | --- | --- |
| Local ZIP on localhost:4287 | IndexedDB for this origin and browser profile. Separate demo key. | [Preview server](../../beta/preview.mjs), [runtime](../../src/runtime.ts) |
| Hosted, browser only | IndexedDB keyed by the session subject and library or demo suffix | [Browser store](../../src/browserStore.ts) |
| Legacy snapshot sync | The signed-in owner's revisioned D1 snapshot. Local copy stays independent. | [Transport](../../src/cloud.ts), [Worker](../../beta/worker.mjs), [storage handler](../../beta/library.mjs) |
| Hosted per-series sync and isolated preview | Session-bound series revisions, compact history and device outbox. [ADR 003](../decisions/003-entity-authority.md) | [Client](../../src/sync/client.ts), [Worker](../../beta/entities.mjs), [rollout and recovery](../maintenance/entity-rollout.md) |
| [Desktop Alpha](../DESKTOP.md) | One SQLite document per Windows app profile, revision checked in an immediate transaction | [Native boundary](../../desktop/src/main.rs), [database](../../desktop/src/store.rs), [UI adapter](../../src/Desktop.tsx) |
| Companion Standalone | Extension storage in the current browser profile | [Extension worker](../../companion/worker.js), [reader](../../companion/reader.js) |
| Personal SQLite on localhost:4286 | Local SQLite file and asset table. Pairing targets this edition only. | [HTTP server](../../server/http.ts), [store](../../server/state.ts), [bridge](../../server/bridge.ts) |

## Follow one edit

1. [The UI](../../src/main.tsx) collects a reading position for a particular series. [Domain rules](../../src/domain.ts) distinguish source links, observed chapters and confirmed progress. Opening a page or saving a scroll point cannot establish completion.
2. In the browser edition, [runtime](../../src/runtime.ts) checks the session. A changed subject or expired session locks the view. The demo is excluded from account sync. A timer and visibility events also check the session.
3. [Browser storage](../../src/browserStore.ts) chooses the current authority. Each synced edit starts from a fresh parse of the validated snapshot held in this tab. The client checks the displayed revision and the Worker atomically rejects stale writes. [Mutation rules](../../src/service.ts) check the generation and applicable book revision. [State](../../src/state.ts) records history with full book snapshots, including previous values where applicable.
4. The client validates the result, keeps uploads referenced by books or history, and rechecks authorization before writing. [IndexedDB](../../src/indexedLibrary.ts) compares the local revision inside its transaction. Entity writes send an operation with the expected revision. Legacy snapshot writes send the previous server tag with a compressed snapshot. [Preflight](../../src/snapshot.ts) measures the actual upload before transmission.
5. A refresh checks the current server tag before reusing an accepted snapshot. A different tag requires a validated download. See [refresh policy](../decisions/002-browser-refresh.md) and [measurement](../development/baseline.md).

[Browser library utilities](../../src/browserLibrary.ts) handle archives, validation and local artwork. [Save feedback](../../src/SaveFeedback.tsx) offers manual recovery for unconfirmed edits. [Browser regression tests](../../tests/save.mts) exercise the production bundle against a local fixture.

## Boundaries that matter during review

- **Account access.** [Google sign-in](../../beta/auth.mjs) maps a verified identity to an owner. The Worker supplies the owner to the storage handler. A matching profile header is an additional check. Email, a submitted header or a series ID alone must never select another account. The [deployment guide](../BETA.md) covers session and rollback considerations.
- **Transfer.** Standalone sends selected entries to the open library for [review](../../src/review.ts). Recheck the destination, generation, evidence and duplicates before applying. This copies selected data once. Paired SQLite transfers use a separate protocol. See [Companion](../COMPANION.md).
- **Chapter checks.** [Source reports](../development/series-updates.md) stay separate from progress. Companion holds optional schedules and grants locally. Web updates pass through review.
- **External data.** Treat page content and imported files as untrusted. A rating is insufficient evidence of a chapter. Remote covers are links. Loading them can disclose the reader's IP and image path to the source. Keep grants explicit and test with synthetic hosts.
- **Recovery.** An archive, a sync snapshot and an import draft have different validation rules. See the [recovery matrix](../maintenance/recovery.md) and [storage decision](../decisions/001-library-authority.md).

## Find the right check

| Change under review | Relevant checks |
| --- | --- |
| Identity and cloud isolation | [Google](../../tests/google.test.mts), [Access](../../tests/access.test.mts), [stale writes](../../tests/cloud.test.mts) |
| Save, export and restore | [Browser](../../tests/beta.mts), [SQLite](../../tests/recovery.test.mts), [import versions](../../tests/intake.test.mts) |
| Source recognition and completion | [Reading rules](../../tests/reading.test.mts), [collection import](../../tests/collection.mts), [paired flow](../../tests/personal.mts) |
| Runtime and packaging | [Setup](../DEVELOPMENT_SETUP.md), [dependency review](../development/dependencies.md), [CI](../../.github/workflows/check.yml) |

When changing behavior, update the relevant boundary, tests and decision record together. Describe what was measured, which profiles were synthetic, and which environments remain untested. Record proposed work in the [roadmap](../ROADMAP.md).
