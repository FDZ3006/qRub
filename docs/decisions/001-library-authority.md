# ADR 001 · Keep browser and account libraries independent

**Status** Recorded from the v0.6.1 implementation. Applies to the browser edition.

## Context

A reader can already have a local library when connecting a second device. Replacing it with an empty collection or combining titles by name can discard progress across translations, editions and source sites.

## Decision

Use one active library per view. Turning on sync copies an existing browser library into a new account snapshot. The client verifies the readback and local revision before switching. On a fresh profile with an existing online collection, the browser can open it automatically. If there is an independent local copy, switching libraries preserves both.

Guard each write with its corresponding revision. A generation identifies a library across replacement. A book revision protects edits to that book. IndexedDB uses a local record revision. D1 uses a separate opaque tag for the entire snapshot. These values are not interchangeable.

## Consequences

A server conflict can occur even for unrelated books. The inactive local copy can become stale. Sync propagates deletions and cannot serve as a versioned backup. The hosted operator can read synced records. A portable export remains the user's independent recovery path.

Revisit the whole-library revision only with evidence on [write size and redundant reads](../development/baseline.md). Any replacement protocol needs mixed-client tests, explicit handling of concurrent deletion and progress corrections, recovery of queued edits, and rollback without cross-account writes. No change of storage format is authorized by this record.

[Client implementation](../../src/browserStore.ts) · [Storage checks](../../beta/library.mjs) · [Conflict regression](../../tests/cloud.test.mts)
