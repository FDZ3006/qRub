# Operations and handoff

## Switching on this workspace

The original checkout is project. The linked Alpha 2 worktree is alpha2 on feat/qrub-002-personal-alpha. The candidate now serves alpha2/build. The preserved Alpha 1 serves project/dist and the existing demo on 4282 still serves alpha2/dist. Leave both dist directories untouched. Each server serves its own built files. Never rebuild a checkout under a running server. The live database is shared by the two versions. Use a single personal writer.

Use http://localhost:4283 for the illustrated preview. From the workspace root, `bash alpha2/run-local.sh --preview` starts a new preview if it has stopped. Its tmux session is qrub-alpha21-preview when started by the local handoff. Stop only that preview before rebuilding alpha2/build. The fixture contains 225 synthetic records. A restart makes a fresh temporary SQLite profile. Refreshing the browser keeps changes within the current run.

The older demo on port 4282 stays independent. The current checkout also supports `bash alpha2/run-local.sh --demo` for sparse synthetic data on 4282 when free. The launcher serves a fresh profile on each demo start. Demo mode never runs online discovery. Keep personal files out of this profile. The preview may already be running in tmux session qrub-alpha2-demo.

1. For the personal switch, export portable JSON in the original Settings, finish pending saves and close old qRub tabs. Leave the demo alone.
2. Run `bash alpha2/run-local.sh` from the workspace root. A busy port stops startup before the database opens. If the original session is running, use `tmux attach -t qrub-personal-4273`, verify the qRub terminal and press Ctrl+C there. If another process owns the port, identify it separately. Repeat the launch command after the original exits.
3. Open http://localhost:4273 and reload. Check the library and preferences before writing. No import, initialization or migration is needed. Keep this terminal open. Stop with Ctrl+C.
4. To return to the preserved build, finish saves, close tabs and stop the candidate. Run `bash alpha2/run-local.sh --baseline`. This checks the clean baseline commit in project and uses the original build. The launcher checks the port, obtains an exclusive workspace lock and checks for another process holding the database. Direct starts of the old checkout do not participate in the lock. Never start them in parallel.

This procedure applies only to schema version 1. It changes the running application and keeps current records. It does not undo edits. The older app treats MangaDex references as restricted links. Its next Alpha 2 start can resume prior Alpha 2 consent for the same library generation. Disable discovery before rollback if desired. For newer schemas use a compatible version and a verified backup.

## Daily use

Open the workspace root. Read the workspace and repository instructions. Run the prepared production build with `npm start` in this repository. The stable state directory is the sibling workspace path `private/runtime/qrub-data/`. Back up before a schema change. Check `/health` for readiness and verify the visible library before making edits. Never repeat ingestion as a startup step.

## Import

The CLI reads a fixed workbook under the private input directory. Run `npm run import` to stage only. Check the aggregate report and private audit, then use `npm run import -- --apply` only when authorized. Stop the app first. A verified workbook copy precedes extraction. The Python reader limits file size, archive expansion, entries and rows, reads hyperlink relationships and cached cells, and never executes formulas. The private audit preserves sheet, coordinates, raw cells, formulas and targets. Do not move it into this checkout.

The master inventory owns series IDs. Category and dashboard views are reconciliation sources. Archived tab IDs are associated by series ID with original links retained. Unassigned rows stay separate. Audit releases, answers and legacy log entries are keyed joins. Original bookmarks remain separate from estimated global positions. Where necessary, an optional private overrides.json maps external IDs to arrays of aliases. Review any new workbook layout and missing caches before applying. Never infer completion, merge by title or fill missing numbers with zero.

A new library promotes validated staging by rename. Existing libraries receive additive transactions after a verified snapshot. A matching baseline skips the record regardless of subsequent personal edits. Changed baselines stop for private review. Resolve the source discrepancy separately and keep manual corrections. Inspect the private audit and existing library on interruption. Do not delete state to force a retry.

## Recovery

Settings writes server-named files to the sibling private exports directory. CSV is a spreadsheet view, with formula prefixes neutralized. Version 1 structured and portable exports are single JSON envelopes. The manifest.json member identifies the format and SHA-256 of the library.json string. The assets map uses SHA-256 keys and base64 normalized uploads. No filesystem paths or compressed entries are extracted. Plain JSON requires every referenced local upload to be available. Portable exports include retained historical uploads. Remote references stay references. Checksums detect damage and do not authenticate the sender. Use only your own trusted backups.

Use the preview to compare counts and overlapping IDs. Cancel by default, or deliberately replace the entire library. An expired or stale preview must be repeated. A verified SQLite snapshot precedes replacement. Images and state apply in one transaction. Online acquisition returns to off. Restart after interruption and inspect counts, references and the last snapshot before editing.

For CLI recovery stop the server. Keep a separate copy of the state directory and use a server-generated export name from the private exports directory. Run `npm run recover -- FILENAME` for a read-only preview and append the exact replacement argument printed by that preview only after verifying its contents. On a new machine, initialize an explicitly empty workspace first, then use a portable file. If the database is damaged, preserve the entire stopped state including sidecars. Use a separate empty workspace with the same runtime and a trusted portable export, or have a verified SQLite snapshot inspected offline. Never overwrite live SQLite files. Protect the original workbook and backups.

## Future work

For a Chromium MV3 companion on Opera and Chrome, begin with activeTab and optional per-site grants. Quick Save should propose a title, source and chapter for manual linking. A future authenticated event endpoint should accept an idempotency key, series and source IDs, edition, observed time, event type and optional viewport or panel context. Ignore duplicate and older pointer events. Separate background availability, accidental opens, rereads and explicit completion. Require opt-in tracking, manual control over scroll restoration, tab batches and bookmark ingestion. Never close tabs automatically.

For a private hosted edition, evaluate Workers Static Assets with normalized D1 records, optional R2 media, personal Google sign-in and revocable long sessions. Recheck quotas, rights, retention and privacy before deployment. General metadata, automatic latest references and visual review mode remain backlog items.

## Version control and source recovery

The QRUB-001.1 source checkpoint is the annotated tag v0.1.0-alpha.1. Recover into a separate parent directory with an authenticated clone at that tag. Check the peeled commit against the private baseline record. Run the synthetic setup first. A checkout cannot restore or downgrade a database. Verify schema compatibility and secure a separate data backup before reconnecting any personal state.

Keep main stable. Use short-lived branches for substantial work, small English commits, documentation updates and annotated milestone tags. Review staged paths and content before committing and review outgoing history before pushing. Verify backups before destructive migrations. Publication, visibility changes, collaborator access, deployment and provisioning each require separate authorization.
