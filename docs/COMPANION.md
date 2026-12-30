# qRub Companion

**Hosted preview with Web 1.2.0-rc.2 and Companion 0.9.5.** Open Updates → Check sources, select the sources and choose **Start checks**. Open Companion on that tab, deselect any unwanted sites and click **Check selected sites**. Approve any missing access. You can close the popup and browse within qRub. Keep the original tab open and visible. To review early, choose **Cancel checks**, then **Review results**. If another review is pending, open it and resolve it first. Reloading ends the session.

**Older versions.** Companion 0.9.4 works with the [mixed Web queue](development/desktop-beta.md#check-all-candidate). Start checks in Updates, open Companion on that same tab, then approve the site you want to check. Keep the popup open. Reopen it to continue interrupted checks. Use the Web review to save selected reports.

On your qRub tab, open Companion → Updates → Show web sources. For supported sites, choose **Check multiple on this site**, select titles and click **Check selected**. Keep the popup open until **Review batch** appears. Confirm the reports in Web. Use Web directly for MangaDex.

This is an unpacked Manifest V3 test build. Use an isolated test profile. The standalone library belongs to that browser profile. Keep it independent of anyone else's web server.

## Transfer to Windows Desktop Alpha

In Standalone, choose **Settings → Export backup**. Open **Settings → Companion → Import Companion** in [Desktop](DESKTOP.md). Select the JSON file and review sources, editions and positions before saving. Desktop leaves the extension and its queue untouched. Web transfers and pairing are separate.

## Update the Web extension

Open Companion on a signed-in qRub Web tab, then check **Settings → Companion → Check for updates**. The authenticated session supplies the current release number during routine checks. The popup remembers notices dismissed for that version. A missing installed version means the extension has not identified itself on this tab. For 0.9.0, start the first upgrade from Web Settings.

Export a backup from Standalone. Download the Web ZIP, replace the files in the active extension folder and click **Reload** in the extension manager. Verify the version and queue. Changing folders or removing the extension can separate you from its saved state. The local package uses the local release ZIP and has no hosted update checks.

## Check for new chapters

Use the package from Settings → Companion for the hosted site. On a MangaDex card in hosted **Updates**, select a language and click **Check MangaDex → Review update**. Save the proposed report in the review dialog. No extension grant is needed for this check.

For other sites use a matching Companion build. Open **Updates** in qRub Web, then choose **Updates → Show web sources** in the toolbar popup. Choose a title and language if available. Check the destination before granting access. Use **Check source → Send for review**, then **Home → Review** on the web.

**Follow in Standalone** saves an independent copy for background checks in this browser. Turn on notifications separately. **Mute** keeps a series quiet. **Stop and forget** clears its check record. See [supported sources, permissions and limits](development/series-updates.md).

## Transfer to the browser beta

Use a separate browser profile and leave the extension in Standalone. Use Import this page on each collection page and confirm the intended items on device. Open the [beta library](BETA.md) at its root, then click the toolbar icon. Choose saved series, check the destination origin and transfer code in web Settings → Companion, and send up to 200 at a time. Close the popup and use Review on Home to inspect changes before saving. The extension keeps its copy. Later edits do not sync. The demo does not accept this transfer. The Companion ZIP marked local in GitHub Releases targets localhost. The web ZIP is for the hosted site. The ZIP downloaded from the hosted app pins its HTTPS origin. Neither adds permanent access to the beta host.

## Install and recover

Extract the ZIP once into a dedicated, stable directory. Open chrome://extensions or opera://extensions, enable Developer mode and choose Load unpacked. Select the folder containing manifest.json. The toolbar popup and the extension options page share the same library. Use the arrow in the popup for a larger window. Chrome for Testing on Linux is the automated target. Check installation, permission prompts, pasting and restart separately in Windows Chrome and Opera GX.

1. Open a regular page and use the toolbar button. Review the title and address, optionally enter a position, then save. Verify private query parameters have been removed. Never save sign-in or signed links. Use Library to correct a position or confirm completion explicitly.
2. In Settings export a backup before updating, uninstalling or switching folders. Keep an independent protected copy. Storage is limited and unencrypted. A profile reset or removal can lose local records. Confirm a restore in a separate empty profile. Restore accepts only standalone backups. Import is additive.
3. For updates, finish sync or export pending work, preserve the old package and replace extension files in the same directory. Use Reload on the extensions page. Check the library and queue before continuing. Only reload compatible earlier packages in that directory. Preserve incompatible state and recover the standalone backup in a separate empty profile with the matching version. Never uninstall to resolve a queue error.

## Import a collection from the current page

1. For a new installation select the folder containing manifest.json. For updates use the existing folder. In standalone mode no pairing is required. Keep the old demo profile separate. Keep earlier folders intact. Finish pending work in its original profile.
2. Open a permitted collection page. Check the active filters, load the desired items and use the extension toolbar popup → Import this page. Repeat for other pages. This reads the loaded main document once, using temporary access. There is no crawl, automatic pagination, account API, cookie collection or network fetch by the importer. Virtualized or filtered lists may be incomplete.
3. Open Import. Check the destination, titles, source links and chapter labels. Manage batches removes one contribution at a time. The repeat count concerns the last remaining batch. Review links and corrections before confirming. A source ratio is an observation, never a confirmed position. An explicit Continue link can point to a different chapter from a manual correction. Caught up records a status at import. Confirmed additions do not mark anything opened or completed.

When a second site lists the same work, change the action to **Add source to…** and select the saved series before confirming. Look under **Suggested** or type part of the name in **Find saved series**. The alphabetical list ignores a leading “The” and accepts partial words. Check the title, site and numbering before confirming. Similar names alone never merge records. Both source links and their observed chapter numbers travel with the series. **Keep separate** creates an independent record. **Skip** leaves the candidate for later.

Page matching uses visible link structure, common series paths and nearby chapter labels. Site changes can cause missed or incorrect matches. Unknown structures and conflicts need review. Verify actual destinations, especially on sites that depend on query parameters. Use the toolbar on the source tab to capture a page. The full extension page is for review.

## Import Inbox

Paste permitted data into Import or select saved page HTML, browser bookmark HTML, CSV or JSON. If the inbox already has rows, expand Paste, file or open tabs. The extension reads a user paste event, never the system clipboard directly. Diagnostics are counts. The input cap is 1.5 million characters or 1.5 MB per file. Stage at most 500 rows per input, keep up to 1,000 unique drafts and confirm at most 200 at once. Storage and byte limits may apply first. Use smaller batches for artwork. Check title, links, positions, editions and selected actions. Skip leaves unresolved entries in the inbox. Discard clears all staged rows. Only selected tabs enter staging. Use the full page for optional permissions. Close the preview to abandon tab selection.

Use UTF-8 CSV with a header and one record per line. A minimal header is `title,url,position`. JSON accepts an array of objects with string fields. Supported optional keys include edition, resume, next, latest, latestUrl, cover and lastRead. Use position for manually confirmed values. JSON inbox exports can be staged again. Web JSON and CSV imports project selected metadata only. Use Web restore for full-fidelity web backups. Use trusted inputs and inspect results. Exact URL matches stay protected. A similar title may need an explicit source choice or a separate record. Review incomplete titles and numbering manually.

| Input | Supported here | Boundary |
| --- | --- | --- |
| Any normal HTTP(S) tab | Explicit editable save and on-demand collection detection | Browser-restricted pages may require manual entry |
| Open tabs | Optional tabs grant, current window, grouped URLs, local selection | No tab closing or background crawling |
| Browser bookmarks | HTML file, titles and links | Separate from site account exports |
| Rich paste | Inert template, links and available labels | Missing links remain unknown. Remote art stays blocked |
| Local demo collection | Active page including eligible local illustrations | Visit each filtered page yourself |
| Asura reader | Optional scroll resume for known series | Chapter completion stays manual |
| Asura bookmarks | User-triggered active-page capture, rich paste and saved HTML | Synthetic layout coverage only. Verify real pages in a separate Windows profile before relying on results |

[Asura terms](https://asurascans.com/terms-of-service/) restrict copying and scraping without permission. The [privacy policy](https://asurascans.com/privacy-policy) provides no verified export integration for this build. Use only data you have permission to transfer. Access to a page does not establish permission to copy or redistribute artwork.

## Local artwork

External image addresses are references. The importer does not fetch external artwork. The web cover control and reader permission are separate opt-ins. For a saved page with relative image paths, expand Manage batches and select matching image files you can use. Matching uses file names. Ambiguous duplicate file selections are skipped. Review thumbnails before confirming. Use Links & corrections for an individual replacement. Local WebP, JPEG, PNG and AVIF images up to 6 MB and 20 megapixels are converted to 160 × 240 WebP thumbnails. Keep originals separately. A standalone backup preserves library records and flattened inbox candidates, without the original batch boundaries.

## Pair with the isolated candidate

The simplest path is [web file import](ALPHA.md) from a standalone 0.4.0 backup. Install 0.9.5 separately for ongoing edits. In Web Settings → Companion create a code. Enter it in extension Settings and approve optional localhost access. Browser match patterns cover localhost across ports. The client and its connection policy target http://localhost:4286 exclusively. Check the profile prefix, counts and destination. Choose Connect only if the web library is ready. The other option submits local books to web review. Standalone storage remains separate. Paired quick saves and page imports also require confirmation on the web.

The server accepts a one-use eight-digit code for two minutes and at most five attempts. Preview provides the profile and count. Confirmation enables catalog access and progress edits. Issuing another code cancels outstanding proposals. Revoke ends active connections. A random installation ID, actual extension origin, library generation and revocable credential are checked. Pair again after 24 hours or a server restart. This assumes a trusted machine and browser profile.

Use Sync to pull web changes. Corrections and explicit completion queue locally before transmission. Receipts commit with mutations. Timed-out events retain their IDs. Automatic retries stop after four failures. Reconnect the same generation to resume. On conflict export queues and park pending changes to reload the web state. Review parked edits manually. Recovery exports exclude credentials and cannot replay changes into a different generation. Submit new imports while connected. Only one preview can be open at once. Completion and position edits require explicit actions.

## Smart resume

Pair first if the series already live in the web candidate. Select Connect only. In Companion Settings choose Ask first, Auto resume or Save only, then Enable smart resume. Select the saved HTTPS site, approve its optional site permission and reload existing reader tabs. The standalone profile can also opt in. The setting is scoped to the active library. Enable additional sites individually. Turning off removes reader grants across profiles. The optional HTTPS pattern allows the browser to request a specific host only when you choose it. Clear scroll history removes the active profile’s points.

Only a unique, unarchived series match can save a point. The main frame observes scrolling after interaction. It uses rendered image geometry and a document percentage fallback. Query strings and fragments are excluded. Up to 300 chapter points persist in the extension profile outside portable backups. The latest chapter link and percentage can appear on Home while paired. That hint lives in server memory until revocation, expiry or restart. Pairing again can republish the last local point. This never alters source links, manual progress or completion.

Scroll and pause briefly, then reopen that chapter. The qRub prompt offers Resume, Start over and Stay here. Auto resume avoids overriding an existing scroll offset. Late site movement, lazy-loaded panels, embedded frames and unusual chapter URLs may affect accuracy. The matcher accepts explicit paths like /komik/example/chapter/4 or /read/example/en/chapter-4 for /manga/example. Use manual progress on unsupported sites.

## Build and validation

Run `npm run build` before `npm run companion`. Vite clears build output. The second step uses Node 24 type stripping and Python's standard ZIP library. It produces build/companion and build/qRub-Companion-0.9.5.zip. Only the explicit runtime inventory is packaged. No provider code or assets are downloaded. With a full compatible Linux Chromium executable in QRUB_TEST_CHROME, run `npm run extension-test` for isolated standalone checks. The headless shell alone is insufficient. See [Playwright extension testing](https://playwright.dev/docs/chrome-extensions), [Chrome permissions](https://developer.chrome.com/docs/extensions/reference/api/permissions), [storage](https://developer.chrome.com/docs/extensions/reference/api/storage) and [Opera testing](https://help.opera.com/en/extensions/testing/).


The collection tests use a copied extension with access to an intercepted test origin. They cover page and file grouping, status and resume evidence, conflicting editions, stale previews, removal, restart, local image matching and undo. The package requests no mandatory site access. The optional site grant persists until removed. These tests do not exercise native grants or a live user account.


Run `node tests/personal.mts` with port 4296 free and QRUB_TEST_CHROME set. It creates a disposable database, remaps the port in a temporary copy, pre-grants localhost and the intercepted reader origin, restores optional permissions and verifies paired flows. Set QRUB_TEST_PACKAGE to an extracted build for package checks. The test never uses the persistent candidate.
