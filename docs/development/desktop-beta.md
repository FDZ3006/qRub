# Desktop Beta and Web Updates candidates

Desktop Beta remains a local candidate. Web 1.1.0 and Companion 0.9.3 ship separately. See the [Windows guide](../DESKTOP-BETA.md) for migration and recovery.

## Storage and rollout

Schema 2 keeps a revisioned index, ordered keys and individually checked rows for books, history and WebP assets. The same image hash uses one row per profile. TypeScript validates the original Alpha document and images. Native code saves a verified snapshot before switching schemas in a transaction. A failed write leaves the prior commit available. A migrated database requires Beta. Keep a separate portable export for recovery.

The index read still assembles books and history. An edit sends changed records, ordering and asset references through IPC. The webview fetches image bytes near the viewport, checks their hashes and generates thumbnails with a 40-entry cache. Import, migration, backup, restore and export still handle a full document. The reconstructed limit remains 64 MiB. Monitor peak memory and backup latency on collections with long histories before increasing any limit.

## Windows measurements

Run `node tests/desktop-scale.mts <empty-directory>` with Linux Node 24. Use a Windows copy of the generated fixtures, the matching loader and Windows Node with Playwright. Run `node tests/desktop-windows.cjs <exe> <directory> <fixture> <mode>` for each of 100, 500, 1000, 5000 and heavy in alpha and beta modes. Omit the last three arguments to run the separate recovery smoke test. The harness uses a new temporary data root for each run.

One paired run on Windows x64, milliseconds except for the last two columns. Each cell shows Alpha → Beta. Flat images are small, distinct 180 × 270 lossless WebPs. Heavy uses 500 distinct noisy 260 × 390 images in a roughly 40.5 MiB document. Each book has a cover. This synthetic sample has no long history.

| Fixture | Import | First open | Load | Edit | Backup | Restore | Largest WebView2 after scroll (MiB) | Largest WebView2 peak (MiB) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 100 | 35 → 34 | 691 → 692 | 4 → 5 | 10 → 10 | 21 → 22 | 29 → 28 | 133 → 133 | 135 → 133 |
| 500 | 44 → 46 | 783 → 936 | 9 → 10 | 22 → 13 | 30 → 39 | 37 → 37 | 152 → 146 | 154 → 146 |
| 1000 | 65 → 63 | 964 → 1016 | 10 → 19 | 23 → 14 | 41 → 64 | 49 → 58 | 168 → 159 | 168 → 159 |
| 5000 | 278 → 281 | 1619 → 2057 | 46 → 87 | 102 → 33 | 153 → 274 | 192 → 170 | 206 → 188 | 222 → 217 |
| heavy | 5038 → 4909 | 4198 → 6128 | 389 → 12 | 1012 → 15 | 1404 → 1462 | 1533 → 1542 | 463 → 418 | 876 → 418 |

Import measures native profile creation including the fixture transfer. Opening includes a profile switch, WebView2 startup and first migration where applicable. Load and edit measure bridge operations on one position, excluding UI rendering. Backup includes full retrieval. Restore reads the snapshot, checks equality and creates a new profile at revision one. Memory is sampled before these last two operations, after reload, opening Library, scrolling and waiting 1.2 seconds. Peaks are process high-water marks. Avoid summing independent peaks or extrapolating to total idle RAM.

The heavy edit payload dropped from 42,420,709 to 55,174 bytes. Native peak working set through scroll was 433 → 352 MiB. For 5,000 flat covers, the edit payload fell from 3,384,118 to 545,674 bytes. Small metadata loads and first opens can be slower. Timing and post-scroll working sets vary between runs.

## Online boundaries

Checks require a reader action. Desktop uses WinHTTP with a fixed HTTPS host and path list, response limits and disabled redirects, authentication and cookies. The new direct dependencies windows-sys and base64 use versions already in Cargo.lock for WinHTTP and IPC image transport. No additional npm dependencies are required. Supported public sources can decline requests or change markup. Desktop has no access to browser session cookies.

Web and Desktop can queue all, filtered or selected eligible sources, cancel, retry failures and review up to 200 titles per import with one source per title. MangaDex checks use the chosen language and a separate sample of up to ten ordered feed entries. Only numeric results from the same title ID qualify. Highest observed is an informational comparison, with a timestamp and partial-result handling. The comparison cannot advance progress or feed Smart Collections. The primary report still requires review. Companion 0.9.3 adds a separate batch per supported site with the existing grants. Keep the popup open until review.

## Optional sync experiment

The [offline model](../../experiments/sync/desktop.ts) and [tests](../../tests/desktop-sync.test.mts) have no production transport. Pairing simulates a short-lived system-browser request with a single-use state, expected origin, profile and confirmed account. Real linkage would require Google sign-in in the default browser, a server-verified session, a one-time exchange bound to the initiating installation and explicit confirmation of both destinations. Never copy browser cookies into Desktop. Disconnect must revoke the grant and stop queued writes.

Compare local and remote changes against a common revision. Hold conflicts, deletions and stale reviews for the reader. Require a verified backup before sending an approved proposal. Keep the same delivery ID across retries and discard pending work only on matching acknowledgement. The experiment uses an in-memory queue and injected backup and delivery callbacks. Production requires durable storage, server revision checks, idempotent receipts, verified restore after interruption, deletion handling and account isolation tests.

The projection includes identity, title, source URLs, edition, progress, status, favorite, latest chapter metadata and a remote cover reference. Private notes, image bytes, thumbnails, caches, settings, backups and history stay local. A synthetic sample with 5,000 titles, one URL and one image link each used about 2.25 MB raw and 294 KB gzip. Snapshot limits are 24,000,000 raw, 1,200,000 gzip and 1,600,000 base64 bytes. This only measures a projection. Validate actual entity reconciliation, history growth, request rates and free service capacity separately. Continue to use portable JSON meanwhile.

## Extension update decision

Keep the current manual backup, in-place replacement and browser Reload flow. Future Desktop assistance could validate an explicitly selected unpacked extension folder, verify an authenticated package and version for the correct target, stage files, preserve the installed path and restore the previous files on failure. Require consent, a Standalone export and post-reload identity and data checks. Do not edit browser profile files. A reliable single click still needs a supported browser reload path and verification across browsers.

## Build and release checks

Follow the [Alpha toolchain procedure](desktop-alpha.md) using the Beta sources. Stage qRub.exe, WebView2Loader.dll, LICENSE, NOTICES.txt and the Windows guide as README.txt. Compile desktop/installer.nsi with NSIS from that directory. The QA define omits registry and Start menu changes. Verify install, reinstall and uninstall under a fresh temporary destination. A regular build must separately verify those integrations, handling of locked files and retention of real user profiles on a disposable account. The installer always keeps data. These local binaries are unsigned.

For a local Web test run the production build, build Companion with no release origin, run `npm run beta` and `node beta/package-local.mjs`. Run tests/updates-local.mts and tests/updates-batch.mts with Node 24 against the extracted site in a disposable test tree with development dependencies. Test the hosted build separately with the Worker fixture. Keep localhost and hosted extension packages separate. Run the standard suite plus tests/desktop.mts, tests/updates-browser.mts, beta-test, extension-test, entity-browser and personal checks. Synthetic provider responses and Chromium do not establish live provider availability or Opera GX compatibility.
