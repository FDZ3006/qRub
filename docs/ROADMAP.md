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

## Web 1.1 Stable

Web 1.1.1 and Companion 0.9.3 are the stable baseline. Google signup is capped at 20 accounts and public pages stay out of search. See [release notes](../CHANGELOG.md) and [verified coverage](development/series-updates.md). Focus reader feedback on batch chapter checks and translation comparisons. Automate repeat regressions and reserve a full user walkthrough for final release readiness. Reader validation passed for the sidebar, Quick save context, saved WEBTOON PNG covers, Mgeko reports and the extension upgrade. Opera GX remains unverified. Preserve the database and existing browser profiles.

### Check all in Web 1.1.1

The [queue](development/desktop-beta.md#check-all-candidate) reuses fresh reports immediately, shares duplicate lookups and retains results across navigation in the same tab. Verify pacing with a real collection on the hosted site. Keep the shared request caps and inspect throttling across accounts.

### Web 1.2.0-rc.1 and Companion 0.9.4 hosted preview

Start a mixed queue from Updates. Keep direct MangaDex checks available independently. Confirm other sites one at a time in the popup. Review results before saving. Check the handoff on the hosted site during reader testing. Prioritize coverage of existing parsers based on failed public series examples. Keep the original per-site workflow available for older extensions.

### Web 1.2.0-rc.2 and Companion 0.9.5 local candidates

Approve selected sites together and let the original tab run the queue. Verify the [mixed review](development/desktop-beta.md#check-all-candidate) after cancellation and site pauses on the hosted build before promotion. Confirm live Asura behavior separately. A blocked page must leave earlier reports intact.

## Optional Windows desktop

The [Windows x64 Alpha](DESKTOP.md) uses Tauri 2, Rust, the shared React app and SQLite per profile. [Native testing](development/desktop-alpha.md) covers portable recovery, offline edits and Standalone JSON review. Alpha reader acceptance passed.

- **Local candidate** [Desktop 0.2.0-beta.4](DESKTOP-BETA.md) includes reviewed imports, visible releases for unknown positions and quick decimal edits. A single favorite in Continue reading now appears under its heading at full shelf width. Collect reader feedback and verify the regular installer on a clean Windows account before RC. Reopen any regression found in acceptance testing.
- **Progress transfer** lets readers review a portable export, select higher chapters for matching editions and keep the active profile or create a separate copy. Replacing a library requires confirmation and a verified backup.
- **Account sync** remains an [offline experiment](development/desktop-beta.md#optional-sync-experiment). Verify server grants, account revocation, revision checks, replay receipts, recovery and capacity before connecting to live accounts. Keep manual extension updates available.
- **Stable** requires regression, data retention, installer validation and a release readiness review. Prepare onboarding from the GitHub profile through the README and release assets. Check licensing, sensitive data, registration, privacy and service capacity before any separately approved public launch.
