# Historical SQLite operations and handoff

These instructions describe specific local worktrees. Do not run these commands to test a browser library, hosted account or extension. For development use [disposable fixtures](DEVELOPMENT_SETUP.md) and the [recovery checklist](maintenance/recovery.md).

## Candidate and isolation

Build from the alpha42 checkout while it is not serving. For an existing 0.4.1 candidate, stop its writer gracefully and run `bash alpha42/run-local.sh --resume-candidate` from the prepared workspace root. This refuses to initialize an absent database. Restart the previous build with the same private directory for rollback. Re-pair after restart. For a new empty installation use `bash alpha42/run-local.sh --candidate` and check http://localhost:4286/health. The default launch also selects this candidate. Keep the original personal writer and older previews unchanged. Never expose this listener through a tunnel or proxy.

The candidate holds a writer lock on its own private/runtime/qrub-candidate-041 directory. It starts empty and reopens the same SQLite database. Keep backups and exports private. Each Companion apply or undo first verifies a local snapshot. The separate intake table holds one pending review, the latest batch undo IDs and a retry receipt bound to the current generation. Preview content and snapshot files can contain sensitive links. Snapshots accumulate locally. Monitor disk space.

Settings → Import & export → portable writes an unencrypted web package to the candidate exports directory. Copy it to a protected location. To rehearse recovery use a separate empty installation, verify the preview counts and assets, then confirm replacement there. Web restore replaces all records and rotates the generation. A portable export excludes intake drafts, undo IDs and client queues. Finish these first. Use Import Companion for additive changes. See [Companion](COMPANION.md) for pairing and recovery.

## Personal transition gate

Keep schema 1 on its existing writer. The candidate requires schema 2. Store.upgrade is limited to disposable fixtures. Before a separately authorized transition, export portable data, stop the writer, preserve the complete original directory and verify a snapshot and independent restore including images. Rehearse migration and selective confidence review on an isolated copy. Validate generation, revisions, counts and relationships. Hold the launcher lock and verify port and database ownership. For rollback stop the candidate and restore the verified original version with its compatible binary. Preserve later changes separately. Never point an older binary at schema 2. No live transition is included here.

## Historical operations

The import and recovery notes below describe protected maintenance procedures. They are outside routine startup and synthetic QA.

## Import

The CLI reads a fixed workbook under the private input directory. Run `npm run import` to stage only. Check the aggregate report and private audit, then use `npm run import -- --apply` only when authorized. Stop the app first. A verified workbook copy precedes extraction. The Python reader limits file size, archive expansion, entries and rows, reads hyperlink relationships and cached cells, and never executes formulas. The private audit preserves sheet, coordinates, raw cells, formulas and targets. Do not move it into this checkout.

The master inventory owns series IDs. Category and dashboard views are reconciliation sources. Archived tab IDs are associated by series ID with original links retained. Unassigned rows stay separate. Audit releases, answers and legacy log entries are keyed joins. Original bookmarks remain separate from estimated global positions. Where necessary, an optional private overrides.json maps external IDs to arrays of aliases. Review any new workbook layout and missing caches before applying. Never infer completion, merge by title or fill missing numbers with zero.

A new library promotes validated staging by rename. Existing libraries receive additive transactions after a verified snapshot. A matching baseline skips the record regardless of subsequent personal edits. Changed baselines stop for private review. Resolve the source discrepancy separately and keep manual corrections. Inspect the private audit and existing library on interruption. Do not delete state to force a retry.

## Recovery

Settings writes server-named files to the sibling private exports directory. CSV is a spreadsheet view, with formula prefixes neutralized. Version 1 structured and portable exports are single JSON envelopes. The manifest.json member identifies the format and SHA-256 of the library.json string. The assets map uses SHA-256 keys and base64 normalized uploads. No filesystem paths or compressed entries are extracted. Plain JSON requires every referenced local upload to be available. Portable exports include retained historical uploads. Remote references stay references. Checksums detect damage and do not authenticate the sender. Use only your own trusted backups.

Use the preview to compare counts and overlapping IDs. Cancel by default, or deliberately replace the entire library. An expired or stale preview must be repeated. A verified SQLite snapshot precedes replacement. Images and state apply in one transaction. Online acquisition returns to off. Restart after interruption and inspect counts, references and the last snapshot before editing.

For CLI recovery stop the server. Keep a separate copy of the state directory and use a server-generated export name from the private exports directory. Run `npm run recover -- FILENAME` for a read-only preview and append the exact replacement argument printed by that preview only after verifying its contents. On a new machine, initialize an explicitly empty workspace first, then use a portable file. If the database is damaged, preserve the entire stopped state including sidecars. Use a separate empty workspace with the same runtime and a trusted portable export, or have a verified SQLite snapshot inspected offline. Never overwrite live SQLite files. Protect the original workbook and backups.

## Next steps

See [Roadmap](ROADMAP.md) for release gates and deferred work.

## Version control and source recovery

The QRUB-001.1 source checkpoint is the annotated tag v0.1.0-alpha.1. Recover into a separate parent directory with an authenticated clone at that tag. Check the peeled commit against the private baseline record. Run the synthetic setup first. A checkout cannot restore or downgrade a database. Verify schema compatibility and secure a separate data backup before reconnecting any personal state.

Keep main stable. Use short-lived branches for substantial work, small English commits, documentation updates and annotated milestone tags. Review staged paths and content before committing and review outgoing history before pushing. Verify backups before destructive migrations. Publication, visibility changes, collaborator access, deployment and provisioning each require separate authorization.
