# Product direction

qRub helps readers keep manhwa, manga, and manhua bookmarks across sites and return to the right edition and chapter. Readers can run the local edition without an account. See the [reader guide](../README.md) for available features and the [architecture map](architecture/README.md) for current storage behavior.

## Foundation

- **Baseline and recovery.** Keep the [snapshot measurement](development/baseline.md) and [edit recovery checks](maintenance/recovery.md) passing as storage changes.
- **Reads and refresh.** Keep revision checks lightweight while detecting expiry, owner changes and deletion. Track the remaining cost of uploading full snapshots.
- **Per-series sync.** The [integrated candidate](decisions/003-entity-authority.md) is available for [isolated UAT](maintenance/entity-rollout.md). Keep the hosted snapshot path until rollback, live Google verification and disposable hosted resource checks pass.

## Library and account controls

The integrated trial includes three actions in **Settings → Data & Privacy**. They are gated separately from the current hosted release.

| Action | Remove | Keep |
| --- | --- | --- |
| Clear library | Series including archives, progress, history and associated files | qRub account and preferences |
| Start fresh | Library and custom preferences | qRub account with default settings |
| Delete account | qRub account and associated data, revoke its sessions | Google account |

Show which device and synced copies are affected, offer an optional export, require proportionate confirmation and reauthenticate for account deletion. Document retention, independent backups and disconnected Companion profiles. Test that an old tab, offline queue or earlier generation cannot recreate removed records.

## Further exploration

- Extend coverage for collection pages and readers with synthetic examples. Keep source, edition, rating, observed chapter and actual progress separate. Verify real permission prompts and resume behavior on Windows Chrome and Opera GX.
- Explore an optional Windows client for offline metadata and scheduled backups once the recovery contract is stable. The web and extension should stay usable independently.
- Check how new readers find qRub and choose between the local and hosted editions. Keep the [existing identity](brand/README.md).

These are planning goals. Changes to hosting, data formats and release channels require separate review.
