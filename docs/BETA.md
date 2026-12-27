# qRub hosted pilot

## Google sign-in

[Reader instructions](../README.md#start-reading) cover the hosted app. Direct sign-in uses an external Google web client with openid and email. Sessions use secure host-only cookies. The verified Google subject maps to a stable internal account. Email is for display only. The legacy owner's library retains its original key. See the [transition notes](005C-1.md).

D1 holds accounts, sessions, rate limits and opt-in snapshots. Apply [schema](../beta/schema.sql) and [auth tables](../beta/auth.sql) on a new dedicated database. Keep the existing binding for upgrades. Browser storage is separate. Every snapshot requires a matching session and profile. PUT and DELETE require the exact origin and revision. An account can close only when there is no online library and it is not the pinned owner. Account deletion revokes sessions via a foreign key. Rolling back code must never restore a previous database.

## Local trial

With Node 24 and the locked dependencies installed, run `npm run beta` then `npm run preview`. Use http://localhost:4287/ for an empty library or http://localhost:4287/demo for a separate sample library. The preview binds to loopback and supplies a fixed synthetic session, with one library per browser profile. Do not expose this process. Stop it before rebuilding. The SQLite launchers are independent.

Use `npm run build` and then `npm run companion` in an idle checkout to build the local client and separate extension. Install the unpacked extension in a fresh Chromium profile. Follow [Companion instructions](COMPANION.md) to try local transfer. Use synthetic titles and permitted sample pages. No pairing or account needed for this trial.

Browser data lives in IndexedDB by verified subject and demo flag. Every update compares the current revision inside a read-write transaction. A stale write fails without replacing the last good record. Preferences such as theme are shared within an origin. The web library is authoritative after review. Browser eviction, profile loss or clearing the site can remove data. Use separate browser profiles on shared devices. Anyone controlling the browser profile can inspect its storage. Sign-out and revocation do not erase local data. Export before moving origins, withdrawing access or changing devices. Clearing a library in Import & export affects its current profile and demo flag. A full restore replaces the current collection, with no browser snapshot. Keep an independent portable copy first.

Use Settings → Import & export → Portable JSON. Downloads are unencrypted. Check the browser download manager. Web backups include uploaded covers and reading records. Online artwork stays a reference. Companion scroll points, pending reviews and settings are separate. Plain JSON requires matching assets already present and CSV is a summary. On the Node build a second copy remains in its existing private export directory. No new export directory route exists.

## Release and rollback

1. Keep the live D1 binding, pinned LEGACY_OWNER, BETA_ORIGIN and GOOGLE_CLIENT_ID. Preserve GOOGLE_CLIENT_SECRET and existing recovery secrets. Keep preview URLs off and run the Worker before all static assets. Exclude cookies, OAuth URLs and library data from logs.
2. Set QRUB_BETA_ORIGIN to the exact HTTPS origin for the release build. Run npm run beta to produce dist/site (including the origin-specific Companion archive) and dist/edge/worker.mjs. Deploy only those artifacts. Check that the ZIP is denied to anonymous visitors.
3. Use AUTH_MODE=google with REGISTRATION=closed after the existing owner has linked. Verify the owner's mapping and revision before switching the single hostname from Access to app authentication. Check anonymous denial of /session, /library and files. Verify the redirect to Google, then set REGISTRATION=open for the capped trial. Validate a second identity in its own browser profile.
4. For an incident, close registration or roll back to the compatible Google-only closed version. Closing registration preserves existing sign-ins. Restore the dedicated Access owner gate for maintenance if needed. Never switch back to an Access-only build with readers enrolled. Do not change other applications.

## Verification

Run typecheck, lint, unit tests, build, companion, beta, smoke, browser, extension-test, `node tests/personal.mts` and `npm run beta-test`. Use a full Chromium executable via QRUB_TEST_CHROME for extension runs. By default the beta test grants only loopback in a disposable extension copy. To test release artifacts, export `QRUB_BETA_ORIGIN` with the exact HTTPS workers.dev origin before both `npm run companion` and `npm run beta-test`. This mode pins the extension to that origin and intercepts requests in Chromium with the built Worker, local assets and synthetic signed assertions. The temporary test copy grants the single host. The distributed manifest still uses activeTab. Unset the variable before building local packages. It covers 55 synthetic records, three batches, selected transfer, stale target rejection, review, image and decimal progress recovery, malformed packages, identity separation, demo, per-library reset and lockout. Access tests use locally signed fixtures and mocked public keys. Repeat the release test with QRUB_TEST_GOOGLE=1 for session cookies, account isolation and the exact ZIP. Real Google prompts and toolbar grants require separate acceptance.

## Capacity and cost

[Static asset requests](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) are free when served directly. Worker-first routes count against [Workers limits](https://developers.cloudflare.com/workers/platform/pricing/), including 100,000 requests per day and 10 ms CPU per invocation on Free. Check Access eligibility, hostname needs and existing account usage before selecting a deployment. No zero-cost guarantee or paid service is assumed.

[D1 Free](https://developers.cloudflare.com/d1/platform/pricing/) includes 5 million rows read and 100,000 written per day. [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) include 500 MB per free database and a 2 MB row limit. The hosted pilot uses a smaller capped snapshot. Split records before scaling. The pilot validates compressed snapshots before committing. Large snapshots can hit CPU limits before the byte cap. Keep local backups. Daily application limits of 600 login starts and 6,000 write attempts reduce exposure but do not reserve the account's shared quota. Check [Access identity validation](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/) for the selected route types. Recheck all limits before provisioning.
