# Changelog

## 0.6.1

- Delete individual series or review a selection across filtered pages. Search by site hostname in the web app and Companion Standalone.
- Deletion removes related history and unused covers while preserving artwork still referenced elsewhere.

## 0.6.0

- Download the local edition and test the reader workflow without an account. The hosted edition supports Google sign-in with a limited number of accounts.
- Find qRub in your tabs with a new wordmark and app icons.
- Companion recognizes more chapter links and separates rating badges from progress. Smart resume requests access per site. Enable cover hosts independently.
- Back up Companion before replacing files in the same folder and reloading the extension. No database migration or repeat import is required.

## QRUB-005B

- Added optional account storage with verified first copy, revision checks, independent browser recovery and account deletion. The demo stays separate.
- Moved storage, demo and session controls into navigation. Companion 0.5.1 labels the transfer destination and retains its standalone copy.

## Earlier pilots

- Started the invite-only browser pilot with a separate demo, browser-local libraries and portable downloads. Added tester instructions and a Chromium check for the compiled Worker and release Companion using synthetic identities.

- Added an isolated persistent web candidate on port 4286 and Companion 0.4.1. Preview standalone backups or paired submissions, check changes by source and undo untouched rows from the last batch.
- Separated source indicators from saved positions and resume links. Added local cover matching by saved image filename, explicit pairing confirmation and offline correction recovery.

- Companion 0.4.0 adds on-demand collection capture, shared saved-page and paste recognition, independent batch removal, local cover matching and editable import review. The new isolated demo uses port 4285. Keep the previous demo and its queues separate.
- Review incomplete matches and verify Windows browser behavior before relying on site compatibility.

- Stabilized dialog layout, added motion levels, Cards, quick status filters and categorized settings.
- Added qRub Companion 0.3.0 for standalone saves, import review, backup, isolated demo pairing and reader checks.
- Added version 2 evidence, transactional receipts, synthetic migration and legacy confidence review. Existing personal libraries stay on the earlier build.

### Personal Alpha 2 · Collection navigation · 2026-12-26

- Paginate sorted results in groups of twenty. Add a continuous option, accessible page controls and a range announcement.
- Keep the media slot stable through missing, loading and broken images. Show a title fragment and a direct cover action.
- Add optional row focus with motion preferences, responsive measurements and independent list mode.
- Distinguish initial reading links, series pages, zero and unknown positions. Group reference controls under an advanced section.
- Isolate the candidate build and add an illustrated synthetic preview. No changes to the database format, matching thresholds or provider consent.

### Personal Alpha 2 · 2026-12-26

- Center the five-column catalog, prioritize favorites and allow device-specific shelf order, visibility, count, density and width.
- Add animated details, touch actions, short text fallbacks and explicit position categories. Keep estimated gaps separate from exact collections.
- Introduce opt-in MangaDex review, a selected trial, safe thumbnail delivery and independent Open Library controls. Match aliases locally.
- Add batch image suggestions, drop and paste, multi-line quick import and inert bookmark previews.
- Add a guarded local launcher, isolated demo and regression tests. Keep SQLite and export version 1. No new dependencies, release tag or remote publication.

## 0.1.0-alpha.1 · Baseline preserved 2026-12-26

The initial Git checkpoint captures the QRUB-001 personal alpha. It includes a bilingual library, multi-source resume, separate opened and completed positions, history, archive, optional artwork review, workbook staging and portable backup. QRUB-001.1 adds recovery and repository guidance and keeps test credentials out of source literals.

This checkpoint has no hosted release. Provider coverage, native browser behavior and accessibility still need evaluation.
