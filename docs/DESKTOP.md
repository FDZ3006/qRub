# qRub Desktop Alpha 0.1.0-alpha.1

Private Windows x64 preview. Use a sample library first. Keep the original library and an independent portable backup. The app, snapshots and exported documents are unencrypted. Profiles separate collections within a Windows account. Anyone with access to its files can read them.

## Start

1. Get the Windows x64 ZIP and SHA256SUMS from the [Desktop prerelease](https://github.com/FDZ3006/qRub/releases/tag/desktop-v0.1.0-alpha.1). Compare the hash with `Get-FileHash .\qRub-Desktop-0.1.0-alpha.1-windows-x64.zip -Algorithm SHA256` in PowerShell.
2. Extract to a fresh directory. Keep **qRub.exe** and **WebView2Loader.dll** together. Windows needs an installed [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). The Alpha app is unsigned. Windows may warn about the publisher. Stop if the source or checksum is unexpected.
3. Open **qRub.exe**, then **Quick save**. Enter a title, save it, set your position and reopen the app. Links open in the default browser. Upload local covers to see them offline. Desktop makes no thumbnail or chapter requests. No login or local server is required.

## Profiles and backups

**Desktop** opens profile settings. Use **New empty profile** for a separate library. Selecting a profile restarts the app. Finish edits before switching. Each profile has its own SQLite database, cache and preferences. The app has no account sync. The executable folder contains no library.

- **Back up now** saves a verified copy of the current revision. Once a minute while open, qRub checks for changes. Automatic backups wait at least 15 minutes after the last copy. Up to five revisions stay on this PC. If backup fails, check disk space and permissions, retry and check the time shown.
- **Preview restore** shows the title, activity and image counts. **Restore to new profile** leaves the original selectable. The same controls appear if the database is missing or damaged. If the local copies are unavailable, create an empty profile and import an independent portable export.
- **Import & export → Portable JSON** saves the library, history and referenced uploads to a new filename. Save a copy on another drive. JSON without uploads needs the same images to be available locally. CSV is a summary. A portable file excludes Companion review drafts, device preferences and browser state.
- To import a Web or Desktop export, use **Preview JSON in a new profile**, check the counts and choose **Open in new profile**. Verify a few positions and covers after reopening. The previous library remains available in the profile selector.
- In **Companion Standalone**, use **Settings → Export backup**. In Desktop, choose **Settings → Companion → Import Companion**, select the JSON and review sources, duplicates and editions before saving. Import is additive. The extension keeps its own copy. Queues and permissions stay in the browser. Alpha does not pair, update or write to the extension.

## Recovery and rollback

Data lives under `%LOCALAPPDATA%\app.qrub.desktop.alpha`. Close every Desktop window before copying this directory. Preserve the complete directory, including `profiles` and `view`. Never replace a running database. Keep the ZIP and an independent export before trying a newer binary. Extract upgrades separately. If an upgrade fails, preserve new changes separately and use an untouched copy of the prior compatible data and executable. Never downgrade a newer schema in place. This is the first Tauri Alpha. A previous pilot, Web account or browser library remains independent. Removing only the extracted program leaves the local data behind.

A profile is limited to 64 MiB of serialized data including embedded images and history. The Alpha rewrites the whole document and can briefly consume considerable memory. Keep space for SQLite transactions and snapshots. If a save fails, retain the unconfirmed edit, check the current revision and retry only after resolving the problem. A manual edit download is for inspection.

See the [engineering notes](development/desktop-alpha.md) for build steps, verification and limits.
