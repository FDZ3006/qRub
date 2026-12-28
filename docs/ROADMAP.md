# Product direction

qRub helps readers keep manhwa, manga, and manhua bookmarks across sites and return to the right edition and chapter. Readers can run the local edition without an account. See the [reader guide](../README.md) for available features and the [architecture map](architecture/README.md) for current storage behavior.

## Foundation

- **Baseline and recovery.** Repeat the [snapshot measurement](development/baseline.md) and [recovery checks](maintenance/recovery.md) before changing storage. Next, make size limits visible before a failed save and preserve pending work after an error.
- **Reads and refresh.** Measure redundant requests during focus and edits. An unchanged revision should allow a lighter refresh while still detecting expiry, owner changes and deletion.
- **Sync design.** Evaluate per-series changes against the current [whole-library decision](decisions/001-library-authority.md). Require old-format recovery, conflict handling and rollback before considering migration.

## Further exploration

- Extend coverage for collection pages and readers with synthetic examples. Keep source, edition, rating, observed chapter and actual progress separate. Verify real permission prompts and resume behavior on Windows Chrome and Opera GX.
- Explore an optional Windows client for offline metadata and scheduled backups once the recovery contract is stable. The web and extension should stay usable independently.
- Check how new readers find qRub and choose between the local and hosted editions. Keep the [existing identity](brand/README.md).

These are planning goals. Changes to hosting, data formats and release channels require separate review.
