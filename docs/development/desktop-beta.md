# Desktop Beta and Web Updates candidates

Desktop 0.2.0-beta.4 remains a local candidate. The hosted site runs Web 1.2.0-rc.2 with Companion 0.9.5. Windows Alpha remains the public desktop download. See the [Windows guide](../DESKTOP-BETA.md) for migration and recovery.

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

### Beta 2 follow-up

One further Windows x64 run used the same synthetic fixtures. Times include migration on first open. Other tests ran on the same machine, so small changes are inconclusive.

| Fixture | First open (ms) | Load (ms) | Edit (ms) | Backup (ms) | Restore (ms) | Largest WebView2 after scroll (MiB) | Largest WebView2 peak (MiB) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 5,000 flat covers | 2,106 | 103 | 38 | 259 | 165 | 186 | 216 |
| 500 noisy covers | 7,339 | 12 | 17 | 1,453 | 1,468 | 417 | 417 |

First migration of a large document remains expensive. A reviewed import also reads full images and can create a separate profile. Leave room for a snapshot and a second copy.

## Online boundaries

Checks require a reader action. Desktop uses WinHTTP with a fixed HTTPS host and path list, response limits and disabled redirects, authentication and cookies. The new direct dependencies windows-sys and base64 use versions already in Cargo.lock for WinHTTP and IPC image transport. No additional npm dependencies are required. Supported public sources can decline requests or change markup. Desktop has no access to browser session cookies.

Web and Desktop can queue all, filtered or selected eligible sources, cancel, retry failures and review up to 200 titles per import with one source per title. MangaDex checks use the chosen language and a separate sample of up to ten ordered feed entries. Only numeric results from the same title ID qualify. Highest observed is an informational comparison, with a timestamp and partial-result handling. The comparison cannot advance progress or feed Smart Collections. The primary report still requires review. Companion 0.9.3 adds a separate batch per supported site with the existing grants. Keep the popup open until review.

### Windows connection regression

On the test machine, default WinHTTP and explicit TLS 1.2 failed during the secure connection to MangaDex. Offering TLS 1.2 and 1.3 succeeded. The transport retries option selection with 1.2 only if Windows rejects the combined option. Certificate verification and network boundaries stay in effect. Native diagnostics use the failure stage and Windows error number or HTTP status. The UI distinguishes secure connection, DNS, timeout, rejected request, rate limit and empty results.

For an opt-in check on a permitted public example, run the Windows harness with arguments `<exe> online <public-title-uuid>`. The signed-in browser and reader profiles are outside the test. A native run obtained the primary and higher translated chapter, reviewed the report, saved and refreshed the cover, then rendered it from local storage after restarting. The test position stayed at 17.5 throughout.

## Check all candidate

Web 1.2.0-rc.2 and Companion 0.9.5 are hosted preview builds. The popup requests missing access for the selected sites together. An isolated script in the originating document drives the approved queue one URL at a time. Closing the popup or restarting the extension worker between requests preserves the queue. Keep the qRub tab visible. Jobs expire after one hour. Older extensions retain per-site controls.

A refusal, challenge, rate limit, permission denial or three consecutive matching failures pause the remaining work for that site. Other approved sites can finish. Check **Skipped** for unsupported sources. Cancel to review completed results early. Resume unfinished checks separately from retrying failures. A confirmed pending draft can be reopened. No report is applied before confirmation.

Run `npm run build`, `npm run companion` and `npm run beta` without a release origin. Then run `node tests/updates-scale.mts` for the synthetic D1 review, `node tests/check-driver.mts` with a full Chromium build for popup and worker recovery, and `node tests/home-layout.mts` for shared shelves. The 111-source fixture had 110 eligible sources. One simulated Asura refusal paused 54 more and the remaining sites completed. Review opened with 46 proposals. Live Asura chapter extraction remains unverified.

The queue groups a public title ID and language within a profile and generation. Each source retains its own edition when staged for review. Fresh local results skip pacing. A missing comparison stays partial and uncached. Uncached starts are spaced by 3.45 seconds on Web. A 429 increases spacing and honors Retry-After with jitter and at most two automatic retries. Longer waits or exhausted retries pause the outstanding work. Cancellation keeps completed rows. Navigation inside one tab keeps the job alive. Reload, lock, sign-out and collection replacement end it. No background scheduler is added.

The account allowance remains 18 uncached MangaDex checks per minute. The shared ceilings remain 24 per minute and 1,200 per day. A full miss costs up to three provider requests. A second active queue can encounter throttling. Test shared counters with two synthetic accounts and monitor rejections after deployment. A rollback can restore the previous Web bundle and Worker without migrating reader data.

Run `node tests/check-scale.mts` from the checkout. One wall-clock run used the real queue and Worker counters with synthetic provider responses. It excludes internet latency and competing traffic.

| Fresh local results out of 33 | Worker checks | Simulated upstream requests | HTTP 429 | Time |
| --- | --- | --- | --- | --- |
| 33 | 0 | 0 | 0 | under 1 ms |
| 17 | 16 | 48 | 0 | 52.675 s |
| 0 | 33 | 99 | 0 | 111.333 s |

The hosted build also passed the isolated Google session and library fixture with Companion 0.9.2 and 0.9.3 from the corresponding release tags. The 0.9.4 build passed the same fixture. A delayed library read checks that the search field remains disabled until the saved view is restored. Direct MangaDex checks require no extension. The same benchmark on the mixed-queue candidate took under 1 ms, 52.673 s and 111.341 s respectively, with identical request counts.

