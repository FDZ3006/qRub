# qRub · Quick Reading Hub

Save reading links, track chapters and pick up a series on its original site. Start in one browser and turn on account sync when you want to read elsewhere.

## Start reading

[Open qRub](https://qrub-beta.fajardz3006.workers.dev/) · [Quick guide](https://qrub-beta.fajardz3006.workers.dev/guide)

All you need is a Google account and a regular browser profile on your own device. The extension is optional. The hosted pilot has room for 20 accounts including the host.

1. Choose **Continue with Google**. Pick the account you want to keep using. The first sign-in creates your own library if a spot is available. Open the account icon at the top right to check your email. No separate qRub password or email invitation is required.
2. Select **☰ → Try demo** to explore sample titles. Choose **My library** to leave the demo. New accounts start empty. Use **ID** in the top bar for Indonesian.
3. Choose **Quick save**, enter a title and reading link, then **Save**. Click the title, enter your chapter under **Progress** and save it. Reload and search for the title to check your progress. Opening a link does not mark the chapter complete.
4. Go to **Settings → Import & export → Portable JSON**. Check your downloads for `qrub-portable-….json`. Keep this unencrypted backup private. It includes uploaded covers. Export before switching browsers or clearing site data.
5. Use **Account → Sign out** when finished. This leaves browser data on the device. If the session locks, reconnect and reload.

### Show covers from your reading sites

1. Open **Settings → Covers** after saving a series. Look for **Online covers** and the image hostname. Sites often use a separate CDN. If you recognize it and have permission to display the images, select **Allow** for that specific host, or **Load Asura covers**. The tab reloads.
2. Check **Home**. The browser requests saved images as cards come into view. The host receives your IP address and image path and may receive cookies. Each permission applies to that host in this browser, profile and library. Return to **Covers** to turn it off.
3. No image? Open the title's **Cover** tab and check for an HTTPS image URL. Missing links, unsupported formats, expired addresses and sites that block embedding can leave a title card. Upload a permitted file, or for titles without links enable **Load Open Library covers → Find missing covers**. Choose which titles to send, then review suggestions.

A browser bookmark file often contains only titles and links. For better results open a collection page with visible book cards, use Companion on that tab and review the selections. Try one page first. Smart Resume for scrolling is currently specific to supported Asura chapters. Other sites can still use saved links and manual progress.

### Use your library on another device

**Already have a collection? Start in the browser where you can see it.** Use the same link and login. Do not import bookmarks again. If the count is wrong, stop and check the browser profile, demo and filters.

1. Download a portable backup, then open **☰ → Storage & sync**. Finish any pending Companion review. Check the series count and select **Turn on sync**. Confirm the copy. The original browser copy stays separate.
2. Look for **Synced library** in those settings. Edits now save online. On the second device sign in with the same address. A fresh profile opens the synced library. If it already has local data, choose **Open synced library**. The two copies are never merged automatically.
3. Change one chapter and reload the other device. If an edit conflicts, reload and check the latest position before retrying. Remain online when editing.
4. **Use browser copy** reopens this browser's independent collection. It may be older or empty. **Delete online copy** affects every connected device. Export first. Restore a portable backup only into an empty browser copy. **Replace everything** overwrites that copy.

Sync is optional. The host can read data on Cloudflare including titles, URLs, progress, history, uploads and subsequent import reviews. Avoid private tokens or signed links. Large collections can exceed the pilot limit of 1.2 MB compressed or 24 MB before compression. A rejected write leaves the last saved version intact. Browser-only data can be lost if site storage is cleared.

### Optional · bring in bookmarks with Companion

In the signed-in web app, open **Settings → Companion → Download Companion** in the desktop Chrome profile you plan to use. The preview build targets localhost. Keep existing paired installations in their own profile.

1. Extract the ZIP into a permanent folder. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and select the folder containing `manifest.json`. Pin qRub Companion.
2. Stay in **Standalone**. Open a permitted bookmarks page, click Companion in the toolbar and choose **Import this page**. Repeat for each page, then check **Import → Confirm import**. If the site layout is unsupported, use **Quick save** in the web app instead.
3. Open [the library](https://qrub-beta.fajardz3006.workers.dev/) in the same profile, outside the demo. Click the toolbar icon there. Under **Send to qRub**, select up to 200 series, verify the address and transfer code under **Settings → Companion**, then choose **Send for review**.
4. Close the popup. Choose **Review → Save selection → View library** in qRub. Check a few links and positions. The extension retains its own copy. Later edits inside Companion do not sync automatically. Scroll resume on supported pages stays in Companion. Follow the cover setup above to display imported links.

If **Send to qRub** is missing, reopen the library link without any extra path, query or fragment and click the icon again. Check that you installed the ZIP from the hosted site. For feedback, include the browser, site name, steps, expected result and what happened. Omit private links, login codes and backup files.

### Troubleshooting and privacy

- **Registration is full** means existing accounts can still sign in. Check the Google account you selected. Contact the person who shared qRub if you need help.
- **Unexpected empty library** often means a different Google account, browser profile, demo, or device. Check these before importing. Cloud sync is opt-in.
- **Leaving qRub**? Save a Portable JSON first. New readers can remove a synced library under **Storage & sync → Remove synced library** and then select **Close account**. This ends all qRub sessions. Closing the account leaves local data on disk and you lose access to it even if you register again. Clear the site's browser storage only after saving your backup. Companion storage is separate.

## Development and local installations

For build instructions and hosted acceptance checks see [the beta guide](docs/BETA.md). The local preview uses a synthetic login and must stay on loopback.

For the SQLite build start with [Companion installation and limits](docs/COMPANION.md) or [development setup](docs/DEVELOPMENT_SETUP.md). The isolated personal candidate runs on http://localhost:4286 with a persistent library. For an existing library, enable covers on Home and pair Companion 0.4.2 with Connect only. For a new library use [Companion import](docs/ALPHA.md) to preview a standalone backup. Keep existing personal installations on their original build.

- [Hosted deployment](docs/BETA.md)
- [Visual decisions](DESIGN.md)
- [Scope, data and trade-offs](docs/STATUS.md)
- [Operations, recovery and future work](docs/HANDOFF.md)

Keep all inputs, exports, backups and the entire runtime outside this repository. Treat the database and exports as sensitive. Do not expose the listener to a network.

## Alpha 4 · Local UAT

From the prepared workspace root, use `bash alpha4/run-local.sh --preview` at http://localhost:4285. Stop with Ctrl+C. Demo profiles reset on restart. Read [recovery](docs/HANDOFF.md) and [daily use](docs/ALPHA.md).

The loopback build supports quick saves by title or URL, multiple sources, favorites, search, filters, progress corrections, undo and reversible archiving. It has English and Indonesian interfaces, system and manual themes, local image uploads and independent opt-ins for MangaDex and Open Library. Automatic comic identification has limited evidence. The loopback build has no login or encryption and is unsuitable for public hosting.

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
