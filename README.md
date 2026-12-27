# qRub · Quick Reading Hub

A local reading library for saving links and tracking reading positions across editions. Find a title by alias, resume on its original site and correct a position without marking a chapter complete.

## Start here if you received a beta invite

The invite includes a private link. You can try the web app without installing anything or running a server. Use a regular Chrome profile on your own device. **Your collection stays in this browser profile.** Signing in elsewhere opens a separate library.

1. Open the link, enter the invited email address and select **Send login code**. Enter the code on Cloudflare Access. Never send the code to the person who invited you. If it does not arrive, check spam and confirm the exact address with the host.
2. Look for **Private beta**. Select **Try demo** to explore sample titles. Select **My library** to return to your own collection. An empty library on first use is expected.
3. Select **Quick save**. Enter a title like `First test` and a reading link, then **Save**. Open the saved title, enter your chapter under **Progress** and save the position. Reload the tab and search for the title to check that the position survived. Opening a link does not mark the chapter complete.
4. Go to **Settings → Import & export → Portable JSON**. Check your browser downloads for `qrub-portable-….json`. Keep it private. This unencrypted backup includes uploaded covers. Export again before changing devices or clearing site data. **Replace everything** overwrites the current library.
5. Use **Sign out** when finished. Sign-out leaves browser data in place. If the session locks, reconnect and reload. Use the same profile, email and original link to find your saved titles.

### Optional · bring in bookmarks with Companion

Use the **beta ZIP from your host** in a fresh Chrome profile. The preview build targets localhost. Keep existing paired installations in their own profile.

1. Extract the ZIP into a permanent folder. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and select the folder containing `manifest.json`. Pin qRub Companion.
2. Stay in **Standalone**. Open a permitted bookmarks page, click Companion in the toolbar and choose **Import this page**. Repeat for each page, then check **Import → Confirm import**. If the site layout is unsupported, use **Quick save** in the web app instead.
3. Open the original beta link in the same profile, outside the demo. Click the toolbar icon there. Under **Send to beta**, select up to 200 series, verify the address and profile prefix against the web tab, then choose **Send for review**.
4. Close the popup. Choose **Review → Save selection → View library** in qRub. Check a few links and positions. The extension retains its own copy. Further edits do not sync. Scroll resume on supported pages stays in Companion. Online covers stay as references in the browser beta.

If **Send to beta** is missing, reopen the exact invite link without any extra path, query or fragment and click the icon again. Check that you installed the beta ZIP. For feedback, include the browser, site name, steps, expected result and what happened. Omit private links, login codes and backup files.

## Development and local installations

For build instructions and hosted acceptance checks see [the beta guide](docs/BETA.md). The local preview uses a synthetic login and must stay on loopback.

For the SQLite build start with [Companion installation and limits](docs/COMPANION.md) or [development setup](docs/DEVELOPMENT_SETUP.md). The isolated personal candidate runs on http://localhost:4286 with a persistent library. For an existing library, enable covers on Home and pair Companion 0.4.2 with Connect only. For a new library use [Companion import](docs/ALPHA.md) to preview a standalone backup. Keep existing personal installations on their original build.

- [Private beta decisions](docs/BETA.md)
- [Visual decisions](DESIGN.md)
- [Scope, data and trade-offs](docs/STATUS.md)
- [Operations, recovery and future work](docs/HANDOFF.md)

Keep all inputs, exports, backups and the entire runtime outside this repository. Treat the database and exports as sensitive. Do not expose the listener to a network.

## Alpha 4 · Local UAT

From the prepared workspace root, use `bash alpha4/run-local.sh --preview` at http://localhost:4285. Stop with Ctrl+C. Demo profiles reset on restart. Read [recovery](docs/HANDOFF.md) and [daily use](docs/ALPHA.md).

This local MVP supports quick saves by title or URL, multiple sources, favorites, search, filters, progress corrections, undo and reversible archiving. It has English and Indonesian interfaces, system and manual themes, local image uploads and independent opt-ins for MangaDex and Open Library. Automatic comic identification has limited evidence. The app has no login or encryption and is unsuitable for public hosting.

The React 19 and TypeScript client is built with Vite. A Node HTTP server serves the client and keeps the library in SQLite. On Linux x64 use Node 24, npm 11, Python 3, Bash and the browser libraries listed in [setup](docs/DEVELOPMENT_SETUP.md). Clone into a dedicated parent directory with room for a private sibling. From the checkout run the following for a synthetic check.

```bash
npm ci --ignore-scripts --no-audit --no-fund
export PLAYWRIGHT_BROWSERS_PATH="$PWD/.cache/ms-playwright"
bash tests/install-browser.sh
npm run build
npm test
npm run browser
```

Build the extension separately with `npm run companion`. Keep private inputs, browser profiles and packages out of source control.

See the [changelog](CHANGELOG.md) and [proposed roadmap](docs/ROADMAP.md). No application license has been selected. Third-party dependencies and Lucide icons retain their respective licenses. See the lockfile and installed package notices. No provider artwork ships with the source.
