# Current editions

Start with [the reader guide](../README.md). The local archive uses IndexedDB. The hosted edition adds Google authentication and optional D1 sync. The [Companion guide](COMPANION.md) covers individual reader grants. Use the [architecture map](architecture/README.md) to identify the active library and the [roadmap](ROADMAP.md) for proposed changes. The [Windows Alpha](DESKTOP.md) embeds React in WebView2 with separate SQLite profiles. See [native verification](development/desktop-alpha.md). The remaining notes describe earlier local SQLite builds.

The [Windows Beta and Web Updates engineering notes](development/desktop-beta.md) cover the local Desktop Beta 4, Web 1.2.0-rc.2 and Companion 0.9.5 candidates. The hosted preview still runs Web 1.2.0-rc.1 with Companion 0.9.4. Windows Alpha remains the public desktop download. See the [Beta migration guide](DESKTOP-BETA.md) before opening an existing profile.

# Historical SQLite release status

The SQLite build is described here. See [the browser beta](BETA.md) for the separate IndexedDB build and release checks.

This is a single-user local build. The core use cases are quick saving, finding a series across names, resuming a specific source, distinguishing opened from completed, correcting progress, archiving and portable recovery. The browser is a client. SQL state lives outside the checkout.

## Decision record

React and TypeScript use a Vite production build behind the same loopback HTTP server as the API. Zod validates records. Sharp decodes and normalizes local uploads. No provider or subscription is required. Dependencies are pinned in the npm lockfile with license metadata.

[Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/) and [D1 local development](https://developers.cloudflare.com/d1/best-practices/local-development/) could support a private deployment. D1 requires consistent local persistence flags across CLI and runtime. Hosted quotas and provider terms would need review even on the [free plan](https://developers.cloudflare.com/d1/platform/pricing/). Using the existing Linux [Node SQLite API](https://nodejs.org/api/sqlite.html) with [public-domain SQLite](https://sqlite.org/copyright.html) keeps transactional asset writes, offline snapshots and a low-volume background worker in one process. Pin Node 24 for now and verify the synchronous database API before changing majors.

Version 1 uses SQLite user_version, a checked singleton JSON aggregate and a separate content-addressed asset table. Writes take an immediate transaction. The design trades whole-document serialization and history growth for simple atomic recovery at personal scale. State is bounded at 48 MB, 5,000 series and 30,000 history entries. Monitor size as edits accumulate. Split into relational tables before scaling or porting to D1. Keep object storage separate if deployed.

## Historical candidate

QRUB-004.2 retains the candidate store and schema. Cover loading is optional and uses a transient server cache. See [daily use](ALPHA.md) and [reader controls](COMPANION.md). See the [private beta decision](BETA.md) for hosted work.

QRUB-004.1 targets a single isolated persistent library. The intake planner validates standalone qrub-1 files and version 1 paired transfers. Decisions bind to the current generation, library state and draft ID. Matching checks series addresses, edition and ownership of other links. Ambiguous names and chapter-only links require review. Changed evidence can be added to existing sources without overwriting corrections, archived records, preferred links or locked artwork. The latest batch supports rollback of unchanged rows. Synthetic rehearsals cover overlap, aliases, stale decisions, capacity rollback, restart, explicit pairing and portable migration. Real data, native browser grants and site-specific navigation still require user testing. No live database transition or hosted service is included.

Gallery uses frame-based motion and a stable root gutter. Cards and List keep explicit reading controls. The extension keeps standalone records separate from each web generation. Web owns paired edits. Browser diagnostics and Linux fixtures establish implementation behavior only. Native Windows permission prompts, real clipboard fidelity and Opera GX remain acceptance gates.

## Data dictionary

- Version 2 adds optional source evidence, panel anchors and transaction receipts. Restore changes generation and clears receipts. A Continue destination and a Latest observation never establish opened or completed progress. Last Read is separate source evidence. The synthetic reconciliation module can lower confidence for possible legacy destination values after preview without subtracting a chapter. Preserve corrections and require revision checks.


- Book identity is an immutable UUID or a namespaced workbook identifier. Title, aliases, notes, favorite, reading status, publication and archive are independent. Imported rows carry an immutable baseline digest.
- Sources use per-book IDs, explicit URLs and edition labels. Resume uses an explicit selection first. An unexpected edition switch asks for a choice. Never synthesize chapter URLs. Opening records activity and an opened pointer. Completion requires its own action. Future location data reserves percent, offset, panel and context.
- Position and latest are nullable strings. Keep zero, decimals and nonnumeric labels. Reliable, comparable positions can enter smart shelves. Exact decimal equality is allowed. For regular integers the distance bands are 0, 1–10, 11–49, 50–99 and 100+. Distances are estimates. Stale, older, missing and incompatible references do not imply zero. An estimate never proves completion. A user must verify edition and reference freshness.
- Observations retain source information and dates when known. History keeps before and after values and revisions. Import events have zero activity time. Undo verifies changed fields against their recorded values. Resolve conflicts by reopening and reviewing.
- Cover state, attempts, deadline, candidates, manual lock, reference and local image ID travel with each record. An upload becomes a metadata-stripped WebP, bounded to 640 by 960. Keep original files separately. Only a SHA-256 key references stored media.
- Theme, language and dismissal of the prompt are device and origin preferences. Switching browser or port can reset them. Online permission belongs to the library and resets to off after restore.

## Provider review · 2026-12-26

[Open Library API guidelines](https://openlibrary.org/developers/api), [Search API](https://openlibrary.org/dev/docs/api/search), [Covers API](https://openlibrary.org/dev/docs/api/covers), [licensing](https://openlibrary.org/developers/licensing) and [Internet Archive terms](https://archive.org/about/terms.php) informed this limited personal integration. Do not crawl covers or use the catalog as a bulk backend. One grouped search of up to eight eligible titles per minute runs only after opt-in. Rate limits are ceilings. Disable the service if usage or rights are unclear. Search requests contain titles and the client IP is visible. A work identifier and exact title allow automatic selection. Other plausible matches require review. A limited search can miss relevant editions.

Cover IDs load via HTTPS from covers.openlibrary.org and narrowly checked archive.org image redirects. The client shows provider attribution in Settings. The server validates public IPv4 answers and pins a connection address per hop. No external image URLs are embedded directly. Open Library ID patterns and strict MangaDex thumbnail paths can load under their respective permissions. The personal candidate also supports a narrow opt-in for saved Asura covers. Other HTTPS references remain inert. No permanent provider image cache or redistribution rights are assumed. Provider images are transient and unavailable after an offline restart. Upload only artwork you may use. Reassess image rights, privacy, hotlink rules, quotas and terms before any wider use.

### MangaDex · Personal Alpha 2

Reviewed the [official API documentation](https://gitlab.com/mangadex-pub/mangadex-api-docs) on 2026-12-26, including usage requirements, search, limitations and cover retrieval. Credit MangaDex. Keep the client personal, free and ad-free. It does not read chapters. Only safe-rated metadata is requested. Cover art is proxied by the loopback service with an identifying user agent. The adapter requests the 256px variant over TLS 1.3 with no redirects, a pinned public address, byte and decoding limits, and no durable image cache. The worker checks every five seconds. Image requests share the provider delay and observe rate-limit headers. Recheck terms before expanding use.

MangaDex starts off. Its trial is limited to five selected books. The other opt-in covers eligible existing and future entries. It never inherits Open Library consent. The server sends a title or a supported series ID, with aliases used locally. Automatic assignment requires a single source ID, corresponding metadata and matching name evidence. Search order and language alone cannot resolve editions. The selected URL occupies the existing restricted reference field with a lock. Pending jobs, throttling and permission live in a private discovery.json sidecar scoped to the library generation. Restoring a portable file resets authorization and omits this sidecar. Historical provider links contain no image bytes.

A small title-only pilot returned candidates for nine of ten queries, including a translated repeat and an empty negative control. Nine top thumbnails decoded. Seven appeared consistent at series level. Two top results pointed to a sequel or another work. No automatic match was accepted. Specific edition and personal-library coverage remain unverified. This is a review aid.

### Verification

Local candidate for UAT. Synthetic profiles covered an empty library, 225 records, restart, backup and restore with local uploads, a two-version round trip, browser interactions and provider stub responses. Headless Chromium measured five balanced columns at 2560 and 1920 CSS pixels. Native Windows Chrome and Opera still require manual evaluation.

## Known limits

The web UI has no account login, encryption or remote sync. The [MV3 Companion](COMPANION.md) has standalone storage and an authenticated loopback interface. Host, Origin, Fetch Metadata and request headers constrain browser access. A local process or someone with filesystem access can still read sensitive material. Keep backups private. Headless Chromium and Windows HTTP checks do not establish native browser compatibility. Human review is still needed for match quality, keyboard and screen reader coverage, real zoom and physical devices.

## QRUB-001.1 baseline

The local MVP is ready for personal evaluation. Early use identified dense large-screen layouts, repetitive jackets, excess borders, weak interaction feedback, technical detail controls and uncertainty labels that need review. The limited provider pilot demonstrated the request and selection path. Practical recognition remains unresolved. See [proposed work](ROADMAP.md).

## Request and storage boundaries

The server serves built entry files and referenced bundles. GET /health reports readiness. GET /api returns a sanitized application view and POST /api dispatches validated actions. POST /api/preview stages a bounded replacement. The media route resolves local content hashes. Browser mutations require the same origin and an application header. Synthetic profiles use temporary directories and random ports. The live profile alone runs the optional lookup worker.

The server checks SQLite and document versions on open and serves version 2. The library table holds the state document and the assets table holds normalized image bytes. Keeping both together allows a restore to commit atomically. Portable JSON avoids machine-specific paths. Separate pointers and edition-aware comparisons prevent an accidental open from becoming a completed chapter. Tests pair data invariants with browser interactions because successful compilation alone cannot establish those behaviors.
