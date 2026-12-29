# qRub brand guide

<p align="center">
  <img src="../../public/qrub.svg" alt="qRub" width="228">
</p>

**qRub** stands for **Quick Reading Hub**. Keep the lowercase q and uppercase R in product names, links to the [repository](https://github.com/FDZ3006/qRub), and release descriptions. Preserve existing filenames, export keys, and URLs exactly as published.

When sharing a fork, make it clear who maintains it. Use a distinct name and icon so readers can tell it apart from the official app. You can describe it as “based on qRub” and link to the original project. The [software license](../../LICENSE) does not imply endorsement.

Describe qRub as a **personal bookmark manager for manhwa, manga, and manhua**. A useful first example is saving a series from one site and finding the right chapter again after closing the tab. The reading site hosts the chapters. qRub keeps the links and your reading records.

| Surface | Label | What to show |
| --- | --- | --- |
| Web | qRub | The full wordmark in the header and the compact mark on browser tabs. Local and hosted editions share the identity. |
| Extension | qRub Companion | The compact mark in the toolbar. Use the full name when asking readers to install it. Identify the destination as local or hosted. |
| Future native app | qRub Desktop | Reserve this name for a separately installed app. The local ZIP currently runs in a browser. |

## Logo B

The ribbon under the wordmark continues from the q. The compact icon uses its own drawing of that letter. Keep the ribbon tip, aspect ratio, colors, and empty space around both assets. Use the compact mark when a wordmark would be too small. Avoid a second bookmark icon next to the wordmark.

<p>
  <img src="../../public/mark.svg" width="16" height="16" alt="Icon at 16 pixels">
  <img src="../../public/mark.svg" width="32" height="32" alt="Icon at 32 pixels">
  <img src="../../public/mark.svg" width="48" height="48" alt="Icon at 48 pixels">
  <img src="../../public/icon128.png" width="96" height="96" alt="Companion icon">
</p>

| Asset | Use |
| --- | --- |
| [Wordmark](../../public/qrub.svg) | Full logo at its original 572 × 240 ratio. Prefer a charcoal background for contrast. |
| [Compact mark](../../public/mark.svg) | Square vector master and scalable favicon. |
| [ICO](../../public/favicon.ico) | 16, 32, and 48 px browser fallback. |
| [128 px](../../public/icon128.png) | Copied into the Companion package as `icon.png`. |
| [180 px](../../public/icon180.png) | Apple touch icon. |
| [192 px](../../public/icon192.png) and [512 px](../../public/icon512.png) | [Web app manifest](../../public/site.webmanifest) icons. |

Only regenerate derived icons after changing the square master. In a clean checkout with [development dependencies](../../CONTRIBUTING.md) installed, run `node brand.mjs` and inspect the resulting diff. Check the 16 px silhouette on light and dark tabs. Verify the packaged extension references the same artwork. Keep promotional files here, outside the runtime asset directory.

## Color and type

| Purpose | Values |
| --- | --- |
| Logo | Salmon `#ff906d` on charcoal `#1c1c20` |
| Dark UI | Paper `#141517`, text `#f8f6f1`, accent `#ff946b` |
| Light UI | Paper `#f8f7f4`, text `#23211f`, accent `#b53812` |

Use the theme tokens in [style.css](../../src/style.css) for controls. The darker light-theme accent keeps text readable on paper. Keep system sans for the app, tabular figures for progress, and the original vector outlines for the logo. See the [interface guide](../../DESIGN.md) for layout and motion.

## Sharing the repository

[![qRub social preview with three illustrated books and a ribbon bookmark](social-preview.png)](social-preview.png)

The [share image](social-preview.png) uses the original wordmark and a fictional landscape drawn for this repository. Keep real library data, third-party covers, and account details out of promotional materials.

To reproduce it, open the [source layout](preview.html) from a local checkout in Chromium with Ubuntu Sans installed. Capture the viewport at 1280 × 640 CSS pixels, 100% zoom and device scale factor 1. Check the file at half size and keep it below 1 MB. The layout loads the wordmark from the checkout.

Publishing the file in Git does not set the repository's social image. An administrator can upload the PNG in **Settings → General → Social preview → Edit**. See [GitHub's instructions](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/customizing-your-repositorys-social-media-preview).
