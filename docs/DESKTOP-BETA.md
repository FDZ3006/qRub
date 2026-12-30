# qRub Desktop 0.2.0-beta.4 · Windows x64 test build

This unsigned build uses the same Windows profile directory as Alpha. Close Alpha and export a portable JSON backup before opening Beta. Test on a separate Windows account if you want to leave your Alpha profiles untouched. Compare the download to SHA256SUMS with Get-FileHash in PowerShell. Stop if the publisher warning or download source is unexpected.

## Start

Install the WebView2 Runtime if needed. Choose either the current-user installer or extract the portable ZIP into a fresh folder. Keep qRub.exe with WebView2Loader.dll. Both editions store data outside the install directory. Uninstall keeps profiles and backups. Use the installer again with the app closed to upgrade the program files.

## Profiles and recovery

On first open of an existing profile the app validates it, saves a snapshot and migrates SQLite to schema 2. Older builds cannot open the migrated profile. Keep your independent JSON backup even after a successful migration. Local versions rotate after five snapshots. Use Desktop → Preview restore to recover into a new profile. Do not point an older build at a migrated profile. Files, backups and exports are unencrypted.

The 64 MiB document limit still applies to a reconstructed profile. Import, migration, backup and export can use more memory than ordinary edits. Stop if you see a storage error. Keep the original files and check free disk space before retrying.

## Copy progress from Web

Choose **Desktop → Import & export → Import JSON and review changes**. Select a portable JSON backup. Check the series and image counts, then choose the destination. The preview expires after two minutes. Reopen the file if the library changes.

| Import action | Effect |
| --- | --- |
| Merge into current profile | Select up to 200 changes. Add a series or fill eligible fields. Keep existing covers, notes and reading history. |
| Update progress only | Apply just the selected higher chapters to the active profile. |
| Copy changes to new profile | Open a separate copy of your library with the changes you select. |
| Open in new profile | Open the file alone. Covers missing from the file stay in the original profile. This is the initial choice for an empty library. |
| Replace current library | Replace all series, history and covers in the active profile with the file contents. Requires typing REPLACE. |

Progress requires matching series and preferred source IDs, URL and edition. The local position must be confirmed or imported. Only higher confirmed numeric chapters qualify. Archived, completed and disputed matches are skipped. Check the chapter before accepting, especially when rereading. A verified snapshot precedes changes to the current profile. Nothing is sent back to Web.

**Latest** is a source report. **Set progress** records where you stopped. For decimal positions, use **Edit** when the saved evidence has no unambiguous adjacent chapter.

## Optional online tools

In Updates, expand Check sources. Choose a language, scope and Start checks. Each request contacts a listed host. MangaDex uses the public title ID, a translation and a limited cross-language sample. Highest observed is informational and may be incomplete. For Mgeko choose English. Dynamic pages may need Companion. Review results before saving. For other supported sources, import a Standalone JSON export through Settings → Companion.

In a title’s Cover tab, enter a permitted direct image URL from a supported host. Save an offline copy only if you have permission. The host sees your IP and requested path. You can still upload local images without network access.

Sign-in, automatic cross-device sync and automatic extension updates are not included. Use portable JSON for reviewed transfers. Keep your originals.

## License

PolyForm Noncommercial License 1.0.0. See LICENSE and NOTICES.txt.
Required Notice: Copyright 2026 Zafran (https://github.com/FDZ3006/qRub)
