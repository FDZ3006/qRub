# Product direction

qRub helps readers keep comic bookmarks across sites and return to the right edition and chapter. Readers can run the local edition without an account. See the [reader guide](../README.md) for available features and the [architecture map](architecture/README.md) for current storage behavior.

## Foundation

- **Baseline and recovery.** Keep the [snapshot measurement](development/baseline.md) and [edit recovery checks](maintenance/recovery.md) passing as storage changes.
- **Reads and refresh.** Keep revision checks lightweight while detecting expiry, owner changes and deletion. Keep ordinary progress edits small and preserve offline recovery.
- **Per-series sync.** The [entity service](decisions/003-entity-authority.md) is enabled on the hosted site. Test changes in the [isolated preview](maintenance/entity-rollout.md) before release.
- **QRUB-008 and QRUB-009.** The [combined web and Companion candidate](development/series-updates.md) includes per-source chapter reports, public MangaDex metadata, optional local checks and alerts. Validate the same build with the remaining account, Quick save and offline cases from QRUB-007.4. Windows acceptance and release are pending.

## Library and account controls

The web app includes three actions in **Settings → Data & Privacy**.

| Action | Remove | Keep |
| --- | --- | --- |
| Clear library | Series including archives, progress, history and associated files | qRub account and preferences |
| Start fresh | Library and custom preferences | qRub account with default settings |
| Delete account | qRub account and associated data, revoke its sessions | Google account |

Show which device and synced copies are affected, offer an optional export, require proportionate confirmation and reauthenticate for account deletion. Document retention, independent backups and disconnected Companion profiles. Test that an old tab, offline queue or earlier generation cannot recreate removed records.

## Next priorities

1. **Web product maturity (QRUB-007.5B).** Use the combined acceptance results to refine everyday use, onboarding, the landing page, search visibility and the [existing identity](brand/README.md). Expand source support where real examples show a gap.
2. **Optional Windows desktop.** Keep the Wails and Go pilot paused until the web workflows stabilize. Plan the move to Tauri 2, React, Rust and per-profile SQLite before extending the pilot. Verify local backups, recovery and distribution before adding account sync. The web and Companion must continue to work independently.

Hosting, data migration and release decisions remain separate from local acceptance.
