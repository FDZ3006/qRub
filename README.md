<p align="center">
  <img src="public/qrub.svg" alt="qRub" width="260">
</p>

<h1 align="center">Quick Reading Hub</h1>

<p align="center">Keep track of what you’re reading and pick up where you left off across different sites.</p>

## Why I built qRub

I’m [FDZ3006](https://github.com/FDZ3006). I’ve worked on bioinformatics projects using Python and machine learning, and in my spare time I read manga, manhwa and web novels.

My bookmarks were scattered across several reading sites. One thought kept nagging at me. If I opened one of those sites tomorrow and my bookmarks were gone, how would I get them back? I wanted a copy of my reading list that I could back up and restore myself, even if the site disappeared.

There was also the everyday struggle of picking up a series again. After a break, I’d recognize the cover but forget which site I’d been reading on or where I’d stopped. Even when I found the right chapter, I still had to figure out whether I’d finished it or just opened it.

I wanted one shelf on my computer where I could recognize a series by its cover, find it under a different title and jump back to the exact link I’d saved. That’s why opening a chapter in qRub never marks it as read.

I still build qRub primarily for myself. When I wanted a friend to try it, I realized their reading sites and habits might be different from mine. I decided to share the code and document how to run it locally in case it helps someone else, too. If you try it, I’d love to hear where it fits your routine and where it gets in the way.

[Download the local edition](https://github.com/FDZ3006/qrub/releases/download/v0.6.1/qRub-Local-0.6.1.zip) · [Send feedback](https://github.com/FDZ3006/qrub/issues/new/choose) · [Developer guide](CONTRIBUTING.md)

![Sample library with three fictional titles](docs/library.png)

## Try it locally

The shared site runs on the free tiers of Cloudflare Workers and [D1](https://developers.cloudflare.com/d1/platform/pricing/). It has daily usage limits and a cap of 20 accounts. **You can try the full reading workflow and give feedback without visiting the hosted site or using a cloud account.**

1. Install [Node.js 24 LTS](https://nodejs.org/), extract **qRub-Local-0.6.1.zip** and open a terminal in the extracted folder.
2. Run `node beta/preview.mjs`. Open [the sample library](http://localhost:4287/demo) or [a clean library](http://localhost:4287/). Keep the terminal open. Press Ctrl+C to stop.
3. Try **Quick save**, update a chapter and reload. The preview keeps your library in this browser profile. Use **Settings → Import & export → Portable JSON** for a backup. The preview has no network login or cloud sync. Keep it on loopback.

For local bookmark imports use [Companion for localhost](https://github.com/FDZ3006/qrub/releases/download/v0.6.1/qRub-Companion-0.6.1-local.zip) and [the installation steps](docs/LOCAL.md). Use the release archive above for the prebuilt app. GitHub's **Code → Download ZIP** contains the source and requires a build.

## Start reading

[Open qRub](https://qrub-beta.fajardz3006.workers.dev/) · [Quick guide](https://qrub-beta.fajardz3006.workers.dev/guide)

All you need is a Google account and a regular browser profile on your own device. The extension is optional. The hosted pilot has room for 20 accounts including the host.

1. Choose **Continue with Google**. Pick the account you want to keep using. The first sign-in creates your own library if a spot is available. Open the account icon at the top right to check your email. No separate qRub password or email invitation is required.
2. Select **☰ → Try demo** to explore sample titles. Choose **My library** to leave the demo. New accounts start empty. Use **ID** in the top bar for Indonesian.
3. Choose **Quick save**, enter a title and reading link, then **Save**. Click the title, enter your chapter under **Progress** and save it. Reload and search for the title to check your progress. Opening a link does not mark the chapter complete.
4. Go to **Settings → Import & export → Portable JSON**. Check your downloads for `qrub-portable-….json`. Keep this unencrypted backup private. It includes uploaded covers. Export before switching browsers or clearing site data.
5. Use **Account → Sign out** when finished. This leaves browser data on the device. If the session locks, reconnect and reload.

### Show covers from your reading sites

1. Open **Settings → Covers** after saving a series. Look for **Online covers** and the image hostname. Sites often use a separate CDN. If you recognize it and have permission to display the images, select **Allow** for that specific host, such as **Allow cdn.ikiru.app**. The tab reloads.
2. Check **Home**. The browser requests saved images as cards come into view. The host receives your IP address and image path and may receive cookies. Each permission applies to that host in this browser, profile and library. Return to **Covers** to turn it off.
3. No image? Open the title's **Cover** tab and check for an HTTPS image URL. Missing links, unsupported formats, expired addresses and sites that block embedding can leave a title card. Upload a permitted file, or for titles without links enable **Load Open Library covers → Find missing covers**. Choose which titles to send, then review suggestions.

A browser bookmark file often contains only titles and links. For better results open a collection page with visible book cards, use Companion on that tab and review the selections. Try one page first. Ratings like 6.0/10 are not chapters. A latest chapter hint does not mark it as read. The importer can miss items in dynamic lists. Review the count before saving.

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

## Feedback and development

[Report a bug or suggest a change](https://github.com/FDZ3006/qrub/issues/new/choose). Give the browser version, local or hosted edition, steps and expected result. Use fictional titles. Issues are public. Report security problems [privately](SECURITY.md).

- [Build, test and contribute](CONTRIBUTING.md) · [Release notes](CHANGELOG.md)
- [Companion](docs/COMPANION.md) · [Hosted deployment](docs/BETA.md)
- [Personal SQLite installation](docs/ALPHA.md) · [Recovery](docs/HANDOFF.md)

## Project status

Source is public for review, personal testing and feedback. No general open-source license has been selected. Third-party libraries and Lucide icons retain their licenses. The local archive includes their notices. No provider artwork ships with qRub.
