# Product direction

qRub helps readers keep comic bookmarks across sites and return to the right edition and chapter. Readers can run the local edition without an account. See the [reader guide](../README.md) for available features and the [architecture map](architecture/README.md) for current storage behavior.

## Foundation

- **Baseline and recovery.** Keep the [snapshot measurement](development/baseline.md) and [edit recovery checks](maintenance/recovery.md) passing as storage changes.
- **Reads and refresh.** Keep revision checks lightweight while detecting expiry, owner changes and deletion. Keep ordinary progress edits small and preserve offline recovery.
- **Per-series sync.** The [entity service](decisions/003-entity-authority.md) is enabled on the hosted site. Test changes in the [isolated preview](maintenance/entity-rollout.md) before release.
- **QRUB-008 and QRUB-009.** [Web and Companion](development/series-updates.md) support per-source chapter reports, public MangaDex metadata, optional local checks and alerts.
- **Web product maturity (QRUB-007.5B).** Landing page, reader guide, search metadata and [existing identity](brand/README.md). Companion 0.9.2 improves collection detection and preserves chapter evidence across linked sites. Hosted readers can check MangaDex from Updates and resolve conflicting positions inside the editor.

## Library and account controls

The web app includes three actions in **Settings → Data & Privacy**.

| Action | Remove | Keep |
| --- | --- | --- |
| Clear library | Series including archives, progress, history and associated files | qRub account and preferences |
| Start fresh | Library and custom preferences | qRub account with default settings |
| Delete account | qRub account and associated data, revoke its sessions | Google account |

Show which device and synced copies are affected, offer an optional export, require proportionate confirmation and reauthenticate for account deletion. Document retention, independent backups and disconnected Companion profiles. Test that an old tab, offline queue or earlier generation cannot recreate removed records.

## Web 1.0 Stable

Web 1.0.0 and Companion 0.9.2 are the private baseline. Registration remains closed and public pages stay out of search. See [release notes](../CHANGELOG.md) and [verified coverage](development/series-updates.md). Keep Web feature work frozen. Final reader validation covers the sidebar, Quick save context, saved WEBTOON PNG covers, Mgeko reports and the extension upgrade. Preserve the database and existing browser profiles.

## Optional Windows desktop

The [pilot audit and Alpha plan](decisions/004-desktop-alpha.md) recommend Tauri 2 with Rust, the shared React app and SQLite per profile. Wails remains the tested alternative. The architecture and build host await approval. Alpha covers local use, portable recovery, reviewed Companion JSON and a Windows build. Beta/RC and Stable follow after native acceptance. No desktop implementation or account migration ships with Web 1.0.
