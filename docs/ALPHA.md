# Daily use of the personal SQLite edition

## Import Companion into the personal candidate

Start at http://localhost:4286. Choose Import Companion on the empty home page or under Settings → Companion. Select a standalone qrub-companion.json file up to 15 MB. Preview reads saved books only. The summary excludes inbox and pending edits. Keep your original backup until you verify the result.

Review flagged rows. Compare the series address, edition, actual destination and counts before choosing Save selection. Safe rows start selected. Defer leaves a row for later review. A preview persists locally until applied or discarded. Finish or discard the current preview before sending another one. Reopen Import Companion → Last import to undo entries untouched since the last batch. Check protected edits individually.

Source ratios stay visible even without a saved position. Optionally use compatible Asura ratios as imported positions on new series. A matching latest value or an explicit caught-up ratio is required. Check the source before enabling this. A manually cleared position stays empty. Continue opens the stored destination even if the chapter differs from your correction. A caught-up item without that link opens the series. Reimports can add evidence without replacing the preferred destination. Inspect other records and change the selected link explicitly when needed.

## Browse the collection

Choose **20 per page** or **Continuous scroll**. Search, filters and sort apply to all matching records. A new query, filter or order returns to page one. Use the arrows above the grid or the numbered controls below it. With the keyboard, Tab to a page and press Enter or Space. The next view starts at the result range. Escape closes details and restores focus. Searches stay in memory.

Use Gallery, Cards or List. Settings → Appearance controls density, width and motion. Off, Subtle and Expressive apply to Gallery. Reduced motion keeps a static outline. English and Expressive are the defaults on new profiles. The top-right button switches languages. Existing preferences persist. The older focus and list preferences remain readable.

## Find a series and resume

Search the title or an alias. Choose the cover to open details and Escape to return. Use the reading link to open a saved target. Start reading opens a known starting target for an unpositioned book. Open reader opens another saved reading target. Open series goes to a series page. Zero is a saved position. No progress percentage is inferred. Expand Latest reference and history to check numbering and dates. The separate recorded latest link requires a distinct stored source with matching numbering. Neither link marks a chapter complete. Check the source and edition when switching sites. The activity log distinguishes opened, completed and corrected positions.

Use the position button to edit the value. Expand Edition & confidence before saving an uncertain change. Only confirm completion explicitly. Undo is available after eligible changes. Known positions and numeric estimates have separate filters. Imported evidence can distinguish a forgotten position from uncertainty or a plan to read. Estimated distance needs two comparable integer labels, a shared edition and a non-stale reference. Check the observation date. A distance is a numbering difference and may include skipped releases.

## Personalize Home

Settings → Home layout controls order, visibility, and item count. Use the arrows to reorder. Reset layout keeps your records. Collapse shelves from their headings. Library remains available through navigation. The menu opens smart collections. Preferences belong to this device, browser and origin.

## Add titles

Quick save accepts a single title or HTTP(S) link. For a batch, choose Import titles or bookmarks. Paste one entry per line or select a browser-exported HTML file with ordinary quoted anchor links and plain titles. The preview reads text only. It cannot read a browser profile or site account. The limits are 200 entries and 2 MB per HTML file. Check the links, select new records and confirm. Use individual review for title collisions. Disable online providers before adding titles if you want all later processing to stay offline.

## Change artwork

Use the image button on the card or choose Cover in the menu. Keyboard focus and hover reveal the controls. Touch devices keep them visible. If a candidate awaits review, the cover shortcut goes directly to that review. A text fallback can also indicate a pending or failed image. Check details for status. Pick, drop or paste a JPEG, PNG or WebP up to 6 MB that you may use. Settings → Covers → Upload multiple covers accepts up to 100 files. Review exact filename suggestions, choose other unlocked targets or skip. Apply saves one at a time. If a file fails, earlier saves remain and the remaining rows stay available. Uploaded files are normalized and included in portable backups.

The candidate offers Load covers for supported saved Asura references. This opt-in applies to existing and future matches for this library in the current browser. The loopback service requests visible images from cdn.asurascans.com without browser cookies or referrer. The provider can see the connection IP and requested image paths. It may refuse a request even if the same URL opens in your browser. The server rejects redirects, re-encodes raster images, and reuses at most 64 images in memory for up to 30 minutes per cached response. No remote artwork is added to SQLite or backups. A local upload takes precedence. Settings → Covers lets you retry or turn off loading. Unavailable images retain a stable title fallback.

The candidate keeps catalog search providers offline. In the older online-capable build Settings offers optional MangaDex lookup. Try selected titles first. Confirm a choice only after checking the title, year, language and artwork. Pause or disable online use at any time. Requeue failed lookups after the waiting period. Previously chosen references remain. Open Library works independently. Both services can see your IP. Online images require connectivity. Arbitrary HTTPS image links are text references. See [provider limits](STATUS.md) and [backup instructions](HANDOFF.md).
