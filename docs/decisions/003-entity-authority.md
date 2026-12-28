# ADR 003 · Opt in to per-series sync in isolation

**Status** Implemented behind a server flag. The hosted installation uses entity sync. [Snapshot authority](001-library-authority.md) remains a separate legacy path. The [pilot](../development/sync-pilot.md) measured much smaller progress uploads at the cost of additional rows and indexes.

## Decision

Keep the browser store, portable format and domain model shared. Add an authenticated [Worker handler](../../beta/entities.mjs) backed by [D1 tables](../../beta/entities.sql). Put the revision on a qRub series, independent of URLs and providers. Columns separate aliases, sources, progress, observed chapters and artwork. [Reverse patches](../../src/sync/codec.ts) retain the previous state, including gaps in older history. The verified session determines the owner. The profile header guards against a changed login in another tab.

- Ordinary edits and opening a link run the [domain mutation](../../src/service.ts) against one series. The receipt and revision predicate commit together. Two devices can edit different series. A stale revision on the same series requires review even if its chapter number increases. A backward correction is valid.
- Adds, cover changes, bulk deletion, import review and undo can depend on duplicates, previous events or shared assets. Require the current collection sequence and reconstruct a bounded working copy. Commit changed rows, metadata, tombstones, file parts and the receipt in one transaction. Advance the incremental floor so every reader rebuilds after these operations. This is more expensive than a progress change. A draft or library over the synchronous limits must stay local.
- The [client](../../src/sync/client.ts) validates each assembled collection and rejects inconsistent pages. The epoch and sequence identify a read. A receipt acknowledges one command only. It cannot advance the read cursor. Focus and reconnect check the current authority. Missing account data cannot silently reopen a stale device copy.
- The browser stores one unconfirmed operation per account in IndexedDB under a Web Lock. Retrying uses the original operation ID and epoch. A stalled command blocks further online saves until acknowledged or explicitly discarded. This deliberately limits offline editing. A disconnected active editor can preserve its change, but a new session requires a connection. Retired changes can be downloaded for manual review. They cannot migrate to a new epoch. Independent devices and browser backups remain separate.

An already loaded synced library remains editable during a browser-reported network outage until the original session expires. Cold starts still require verification. On reconnect, verify the session and epoch before delivery. An HTTP rejection or changed identity still locks access.

A conflicting delivery persists a blocked command in IndexedDB. Reloading or refocusing must not resubmit it. For a simple position conflict the editor and library offer **Keep synced position** or **Keep my position**. A local retry is conditional on the current revision in the same generation. Download a copy before discarding other unresolved commands. Never replay a command into a replacement library.

**Save appearance to account** writes the [allowed preferences](../../src/sync/preferences.ts) under the current owner, epoch and previous value. It reserves three budget units and leaves series revisions unchanged. The next head read carries the new preferences even when the series tag stays the same. Device-specific cover grants, folds, continuous scrolling and offline commands stay local.

Keep receipts and tombstones for the active epoch. Rotate before retiring them. Keep history until intentional removal. The current [capacity guard](../maintenance/entity-rollout.md) stops growth conservatively. Never prune history automatically to meet a quota.

## Account boundary

Google sign-in identifies an account by provider subject. Registration uses the explicit open setting and an atomic 20-account ceiling. It no longer depends on the first owner's continued existence. Keep registration closed during initial linking and cutover. The separate link flow still requires the original Access identity.

Deletion requires a new, browser-bound Google transaction, PKCE, state, nonce, verified signature, matching subject, current session and unchanged revision. Request the [Google auth_time claim](https://developers.google.com/identity/openid-connect/openid-connect) explicitly. The claim must be enabled in Google settings. Reject missing, stale or future evidence. Account selection alone cannot authorize removal. A matching proof lasts at most five minutes and is consumed with the deletion decision. A failed or cancelled flow must leave the account untouched.

See the [isolated trial and release gates](../maintenance/entity-rollout.md). Keep any new authority behind the gate until the operator can verify the latest rollback and hosted costs.
