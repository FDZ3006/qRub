# qRub Companion 0.3.0

This is an unpacked Manifest V3 test build. Use an isolated test profile. The standalone library belongs to that browser profile. Keep it independent of anyone else's web server.

## Install and recover

Extract the ZIP once into a dedicated, stable directory. Open chrome://extensions or opera://extensions, enable Developer mode and choose Load unpacked. Select the folder containing manifest.json. The toolbar popup and the extension options page share the same library. Use the arrow in the popup for a larger window. Chrome for Testing on Linux is the automated target. Check installation, permission prompts, pasting and restart separately in Windows Chrome and Opera GX.

1. Open a regular page and use the toolbar button. Review the title and address, optionally enter a position, then save. Verify private query parameters have been removed. Never save sign-in or signed links. Use Library to correct a position or confirm completion explicitly.
2. In Settings export a backup before updating, uninstalling or switching folders. Keep an independent protected copy. Storage is limited and unencrypted. A profile reset or removal can lose local records. Confirm a restore in a separate empty profile. Restore accepts only standalone backups. Import is additive.
3. For updates, finish sync or export pending work, preserve the old package and replace extension files in the same directory. Use Reload on the extensions page. Check the library and queue before continuing. Only reload compatible earlier packages in that directory. Preserve incompatible state and recover the standalone backup in a separate empty profile with the matching version. Never uninstall to resolve a queue error.

## Import Inbox

Paste permitted data into Import or select browser bookmark HTML, CSV or JSON. The extension reads a user paste event, never the system clipboard directly. Diagnostics are counts. The input cap is 1.5 million characters or 1.5 MB per file. Stage at most 500 rows per input and confirm at most 200 at once. Check title, links, positions, editions and selected actions. Skip leaves unresolved entries in the inbox. Discard clears all staged rows. Only selected tabs enter staging. Use the full page for optional permissions. Close the preview to abandon tab selection.

Use UTF-8 CSV with a header and one record per line. A minimal header is `title,url,position`. JSON accepts an array of objects with string fields. Supported optional keys include edition, resume, next, latest, latestUrl, cover and lastRead. Use position for manually confirmed values. JSON inbox exports can be staged again. Web JSON and CSV imports project selected metadata only. Use Web restore for full-fidelity web backups. Use trusted inputs and inspect results. Exact URL matches stay protected. A similar title may need an explicit source choice or a separate record. Review incomplete titles and numbering manually.

| Input | Supported here | Boundary |
| --- | --- | --- |
| Any normal HTTP(S) tab | Explicit editable save | Browser-restricted pages may require manual entry |
| Open tabs | Optional tabs grant, current window, grouped URLs, local selection | No tab closing or background crawling |
| Browser bookmarks | HTML file, titles and links | Separate from site account exports |
| Rich paste | Inert template, links and available labels | Missing links remain unknown. Remote art stays blocked |
| Local demo collection | Active page including eligible local illustrations | Visit each filtered page yourself |
| Local demo reader | Opt-in tracking and per-chapter resume | No external site tracking |
| Asura | Manual save and permitted local input | No direct extraction, crawl, account API or CDN copying |

[Asura terms](https://asurascans.com/terms-of-service/) restrict copying and scraping without permission. The [privacy policy](https://asurascans.com/privacy-policy) provides no verified export integration for this build. Reassess extraction, display, retention and redistribution separately before adding adapters.

## Pair with the demo

Use http://localhost:4284. In Web Settings → Companion create a code. Enter it in extension Settings and approve optional localhost access. Browser match patterns cover ports on localhost. The bridge client targets port 4284 exclusively. Confirm the displayed Demo profile. Connect separately or stage a preview of local imports. The original standalone library stays separate. Visit the sample collection from Web settings and use the popup on each page. Confirm staged rows once and use Sync to pull web changes. Enable Smart tracking and reload the sample chapter before testing resume. On open records an opening. Smart also records a position within the chapter after interaction. No movement alone finishes a chapter.

The server accepts a one-use eight-digit code for two minutes and at most five attempts. Creating a code revokes the previous connection. A random installation ID, actual extension origin, library generation and revocable per-client credential are checked on each request. Credentials expire after 24 hours or a server restart. Pairing is disabled on personal servers. A malicious local process or browser profile compromise is outside this protection model.

The worker serializes writes and persists the event and optimistic library together before transmission. Receipts commit with mutations. Timed-out events retain their IDs. Automatic retries back off and stop after four unsuccessful attempts. Sync retries manually. Refresh or reopen the extension after changes from another view. On conflict export the demo queues, then park the pending changes to reload canonical data. Review parked edits manually before applying corrections. A recovery queue export is for inspection and reconstruction, without credentials or automatic replay to another profile. Reconnect the same profile to retry pending events. New demo runs have different identities.

## Build and validation

Run `npm run build` before `npm run companion`. Vite clears build output. The second step uses Node 24 type stripping, the existing Sharp package for the original icon and Python's standard ZIP library. It produces build/companion and build/qRub-Companion-0.3.0.zip. Only the explicit runtime inventory is packaged. No provider code or assets are downloaded. With a full compatible Linux Chromium executable in QRUB_TEST_CHROME, run `npm run extension-test` for isolated standalone checks. The headless shell alone is insufficient. See [Playwright extension testing](https://playwright.dev/docs/chrome-extensions), [Chrome permissions](https://developer.chrome.com/docs/extensions/reference/api/permissions), [storage](https://developer.chrome.com/docs/extensions/reference/api/storage) and [Opera testing](https://help.opera.com/en/extensions/testing/).
