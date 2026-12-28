# Source compatibility and chapter updates

QRUB-008 and QRUB-009 share one review flow. This describes the hosted web app and Companion 0.8.1. A source is a link on a specific edition of a library record. A matching title alone cannot establish identity. The web library works without the extension. It can display recorded reports, filter by unread reports or confirmed reading position and open the source. The hosted app can check MangaDex on demand. Other providers require Companion.

## Coverage

The table separates tested routes from full site compatibility. Public spot checks used anonymous responses on 2026-12-28. No signed-in collection was used. Sites can change their markup or block automated requests. Use only authorized sources.

| Source | Import and cover | Progress and resume | Chapter checks and evidence |
| --- | --- | --- | --- |
| Generic HTTPS series | Visible cards and supported series paths, image references or Open Graph cover | Explicit labels, unique chapter routes and optional scroll anchors | Numeric links on matching paths. Synthetic HTML including decimal chapters and misleading ratings |
| Ikiru | Card and series path, cover reference when available | Missing last read stays unknown. Match the same slug across manga, komik and series paths | Public series page and synthetic cards. A chapter link is only an observation |
| Asura | Loaded collection cards and linked artwork | Matching reader route and optional scroll anchor | Synthetic collection and chapter routes only. A challenge blocked the public check |
| MangaFire | Followed grid and list fixtures, chapter ratios and image references | Match a unique reader slug. Scroll anchors depend on how the site renders pages | Language-specific read links in fixtures. The public HTML shell lacked the dynamic list. Try Check open page when links are visible |
| MangaDex | Only title UUID links on collection pages, localized metadata and cover relationship | Keep chapter UUID links. No chapter-number inference from a UUID or private reading history | Public API and cover response checked. Pick a translation. Only numeric entries on the matching manga and language in the first ten results qualify |

A URL can still be saved manually when extraction fails. Signed image URLs may expire or stop working after sanitization. Loading a reference needs separate browser consent. Automatic page-number resume, hidden progress, private follow imports and complete coverage of other catalogs are unverified.

## Import evidence

The MangaDex scanner groups title links by UUID and ignores language icons, navigation and unrelated chapter text. A title can be imported without progress. The [API specification](https://api.mangadex.org/docs/static/api.yaml) separates public feeds from authenticated follows and read markers. qRub does not request MangaDex account access.

Library cards show distinct hosts and keep the preferred opening destination. For older Asura imports, Updates can display the total from an equal, positive ratio marked Up to Date on the matching source and edition. This does not rewrite stored records or infer a release from the current reading position.

## Hosted MangaDex checks

Choose a language in **Updates → Check MangaDex** and review the result before saving. The [authenticated endpoint](../../beta/mangadex.mjs) checks the origin and active profile. It accepts a title UUID and supported translation language. The [shared lookup](../../companion/dex.js) uses fixed public API endpoints. No reading position, account identifier or cookies go to the provider. Public results can be cached by title and language for 15 minutes. On cache misses the existing D1 limiter allows six per account per minute, 24 total per minute and 1,200 total per day. Provider refusals and limits surface in the UI. Use manual redirect handling and reject 3xx responses before parsing. The [Workers fetch API](https://developers.cloudflare.com/workers/runtime-apis/fetch/) rejects the error redirect mode on the deployed compatibility date without a newer flag. Standalone scheduling still runs in the browser and can be blocked independently.

Explicitly linking a second site retains separate chapter evidence for each source in the web review. Compare editions before interpreting a chapter number. Import order cannot establish a reading position. Cover references still require the browser's separate image permissions.

## Companion data flow

1. Open **Updates** on the web. In the toolbar popup choose **Updates → Show web sources**. Pick a visible record and confirm the site before **Check source**. The popup uses activeTab on the pinned origin. It does not enumerate other tabs.
2. The [provider module](../../companion/providers.js) restricts lookups to a supported HTTPS series path or the [MangaDex API](https://api.mangadex.org/docs/). MangaDex needs two anonymous requests, for metadata with cover art and for the language-filtered feed. No client secret is needed. Other sources get a single anonymous HTML request. No redirects, browser credentials or referrer are sent. The limits are 8.5 seconds and 2.5 MB per response. The bundled htmlparser2 tokenizer reads links and metadata in a worker without executing markup. The package includes its license and the entities license.
3. **Send for review** opens a draft for **Home → Review**. Check the destination, source, edition and proposed changes. [Review](../../src/review.ts) rejects a stale web report when its original target is gone or different. Identical evidence is deduplicated without its timestamp. An accepted report keeps the reader's position and manual artwork. A language-specific report stays separate. The [web list](../../src/releases.ts) compares only compatible editions and confirmed numeric positions. A higher chapter number does not establish how many chapters are missing.
4. **Mark seen** on the web stores a device-local key scoped by profile, generation and report. Seen state in Companion is independent. Neither action changes reading history.

## Optional local checks

**Follow in Standalone** copies a title, edition and link into that profile. Standalone also supports **Check now**, **Follow** and a visible-page fallback for matching non-API sources. Following is independent of favorites. Choose one browser for checks to avoid repeated requests or notifications across devices. Web deletion cannot remove this independent copy. **Stop and forget** clears the check record. Remove the book separately to erase its saved link. Standalone exports cover library records, excluding schedules and grants.

The [scheduler](../../companion/updates.js) keeps at most 48 check records including one-time results. An alarm checks up to four due records every 15 minutes while the browser runs. Successful checks are due after four hours. Rate limits pause a host for one hour. Repeated failures delay a check for up to 32 hours. Standalone manual retries have a one-minute guard. The web popup has a three-second guard. Revoking a host stops its watches. Results must match the current watch token. Polling uses no server job or D1 writes. Review and save explicitly to share results with the web library.

The first numeric chapter sets a silent baseline. A higher number creates an unseen report. Equal numbers, reuploads and lower numbers do not trigger another alert. Unknown results preserve prior evidence. **Enable notifications** is optional. **Mute** suppresses alerts for one series while checks continue. Clicking a generic notification opens Companion Updates. Browser scheduling and OS delivery vary. The separation of manual and followed checks draws on [CoverMe](https://github.com/Xenian-beep/CoverMe) and its [update checker](https://github.com/Xenian-beep/CoverMe/blob/main/lib/services/update_checker_service.dart).

## Verification and release

Use a clean checkout and a disposable profile. Run the [Companion build](../COMPANION.md), then `npm run beta`, `npm test`, `npm run extension-test`, `npm run beta-test`, `npm run test:sync` and `node tests/updates-browser.mts` with QRUB_TEST_CHROME pointing to full Chromium. The latter uses intercepted pages and counts notification calls. Native prompts and OS delivery need Windows testing.

For a local paired preview of the web and extension, set QRUB_PREVIEW_PORT=4396 for both `npm run companion` and `npm run preview:sync` after building the web app. The [account fixture](../maintenance/entity-rollout.md) has simulated authentication and an in-memory database. Public checks still require consent. The reserved reader.example links require test responses. Keep the preview package separate from any release. For release use the intended HTTPS origin, verify the ZIP and retest fresh Google authentication with a disposable account. Roll back application and extension together, preserve local exports and leave the entity database in place. No schema change is needed.
