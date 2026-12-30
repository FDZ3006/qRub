# Changelog

## Web 1.2.0-rc.2 and Companion 0.9.5

- In **Updates → Check sources**, choose **Check all** or a few sources and select **Start checks**. Open Companion on that tab, choose **Check selected sites** and approve any missing permissions. Close the popup and keep the qRub tab visible.
- If a site blocks requests, its remaining checks pause while other sites continue. Live Asura access may still be restricted. Expand **Skipped** to see unsupported sources.
- Use **Cancel checks** to review completed results early. Choose **Review results** before reloading. If a draft is pending, open it and finish that review first. Checking leaves reading progress unchanged.
- Home shows the Continue reading heading above the banner when the same title is also the only favorite.

## Web 1.2.0-rc.1 and Companion 0.9.4

- Start a mixed queue in **Updates → Check sources**. MangaDex runs directly. For other eligible links, open Companion 0.9.4 on the same tab after **Start checks**, approve one site at a time and keep the popup open. Reopen it to continue. Choose **Direct only** to skip extension checks when both routes are offered. Some sites may return no numbered chapters.
- Review reports before saving. Checking chapters leaves your reading position unchanged.
- See **Latest** on cards even before setting progress. Decimal chapters have a quick edit when the next chapter is uncertain.
- Search waits for the saved view to load after a refresh.

Existing libraries need no migration or reimport. Older extensions retain their manual workflow. Opera GX remains unverified.

## Web 1.1.1

- **Check all** uses recent reports first and checks duplicate MangaDex links once per language. A progress indicator estimates the time left.
- Visit other pages in the same qRub tab while checks run. Keep the tab open and avoid reloading. **Cancel checks** keeps finished reports. **Resume checks** continues the remaining work. Rate limits can pause the queue.
- Review results before saving. A chapter report leaves your reading position unchanged.

Existing libraries need no migration or reimport. Companion 0.9.3 is unchanged and optional for MangaDex. The included extension downloads are the original 0.9.3 packages. Opera GX remains unverified.

## Web 1.1.0 and Companion 0.9.3

- In **Updates → Check sources**, check all eligible MangaDex titles, a selection or the filtered list. Cancel to keep completed reports or retry just the failures. Review up to 200 titles at a time before saving.
- Compare your preferred translation with the highest numbered chapter observed in a limited sample of other languages for the same MangaDex title. The comparison leaves your reading position and Smart Collections unchanged.
- Companion 0.9.3 can check several supported series from one site in a single review. Keep the popup open while it runs.

No database migration or reimport is required. Companion 0.9.2 still works for existing transfers. Opera GX remains unverified.

## Desktop 0.1.0-alpha.1

Private portable Windows x64 build with WebView2, offline edits, independent SQLite profiles, local uploads, verified rotating backups and new-profile restore. Import portable JSON or review a Companion Standalone backup. Read the [Desktop guide](docs/DESKTOP.md) before testing. Keep an independent backup. Web 1.0.0 and Companion 0.9.2 remain unchanged.

## 1.0.0

qRub Web 1.0.0 pairs with Companion 0.9.2. This release is private. Existing accounts remain available and registration stays closed. No reset, database migration or reimport is required.

- Quick save keeps your current search, filters and page. Undo still archives an untouched addition.
- Smart collections fit below the full header in both modes. Storage and demo links sit together at the bottom.
- Supported WEBTOON PNG covers now load alongside JPEGs with your existing thumbnail permission. Availability still depends on the provider.
- In Companion, select English for Mgeko series checks. The chapter number must match both the label and reader link. Review the report before saving. Your reading position stays separate.
- MangaDex checks started from Companion now reveal the result on the Web page.

Choose the **web** Companion ZIP for the hosted site or **local** for the Node.js 24 loopback package. Back up Standalone, copy the matching files into your existing extension folder and click **Reload**. Keep the original extension installed. For a fresh installation use **Load unpacked** on a permanent folder. SHA256SUMS covers all three archives.

The 0.9.1 to 0.9.2 upgrade retained synthetic records in Chrome on Windows and Chrome for Testing on Linux. Opera GX, native permission prompts and signed-in provider data remain unverified. The Desktop proposal is documented separately. This release contains no desktop executable.

## 1.0.0-rc.2

qRub Web RC2 pairs with Companion 0.9.1 for private acceptance. Registration remains closed.

- Return to daily reading on Home and manage the entire collection in Library. Pin smart collections on wide screens, search with **/** and choose the OLED theme in Appearance.
- Adjust reliable chapter numbers directly on cards. Select the number for a correction. Activity offers Undo for eligible changes. Undoing an untouched Quick save moves the title to Archive.
- Compare progress with reported chapters by source in Updates. Mark seen affects the notification on this device only. Companion handles additional Mgeko chapter labels without treating unread counts as chapters.
- Reload the same tab to resume the current view. Apply multiple cover permissions at once. For supported WEBTOON thumbnails, review and enable the host again in Settings → Covers. The hosted service now receives the public thumbnail path with permission. Availability varies by provider.
- Check Companion in Settings. Open the extension on the signed-in tab to report its installed version. Version 0.9.0 requires one manual upgrade before notices are available.

Choose **web** for the hosted site or **local** for the Node.js 24 loopback package. Back up Standalone, extract the matching ZIP into the current extension folder and click **Reload** in the browser extension manager. Keep the extension installed. For a fresh install use **Load unpacked** on a permanent folder. SHA256SUMS covers all three release archives.

## 1.0.0-rc.1

This pre-release pairs qRub Web with Companion 0.9.0. Choose the **web** extension for the hosted site or **local** for the loopback package. Preserve your extension folder and back up Standalone before replacing files and reloading. A separate folder can create an independent extension profile.

- Review per-source chapter reports, filter unseen updates and compare them with confirmed reading progress. Optional Companion follows and alerts run in the browser.
- Import more collection layouts, retain WEBTOON title IDs and separate chapter links from series. Search across titles and aliases before linking sources.
- Use hosted MangaDex checks and opt-in thumbnails. Chapter reports never advance your reading position.
- Sync per series, review conflicts, export portable backups and manage account data in Settings.

Known limits include changing site layouts, provider restrictions, hidden progress and browser-specific permissions. Verify real bookmarks and cover delivery before replacing your original collection. The hosted rollout keeps existing accounts and registration stays closed. No database migration or reset is needed for this update.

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
