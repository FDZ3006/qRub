# ADR 002 · Reuse accepted browser snapshots by revision

**Status** Accepted for browser sync. The [authority and recovery rules](001-library-authority.md) still apply.

## Decision

Keep one validated JSON snapshot and the current view in memory per active account store. A mutation parses a separate working copy. Promote the serialized bytes only after the Worker accepts the previous revision and returns a new tag. An edit that failed validation, lost its response or conflicted cannot become the cached snapshot. Preserve the full readback check when enabling sync.

Coalesce paired visibility and focus events. Only concurrent session lookups can share a promise. A refresh must verify the session and check the server revision even if the tab has a copy. Reuse the projection only on a matching tag. Fetch and validate a changed snapshot. On confirmed deletion, reset the selection to the independent browser copy. Never treat a network error as a missing library. A change of user or expiry locks the page. A temporary session lookup failure hides the editor until the same session owner is verified within the original expiry window.

## Trade-offs

Each open tab retains serialized JSON in memory. This removes redundant transfers and parsing on unchanged focus. It still costs a revision query, and a stale edit may upload its body before the server rejects it. The server remains responsible for checking identity and revision on every write. A future per-record sync design must cover edits to different books, concurrent deletion, retry after a missing receipt and mixed client versions.

Run [the synthetic benchmark](../development/baseline.md) and [recovery exercises](../maintenance/recovery.md) when changing these boundaries.
