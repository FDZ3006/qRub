# qRub reader guide

[Choose an edition](../README.md) · [Windows guide](DESKTOP.md) · [Companion guide](COMPANION.md)

These instructions cover the hosted Web app and the optional local browser package. Account features are available on the hosted site only.

## Try it locally

1. Install [Node.js 24 LTS](https://nodejs.org/) and download [qRub-Local-1.2.0-rc.2.zip](https://github.com/FDZ3006/qRub/releases/download/v1.2.0-rc.2/qRub-Local-1.2.0-rc.2.zip). GitHub's **Code → Download ZIP** contains source files that require a build.
2. Extract the release ZIP. Open a terminal in the folder containing `beta`, `dist`, and `src`. Run `node beta/preview.mjs` and leave the terminal open. No npm install is required.
3. Explore [three sample titles](http://localhost:4287/demo), then open [your own library](http://localhost:4287/) to [save your first series](#save-your-first-series). Keep the server on loopback.
4. Press Ctrl+C to stop. Next time, run the same command and use the same browser profile and address. Copying the extracted folder alone will not back up your library.

## Start reading

[Open qRub online](https://qrub-beta.fajardz3006.workers.dev/) · [Quick guide](https://qrub-beta.fajardz3006.workers.dev/guide)

1. Choose **Continue with Google** in a regular browser profile on your own device. Your first sign-in creates an account if a place is available. Confirm which account you chose using the account icon at the top right.
2. Choose **☰ → Try demo** to explore sample titles and **My library** to return. The language button shows the current language. Click it to switch between English and Indonesian.
3. [Save your first series](#save-your-first-series) outside the demo. When finished, choose **Account → Sign out**. Browser data stays on the device. If the session locks, reconnect and reload.

## Save your first series

1. In your own library, choose **Quick save**, enter a title and its reading link, then **Save**.
2. Select **Set progress** on the card, enter your chapter and save. Use **−** and **+** for single steps when available. Reload and search for the title to check your progress. Opening a link never marks a chapter complete.
3. Choose **Settings → Import & export → Portable JSON**. Keep the downloaded `qrub-portable-….json` private. This unencrypted backup includes uploaded covers but excludes remote image files and Companion scroll positions. Export before clearing site data or switching browsers.

**Already have a list?** Open **Quick save → Import titles or bookmarks**. Paste up to 200 titles or URLs, one per line, and choose **Preview**. You can also select a browser bookmark HTML file with up to 200 entries (2 MB maximum). Check the entries and choose **Import selected**. For a collection on a reading site, try [Companion](#import-with-companion).

[Show covers](#show-covers-from-your-reading-sites) · [Sync across devices](#use-your-library-on-another-device) · [Resume reading](#resume-on-a-reading-site) · [Troubleshooting](#troubleshooting-and-privacy)

### Check for chapters

Save a supported series link. In **Updates → Check sources**, choose a preferred language and select **Check all**, **Check selected** or **Check filtered**. Confirm the hosts with **Start checks**. MangaDex runs directly. For other eligible links, open Companion 0.9.5 on the same tab after **Start checks**, choose **Check selected sites** and approve any missing permissions. Close the popup and keep the qRub tab visible. Choose **Direct only** to skip extension checks when both routes are offered. Some sites may return no numbered chapters. Keep this tab open without reloading. You can browse other pages inside qRub. Recent results are reused for up to 15 minutes. The time estimate can change when the provider limits requests. **Cancel checks** keeps completed results. **Resume checks** continues the remaining queue. **Retry failed** repeats failed lookups.

**Highest observed** shows a higher number found in another translation among up to ten feed entries for that title. This sample can be incomplete. It never sets your reading position. Choose **Review results** and **Save selection** to accept reports for up to 200 titles, one source per title.

### Show covers from your reading sites

1. Open **Settings → Covers** after saving a series. Look for **Online covers** and the image hostname. Sites often use a separate CDN. If you recognize it and have permission to display the images, select **Allow** for that specific host, such as **Allow cdn.ikiru.app**. Select any other trusted hosts and choose **Apply changes** once. The tab returns to Covers.
2. Check **Library**. The browser requests saved images as cards come into view. Direct requests expose your IP address and image path to the host and may include cookies. For supported MangaDex and WEBTOON thumbnails the hosted app uses a public identifier or thumbnail path and may cache the image for up to an hour. Review the new WEBTOON permission even if you previously enabled direct loading. Each permission applies to that host in this browser, profile and library. Return to **Covers** to turn it off.
3. No image? Open the title's **Cover** tab and check for an HTTPS image URL. Missing links, unsupported formats, expired addresses and sites that block embedding can leave a title card. Upload a permitted file, or for titles without links enable **Load Open Library covers → Find missing covers**. Choose which titles to send, then review suggestions.

A browser bookmark file often contains only titles and links. For better results open a collection page with visible book cards, use Companion on that tab and review the selections. Try one page first. Ratings like 6.0/10 are not chapters. A latest chapter hint does not mark it as read. The importer can miss items in dynamic lists. Review the count before saving.

### Use your library on another device

Hosted edition only. The local ZIP and hosted app use separate browser storage.

**Already have a collection? Start in the browser where you can see it.** Use the same link and login. Do not import bookmarks again. If the count is wrong, stop and check the browser profile, demo and filters.

1. Download a portable backup, then open **☰ → Storage & sync**. Finish any pending Companion review. Check the series count and select **Turn on sync**. Confirm the copy. The original browser copy stays separate.
2. Look for **Synced library** in those settings. Edits now save online. On the second device sign in with the same address. A fresh profile opens the synced library. If it already has local data, choose **Open synced library**. The two copies are never merged automatically.
3. Change one chapter and reload the other device. If an edit conflicts, reload and check the latest position before retrying. Remain online when editing.
4. **Use browser copy** reopens this browser's independent collection. It may be older or empty. **Delete online copy** affects every connected device. Export first. Restore a portable backup only into an empty browser copy. **Replace everything** overwrites that copy.

Sync is optional. The host can read data on Cloudflare including titles, URLs, progress, history, uploads and subsequent import reviews. Avoid private tokens or signed links. Large collections can exceed the pilot limit of 1.2 MB compressed or 24 MB before compression. A rejected write leaves the last saved version intact. Browser-only data can be lost if site storage is cleared.

## Import with Companion

- **Local** · [Download Companion for localhost](https://github.com/FDZ3006/qRub/releases/download/v1.2.0-rc.2/qRub-Companion-0.9.5-local.zip) and open [your local library](http://localhost:4287/) while the preview is running.
- **Hosted** · [Download Companion for Web](https://github.com/FDZ3006/qRub/releases/download/v1.2.0-rc.2/qRub-Companion-0.9.5-web.zip) or sign in to [qRub online](https://qrub-beta.fajardz3006.workers.dev/) and choose **Settings → Companion → Download Companion** in the same desktop browser profile.

**Desktop Alpha** can import a Standalone JSON backup from either extension package. Use **Companion → Settings → Export backup**, then **Desktop → Settings → Companion → Import Companion**. The tab transfer below is for browser libraries.

1. Extract the ZIP into a permanent folder. Open `chrome://extensions` in Chrome or `opera://extensions` in Opera GX, enable **Developer mode**, click **Load unpacked** and select the folder containing `manifest.json`. Pin qRub Companion.
2. Stay in **Standalone**. Open a permitted bookmarks page, click Companion in the toolbar and choose **Import this page**. Repeat for each page, then check **Import → Confirm import**. If the site layout is unsupported, use **Quick save** in the web app instead.
3. Open the matching library in the same profile, outside the demo. Click the toolbar icon there. Under **Send to qRub**, select up to 200 series, verify the address and transfer code under **Settings → Companion**, then choose **Send for review**.
4. Close the popup. Choose **Review → Save selection → View library** in qRub. Check a few links and positions. The extension retains its own copy. Later edits inside Companion do not sync automatically. Scroll resume on supported pages stays in Companion. Follow the cover setup above to display imported links.

If **Send to qRub** is missing, reopen the library link without any extra path, query or fragment and click the icon again. Check that you installed the matching ZIP. See the [Companion guide](COMPANION.md) for browser testing and recovery.

For an upgrade, back up Standalone and replace files in the same active folder, then click **Reload**. [Check the installed version](https://qrub-beta.fajardz3006.workers.dev/#companion) by opening Companion on the hosted tab. Choose the extension that matches your destination. Keep existing paired installations in their own profile.

## Troubleshooting and privacy

- **Registration is full** means existing accounts can still sign in. Check the Google account you selected. New readers can use [Desktop Alpha](DESKTOP.md) or [run locally](#try-it-locally).
- **Unexpected empty library** often means a different Google account, browser profile, demo, or device. Check these before importing. Cloud sync is opt-in.
- **Leaving qRub**? Save a Portable JSON first. New readers can remove a synced library under **Storage & sync → Remove synced library** and then select **Close account**. This ends all qRub sessions. Closing the account leaves local data on disk and you lose access to it even if you register again. Clear the site's browser storage only after saving your backup. Companion storage is separate.

## Remove a series

Open a title and choose **Delete permanently**. For several titles, search by title or site hostname, choose **Select series** and tick individual entries or **Select all filtered** across pages. Choose **Review deletion** and check every title and domain before confirming. Each selected series is removed in full, including any other links, reading history and unused uploaded covers. Export Portable JSON first if you might change your mind. Archive keeps the entry for later.

Deleting from a synced library affects all synced devices. Browser copies, Companion Standalone and old backups remain independent. In Standalone use the same controls in Library. For a paired library, delete in the connected web app and sync.

## Resume on a reading site

In **Companion → Settings → Smart resume**, choose a site with a saved series, pick **Ask first**, **Auto resume** or **Save only** and approve that site. Reload the reader tab. Scroll, pause and reopen the chapter. Position stays in this extension profile. Turn off tracking to remove the reader permissions. Only enable sites you trust.

| Site or layout | What to check |
| --- | --- |
| Asura | Saved series links and vertical chapter pages. Some chapters change the series suffix. |
| Ikiru | Check the chapter label and allow the image host separately. Previously imported scores are hidden. Missing chapter hints may require a new review. |
| MangaFire | Try one page first. The series ID must match the reader URL. Use vertical scrolling or record progress manually. |
| Other sites | Try visible title cards, then check the preview. Embedded frames, image protection and custom readers can limit support. |

Ikiru and MangaFire have synthetic layout tests. Site changes, account views and pagination can affect real results. qRub never marks a chapter complete just because you opened it.
