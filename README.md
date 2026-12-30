<p align="center">
  <img src="public/qrub.svg" alt="qRub" width="240">
</p>

<h1 align="center">Your comic bookmarks in one place</h1>

<p align="center">
  Save links from different sites, track your chapter and pick up where you left off.<br>
  Read on the original site. qRub remembers your place.
</p>

<p align="center">
  <strong><a href="https://qrub-beta.fajardz3006.workers.dev/">Open Web · No download</a></strong> &nbsp; · &nbsp;
  <strong><a href="https://github.com/FDZ3006/qRub/releases/download/desktop-v0.1.0-alpha.1/qRub-Desktop-0.1.0-alpha.1-windows-x64.zip">Download Windows x64 · Alpha</a></strong> &nbsp; · &nbsp;
  <a href="https://github.com/FDZ3006/qRub/releases/download/v1.2.0-rc.2/qRub-Companion-0.9.5-web.zip">Companion for Web · Optional ZIP</a>
</p>

## A bit of background

Hi, I'm Zafran, a bioinformatics undergraduate at IPB University. Most of my programming experience comes from academic and personal projects involving Python, data analysis, and machine learning.

In my free time, I read quite a lot of manga, manhwa, and manhua. Over the years, I've collected bookmarks across different websites, kept dozens of tabs open, and occasionally forgotten which chapter I was supposed to continue from.

I wanted one place to organize everything, track my reading progress, and switch between sites without losing my place. That's how qRub started.

I originally built qRub for myself and eventually decided to share it. It's a personal side project, and I'm learning as I go. Some features are experimental, things might break, and there's still plenty of room for improvement.

If you find it useful too, I'd love to hear what you think.

---

![My qRub Web library in dark mode with Smart collections pinned, covers from multiple reading sites and chapter progress on each card](docs/screenshots/web-library.png)

<p align="center"><sub>My personal library in qRub Web.</sub></p>

## Choose how to start

**New here?** Start with **Web** if you use more than one device. Choose **Windows** if you want an offline library without an account. Both editions are in active development. Desktop Alpha has a smaller feature set and keeps a separate collection.

