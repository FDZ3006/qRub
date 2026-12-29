# Try qRub on your computer

1. Download **qRub-Local-1.0.0.zip** from [Releases](https://github.com/FDZ3006/qRub/releases/tag/v1.0.0) and extract it. Install [Node.js 24 LTS](https://nodejs.org/) if needed.
2. Open a terminal in the extracted folder containing `beta`, `dist` and `src`. Run `node beta/preview.mjs`. Keep it running. No npm install, Google login or Cloudflare setup is needed.
3. Visit [the demo](http://localhost:4287/demo) for sample titles or [your own library](http://localhost:4287/) for a clean start. Use **Quick save**, enter a title and link, and select **Save**. Open the title to set your chapter. Reload to check it.
4. For an optional browser extension, download **qRub-Companion-0.9.2-local.zip** separately. Extract it, open `chrome://extensions`, enable Developer mode and choose **Load unpacked** on the folder with manifest.json. Save a permitted page. Return to the empty library address above, click the extension icon, check the destination and transfer code in **Settings → Companion**, then send for review. Confirm in qRub. Transfer is one-way and the demo cannot receive it.
5. Use **Settings → Import & export → Portable JSON** before clearing site data. Stop the terminal with Ctrl+C. Open the same address in the same browser profile next time. Keep the backup private.

The preview saves data in the browser. Anyone with that profile can open it. Keep the server on loopback. Use a new browser profile if you have used this port before. Images and searches can contact third parties when enabled. Read only material you have permission to access.

[Send feedback](https://github.com/FDZ3006/qRub/issues/new/choose) with your browser, steps and a fictional example. Never include your library, account, tokens or private URLs. See [security reporting](https://github.com/FDZ3006/qRub/security/policy) for sensitive issues.

The qRub software is available under the [PolyForm Noncommercial License 1.0.0](https://github.com/FDZ3006/qRub/blob/main/LICENSE). See the [redistribution notice](https://github.com/FDZ3006/qRub#license). Third-party notices are in the licenses folder.
