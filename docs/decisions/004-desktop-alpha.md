# 004 · Windows Desktop Alpha

**Accepted for High #3.** The private [Windows Alpha](../DESKTOP.md) uses Tauri 2, Rust and SQLite. The [build and verification notes](../development/desktop-alpha.md) record the native Windows GNU build, limitations and measurements. The initial audit below explains the decision.

## What the pilot proves

The local Wails pilot at 00ad767 branched from a5dffbd. It predates the current Web UI, source reports, review and cover policy. Port the storage contract and tests onto the Stable baseline. Merging the branch wholesale would bring older Web and authentication changes into the release.

- `desktop/main_windows.go` embeds the React bundle in WebView2. It binds a small Go store and a save dialog that refuses overwrites. `desktop/build.sh` cross-builds an unsigned Windows x64 executable from Linux with Go, Wails v2 and modernc SQLite. The pilot recorded Windows sandbox tests including restart and recovery. High #2 inspected source and prior results without running the pilot against existing profiles.
- `desktop/store.go` uses a database per profile, an expected revision and one conditional insert or update. It rewrites a complete document including uploaded artwork up to 64 MiB. This makes recovery simple but amplifies writes and memory use. Native checks cover the envelope. TypeScript validates the full library.
- The pilot takes snapshots while open, syncs a temporary file before rename, and keeps five recent revisions. The primary profile can be created during load, so a missing file can resemble an empty library. Snapshot rotation lacks a verified restore before pruning. Files on the same disk share failure risk. The process mutex alone cannot coordinate two application instances.
- `src/Desktop.tsx` switches profiles through a reload and catches link clicks. A new shell also needs native navigation controls, a profile boundary for webview state, explicit failures for automatic backups and a recovery path independent of the active database. Standalone JSON review was the only Companion connection.

## Decision and costs

| Criterion | Wails 2 and Go | Tauri 2 and Rust |
| --- | --- | --- |
| Windows build | Proven Linux cross-build with the pilot. Recheck the supported release and dependencies before reuse. | Prefer native Windows x64 MSVC, Rust, C++ tools and WebView2. The current Windows check found no Cargo or MSVC commands on PATH. No toolchain was installed. |
| UI and integration | Existing Go bindings, native save picker and SQLite tests. Requires adapting the older bridge. | Same React assets and WebView2. Reimplement the bridge and native tests, limit permissions to the bundled main window and explicitly restrict custom commands. |
| Packaging | The pilot demonstrated a portable executable only. Installer, upgrades and rollback remain untested. | Documented NSIS and MSI paths. Windows packaging still requires verification. Signing and updater infrastructure are separate decisions. |
| Risk | Lowest effort for a first Windows prototype. Retaining it would defer the planned native port. | Higher initial build cost. A narrow bridge and explicit window permissions fit the planned longer-lived Windows app. |

Recommend **Tauri 2, React, Rust and SQLite** on a Windows build host, with WSL retained for the shared Web project. This preserves the planned direction. If a Windows toolchain cannot be approved or provisioned within the existing budget, bring the tested Wails route back for a decision. Do not maintain two shells. There is no comparative startup, memory or binary-size measurement for qRub yet.

See [Wails Windows requirements](https://v2.wails.io/docs/guides/windows/), [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/), [capabilities](https://v2.tauri.app/security/capabilities/) and [Windows installer tradeoffs](https://v2.tauri.app/distribute/windows-installer/). Cross-compiling Tauri from Linux has extra prerequisites and less test coverage.

## Alpha architecture

1. **UI and domain.** Reuse [React](../../src/main.tsx), [domain](../../src/domain.ts), [mutations](../../src/service.ts), [review](../../src/sync/draft.ts), [reports](../../src/releases.ts) and [portable files](../../src/browserLibrary.ts). Select a local adapter at [runtime](../../src/runtime.ts). Inject persistence into [browserStore](../../src/browserStore.ts), retaining IndexedDB for browsers. No hosted subject, account outbox, localhost listener or background service in Desktop.
2. **Native boundary.** Bundle only reviewed local assets. Allow profile list/create/open, revision-checked commit, snapshot list/create/read, file selection and export, and validated external browser links. Resolve generated IDs beneath a dedicated app data root. Deny arbitrary paths, SQL, shell execution, remote navigation and external frames. Validate sizes, versions, profile, generation, revision and asset references before acceptance. Isolate preferences, permissions, drafts and media per profile. Start new profiles with remote covers off. Do not silently send thumbnail requests to the hosted Worker.
3. **Storage and recovery.** Start with one SQLite database per profile, one writer and the pilot's bounded atomic document. Distinguish explicit creation, missing files, corruption, newer schemas and conflicts. Failed or stale writes leave the committed revision readable. Benchmark representative artwork and history before deciding on a separate asset table. Never open the pilot, browser or hosted store in place.
4. **Backups.** Check changed revisions every minute while open, at most one automatic backup per 15 minutes plus a manual action. Verify a staged snapshot by reading it back and validating the library and artwork, publish atomically, then prune to five. Show last success and failures. Restore or import portable Web JSON into a new profile only after preview, reopen and verify counts and media before switching. Leave the previous profile selectable. Offer portable export to another drive. Local data and exports are unencrypted.
5. **Companion.** Import Standalone JSON through explicit additive review with source, edition and duplicate checks. Test 0.9.1 and 0.9.2. Preserve progress and observations independently. Exclude grants, queues and account tokens. Keep browser update notices and manual same-folder Reload. A future desktop helper could verify and stage a ZIP in a new folder. Writing to a live extension folder risks changing identity or damaging a profile, and the app cannot assume which browser or path is active. No automatic replacement, native messaging or pairing in Alpha.

## Sequence and acceptance

- **High #3, Alpha.** Verify the approved build host with a disposable Windows profile first. Implement the adapter, local profiles, offline edits, import review, backup and recovery in that order. Package a private Windows x64 build with checksums, rollback instructions and one installation test. Re-run the Web and Companion suites. Reject unexpected network activity.
- **Alpha exit.** Check empty, 55-title and 225-title libraries, zero, decimals, special labels, conflicting editions, local art and history. Test two writers, interrupted saves, disk-full simulation, invalid checksums, missing primary, unsupported version, backup failure before pruning and profile switching. Reopen on Windows after restore and compare portable round trips. Record startup time, peak memory, save latency and storage near the size limit. Keep a recoverable copy before testing executable replacement.
- **High #4, Beta/RC.** Resolve Alpha findings, repeat failure and recovery tests, verify installer upgrades, uninstall data retention and user-approved integration scope. **High #5, Stable.** Verify clean installation and upgrade, regression, recovery, documentation, distribution and checksums. Three sessions remain a planning estimate contingent on the Windows build and data gates.

Account sync needs its own authentication and conflict design. Automatic updates, tray behavior, provider expansion and changes to Web hosting are outside this decision.