Companion 0.9.4 adds per-site approval for Web selections. The popup checks the pinned active tab, origin and document. Web checks the session, profile, generation, ticket, job, language and per-request nonce. The popup receives site counts, then one approved public series URL at a time. It uses the existing per-host permissions and worker rate limits. Closing the popup stops the loop. Reopen it from the same tab to continue. An expired job can be cancelled and resumed. Cache entries expire after 15 minutes. Saving still requires review. A recognized URL can yield no numbered chapter on a dynamic or unsupported page.

Run `node tests/updates-browser.mts` against the local Web and extension builds for the two-site handoff and session checks. Run `node tests/companion-upgrade.mts <old-directory> <new-directory>` with unpacked builds of the same edition to verify extension identity and a synthetic Standalone record across restart.

## Reviewed progress transfer

The [portable workflow](../DESKTOP-BETA.md#copy-progress-from-web) only runs on Desktop. A two-minute preview is tied to the active generation, revision and token. The app recomputes the eligible set and rejects a stale, duplicate, invalid or oversized selection as a whole. The selected chapters produce local progress events. The native bridge verifies a snapshot before applying changes in place or creating a merged copy. In-place writes compare the snapshot with the full original document inside an immediate SQLite transaction. Only explicit replacement rotates the active generation. Tests force a storage failure and a process exit before commit. Tests cover backup failure, retained local art and notes, and a restart with both profiles available. For Windows pass `<exe> transfer <first.json> <second.json>` with two synthetic portable files from one series at 17.5 and 19.5. Include a locked WebP asset in the first and omit it in the second.

## Optional sync experiment

The [offline model](../../experiments/sync/desktop.ts) and [tests](../../tests/desktop-sync.test.mts) have no production transport. Pairing simulates a short-lived system-browser request with a single-use state, expected origin, profile and confirmed account. Real linkage would require Google sign-in in the default browser, a server-verified session, a one-time exchange bound to the initiating installation and explicit confirmation of both destinations. Never copy browser cookies into Desktop. Disconnect must revoke the grant and stop queued writes.

Compare local and remote changes against a common revision. Hold conflicts, deletions and stale reviews for the reader. Require a verified backup before sending an approved proposal. Keep the same delivery ID across retries and discard pending work only on matching acknowledgement. An optional journal stores the approved payload before delivery. Tests use a disposable SQLite database, close and reopen it after losing a receipt and retry the same operation against a simulated idempotent server. A stale writer, wrong owner, disconnect or mismatched receipt cannot silently consume the pending work. A synthetic 5,000-title projection measured 2,248,951 bytes before compression and 294,320 bytes compressed. Long histories, personal notes and local images are outside that estimate.

The journal has no production wiring. A real rollout requires authenticated pairing and revocation, server-side revision and receipt enforcement, protection of local queued data, deletion handling, recovery tests and a service capacity review.

The projection includes identity, title, source URLs, edition, progress, status, favorite, latest chapter metadata and a remote cover reference. Private notes, image bytes, thumbnails, caches, settings, backups and history stay local. A synthetic sample with 5,000 titles, one URL and one image link each used about 2.25 MB raw and 294 KB gzip. Snapshot limits are 24,000,000 raw, 1,200,000 gzip and 1,600,000 base64 bytes. This only measures a projection. Validate actual entity reconciliation, history growth, request rates and free service capacity separately. Continue to use portable JSON meanwhile.

## Extension update decision

Keep the current manual backup, in-place replacement and browser Reload flow. Future Desktop assistance could validate an explicitly selected unpacked extension folder, verify an authenticated package and version for the correct target, stage files, preserve the installed path and restore the previous files on failure. Require consent, a Standalone export and post-reload identity and data checks. Do not edit browser profile files. A reliable single click still needs a supported browser reload path and verification across browsers.

## Build and release checks

Follow the [Alpha toolchain procedure](desktop-alpha.md) using the Beta sources. Stage qRub.exe, WebView2Loader.dll, LICENSE, NOTICES.txt and the Windows guide as README.txt. Compile desktop/installer.nsi with NSIS from that directory. The QA define omits registry and Start menu changes. Verify install, reinstall and uninstall under a fresh temporary destination. A regular build must separately verify those integrations, handling of locked files and retention of real user profiles on a disposable account. Beta 2 and Beta 3 exercised registration under isolated registry keys and shortcuts in the current test environment. Install, upgrade from earlier program files, reinstall, locked EXE and DLL rollback, and uninstall passed. All seven Beta 2 and thirteen Beta 3 synthetic profile and recovery files retained their hashes after uninstall. Beta 4 passed install, reinstall and uninstall with the QA define in a temporary directory. The installed binary matched the portable build. A clean Windows account with the default names remains a release check. These local binaries are unsigned.

For a local Web test run the production build, build Companion with no release origin, run `npm run beta` and `node beta/package-local.mjs`. Run tests/updates-local.mts and tests/updates-batch.mts with Node 24 against the extracted site in a disposable test tree with development dependencies. Test the hosted build separately with the Worker fixture. Keep localhost and hosted extension packages separate. Run the standard suite plus tests/desktop.mts, tests/updates-browser.mts, beta-test, extension-test, entity-browser and personal checks. Synthetic provider responses and Chromium do not establish live provider availability or Opera GX compatibility.
