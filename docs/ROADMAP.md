# Product direction

qRub helps readers keep comic bookmarks across sites and return to the right edition and chapter. Readers can run the local edition without an account. See the [reader guide](../README.md) for available features and the [architecture map](architecture/README.md) for current storage behavior.

## Foundation

- **Baseline and recovery.** Keep the [snapshot measurement](development/baseline.md) and [edit recovery checks](maintenance/recovery.md) passing as storage changes.
- **Reads and refresh.** Keep revision checks lightweight while detecting expiry, owner changes and deletion. Keep ordinary progress edits small and preserve offline recovery.
- **Per-series sync.** The [entity service](decisions/003-entity-authority.md) is enabled on the hosted site. Test changes in the [isolated preview](maintenance/entity-rollout.md) before release.
- **QRUB-008 and QRUB-009.** [Web and Companion](development/series-updates.md) support per-source chapter reports, public MangaDex metadata, optional local checks and alerts.
- **Web product maturity (QRUB-007.5B).** Landing page, reader guide, search metadata and [existing identity](brand/README.md). Companion 0.9.1 improves collection detection and preserves chapter evidence across linked sites. Hosted readers can check MangaDex from Updates and resolve conflicting positions inside the editor.

## Library and account controls

The web app includes three actions in **Settings → Data & Privacy**.

| Action | Remove | Keep |
| --- | --- | --- |
| Clear library | Series including archives, progress, history and associated files | qRub account and preferences |
| Start fresh | Library and custom preferences | qRub account with default settings |
| Delete account | qRub account and associated data, revoke its sessions | Google account |

Show which device and synced copies are affected, offer an optional export, require proportionate confirmation and reauthenticate for account deletion. Document retention, independent backups and disconnected Companion profiles. Test that an old tab, offline queue or earlier generation cannot recreate removed records.

## Web 1.0 release candidate 2

Home, Library, Activity and Updates have distinct reading and management roles. RC2 adds direct progress controls, scoped reload recovery, opt-in WEBTOON thumbnails and version checks for Companion. Freeze feature work through acceptance. See [coverage and validation limits](development/series-updates.md). Keep registration closed and pages out of search during reader acceptance.

## Next priorities

1. **Hosted acceptance.** Verify real Mgeko reports, saved WEBTOON links, progress corrections and Companion upgrades in the same browser profile. Resolve acceptance defects and repeat data integrity checks. Check the [release notes](../CHANGELOG.md) before stable distribution.
2. **Optional Windows desktop.** Keep the Wails and Go pilot paused until the web workflows stabilize. Compare the existing pilot with Tauri 2 and shared Web components before choosing an architecture. Verify local backups, recovery and distribution before adding account sync. The web and Companion must continue to work independently.

Hosting, data migration and release decisions remain separate from local acceptance.
