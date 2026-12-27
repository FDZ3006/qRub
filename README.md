# qRub · Quick Reading Hub

A local reading library for saving links and tracking reading positions across editions. Find a title by alias, resume on its original site and correct a position without marking a chapter complete.

For the browser-only trial follow [QRUB-005A setup and release gates](docs/BETA.md). Hosted Access acceptance remains pending.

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