| | [Web 1.2.0-rc.2 · Preview](https://qrub-beta.fajardz3006.workers.dev/) | [Windows · Desktop Alpha](https://github.com/FDZ3006/qRub/releases/tag/desktop-v0.1.0-alpha.1) |
| --- | --- | --- |
| Start | Sign in with Google in your browser | Extract the ZIP and open **qRub.exe** |
| Library | Browser storage with optional account sync | Local profiles on this PC |
| Covers | Upload an image or allow supported online sources | Upload an image |
| Chapters | [Batch checks and translation comparisons](docs/READER.md#check-for-chapters) | Manual progress and imported reports |
| Backup | Export a portable JSON file | Portable JSON plus automatic local backups |

## Start reading

[Open qRub Web](https://qrub-beta.fajardz3006.workers.dev/) and choose **Continue with Google**. The first sign-in creates an account while places last. The hosted trial has room for 20 accounts including the host. If it fills up, try [Windows](#windows-desktop-alpha).

Want a quick tour? Choose **☰ → Try demo** to explore sample titles. Select **My library** to return before saving your own.

## Save your first series

1. Open **Quick save**. Paste a reading link or type a title, then choose **Save**.
2. Open the saved title and enter the chapter you reached, for example **17.5**. Save the position.
3. Return to **Home → Continue reading**. Open the link to continue on the original site. Opening a page leaves your saved progress unchanged.

Already have bookmarks? Choose **Quick save → Import titles or bookmarks**. Paste a list or select a browser bookmark HTML file. Review the preview before importing.

**Keep a backup.** Choose **Settings → Import & export → Portable JSON**. The file contains your reading history and uploaded covers. Keep it private. On Web, signing in alone does not sync your collection. To use another device, [turn on sync](docs/READER.md#use-your-library-on-another-device) in the browser that holds your library.

## Windows Desktop Alpha

**[Download the Windows x64 ZIP](https://github.com/FDZ3006/qRub/releases/download/desktop-v0.1.0-alpha.1/qRub-Desktop-0.1.0-alpha.1-windows-x64.zip)** · [Checksums and release notes](https://github.com/FDZ3006/qRub/releases/tag/desktop-v0.1.0-alpha.1) · [Recovery guide](docs/DESKTOP.md)

1. Download the ZIP above. In File Explorer, right-click it and choose **Extract All**.
2. Open the extracted folder and run **qRub.exe**. Keep **WebView2Loader.dll** beside it. Windows needs the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/).
3. Try [saving a title](#save-your-first-series), then choose **Desktop → Back up now**. Close and reopen qRub to check your progress.

This early build is unsigned, so Windows may show a publisher warning. Check the source and [verify the ZIP](docs/DESKTOP.md#start) before running it. There is no installer or automatic updater yet.

![Windows Alpha in light mode showing Continue reading, saved positions and new chapters from a fictional library](docs/screenshots/windows-home.png)

**Moving from Web?** Export Portable JSON on Web. In Desktop, choose **Desktop → Import & export → Preview JSON in a new profile**. Check the counts and choose **Open in new profile**. The app reopens with a separate copy. Later changes stay on that PC.

Desktop cannot yet fetch covers or check chapters from links, sign in with Google, or sync with Web. The current profile limit is 64 MiB including artwork and history. Large collections can use substantial memory. Try a small sample first.

<details>
<summary>See Desktop profiles and local backups</summary>

![Desktop profile selector, last backup time and restore preview](docs/screenshots/windows-backups.png)

Desktop keeps up to five local revisions per profile. **Preview restore** lets you check a backup before opening it in a new profile. Keep a portable copy on another drive in case this PC fails.

</details>

## Optional browser extension

In **Updates → Check sources**, choose **Check all** or select a few titles. MangaDex runs directly. For other eligible links, open Companion 0.9.5 on the same tab after **Start checks**, choose **Check selected sites** and approve any missing permissions. Close the popup and keep the qRub tab visible. Choose **Direct only** to skip extension checks when both routes are offered. Some sites may return no numbered chapters.

The optional **qRub Companion** browser extension helps bring saved series from supported reading sites into your library. You can use Quick save without it.

**[Download Companion for Web](https://github.com/FDZ3006/qRub/releases/download/v1.2.0-rc.2/qRub-Companion-0.9.5-web.zip)** · Choose the ZIP ending in `-web.zip` for the hosted site. The Windows app runs on its own.

Extract the ZIP to a permanent folder. Open `chrome://extensions` in Chrome or `opera://extensions` in Opera GX. Enable **Developer mode**, select **Load unpacked**, then choose the folder containing `manifest.json`. Opera GX compatibility is still being tested.

On a collection page, open Companion and choose **Import this page**. Review the selection in Standalone. For Web, open your qRub tab and use **Send for review**. For Desktop, use **Settings → Export backup** in Standalone, then **Settings → Companion → Import Companion** in Desktop.

[Step-by-step import and upgrade guide](docs/READER.md#import-with-companion) · [Supported sites and permissions](docs/COMPANION.md)

<details>
<summary>Advanced options · Run qRub locally with Node.js</summary>

To run the browser edition on your own computer without Google, install Node.js 24 and extract [qRub Local](https://github.com/FDZ3006/qRub/releases/download/v1.2.0-rc.2/qRub-Local-1.2.0-rc.2.zip). Run `node beta/preview.mjs` in the extracted folder, keep the terminal open and visit [localhost:4287](http://localhost:4287/).

Only this setup uses [Companion for localhost](https://github.com/FDZ3006/qRub/releases/download/v1.2.0-rc.2/qRub-Companion-0.9.5-local.zip). You can skip both Local files when using the hosted website or Windows app.

[Local setup and storage](docs/READER.md#try-it-locally)

</details>

[All releases and checksums](https://github.com/FDZ3006/qRub/releases)

## Help and feedback

[Reader guide](docs/READER.md) · [Online covers](docs/READER.md#show-covers-from-your-reading-sites) · [Troubleshooting](docs/READER.md#troubleshooting-and-privacy) · [Privacy](https://qrub-beta.fajardz3006.workers.dev/privacy)

[Report a bug or suggest a change](https://github.com/FDZ3006/qRub/issues/new/choose). Include your edition, browser or Windows version and steps to reproduce the issue. Issues are public. Use fictional examples and [report security concerns privately](SECURITY.md).

[Development guide](CONTRIBUTING.md) · [Roadmap](docs/ROADMAP.md) · [Changelog](CHANGELOG.md) · [Brand](docs/brand/README.md)

[Code of conduct](CODE_OF_CONDUCT.md) · [Accessibility and reporting barriers](ACCESSIBILITY.md)

## License

qRub is a source-available personal project. You can use, modify and share the software for noncommercial purposes under the [PolyForm Noncommercial License 1.0.0](LICENSE). For uses outside the license, including selling qRub, ask for permission first.

When sharing a copy, include the license text or its [official URL](https://polyformproject.org/licenses/noncommercial/1.0.0) and pass along the following line unchanged.

Required Notice: Copyright 2026 Zafran (https://github.com/FDZ3006/qRub)

Please identify forks as unofficial. See the [brand guide](docs/brand/README.md). Third-party libraries and icons keep their own licenses. Cover art in the Web screenshot belongs to its respective rights holders. The Windows screenshots use fictional titles and sample covers.
