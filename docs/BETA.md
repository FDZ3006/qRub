# Private beta decision

## Next deliverable

Give the second reader a useful trial before building hosted storage. Today they can load a clean unpacked Companion on their own machine, stay in standalone mode, try a permitted collection page and verify the title, source and Continue target before saving. Export and recover locally. The general importer needs a trial on their site. Automatic scroll support currently targets Asura only. Never share a populated browser profile or a personal backup.

**QRUB-005A** should deliver an invite-only web link using Workers Static Assets and Access. Start with a synthetic demo and an optional browser-local library. The current web build depends on a loopback API. Shipping the build folder as-is will fail. Introduce a storage adapter, use IndexedDB transactions and retain the standalone backup review path. Generate the preview in the browser. Keep external covers, third-party requests and hosted pairing off. Distribute the clean extension separately. Avoid shipping the build subdirectory containing extension files in the web assets.

Before an invitation, require the following checks.

- Protect the intended hostname and every asset route with Access. Disable or protect alternate worker and preview routes. Test logged-out, uninvited, invited and revoked sessions. Verify the deployment with synthetic identities before accepting real data.
- Use independent storage per verified subject or restrict the trial to separate browser profiles with synthetic data only. Test account switching and clearing on a shared browser. Explain local persistence, browser eviction, device loss, local deletion and what happens on sign-out.
- Verify zero network transmission of titles, progress, imports and image URLs. Include errors, request paths and logs. Exercise import, duplicate review, edit, offline reload, export and recovery in a fresh profile. Provide a reset that affects the current user only.
- Require explicit approval for deployment, sharing and any billable change. Keep the loopback servers isolated. Roll back by withdrawing the beta route while preserving the documented local export path.

**QRUB-005B** adds cloud sync only if cross-device use warrants it. The current service depends on Node SQLite, filesystem snapshots, Sharp, local locks and process memory for pairing. Design a separate Worker API. Verify authenticated identity on every request using supported Access context or validated JWTs with issuer, audience and time checks. Never trust a browser-supplied owner. Partition books, sources, history, imports and receipts by owner. Use indexed queries, revision checks and transactional batches. Separate media and keep hosted third-party artwork off pending review. Use short-lived, revocable, owner-bound extension credentials and explicit host grants.

Run a two-user matrix covering guessed IDs, stale edits, replay, pairing revocation, offline queues, media access, export, deletion and independent restore. Test quota exhaustion and rollback. The local candidate and original database remain independent. Any future transfer begins with an explicit export and a dry run on a disposable destination.

## Capacity and cost

[Static asset requests](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) are free when served directly. Worker-first routes count against [Workers limits](https://developers.cloudflare.com/workers/platform/pricing/), including 100,000 requests per day and 10 ms CPU per invocation on Free. Check Access eligibility, hostname needs and existing account usage before selecting a deployment. No zero-cost guarantee or paid service is assumed.

[D1 Free](https://developers.cloudflare.com/d1/platform/pricing/) includes 5 million rows read and 100,000 written per day. [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) include 500 MB per free database and a 2 MB row limit. The local aggregate allows 48 MB, so split records before D1. Keep image processing and whole-library validation out of a single Worker request. Check [Access identity validation](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/) for the selected route types. Recheck all limits before provisioning.
