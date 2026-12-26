# qRub · Quick Reading Hub

A local reading library for saving links and tracking reading positions across editions. Find a title by alias, resume on its original site and correct a position without marking a chapter complete.

Use [Development setup](docs/DEVELOPMENT_SETUP.md) for the first run. With the Linux runtime activated, a built client and an initialized library, run `npm start` and open http://localhost:4273. Stop with Ctrl+C. No cloud account or network access is required for local reading records.

- [Visual decisions](DESIGN.md)
- [Scope, data and trade-offs](docs/STATUS.md)
- [Operations, recovery and future work](docs/HANDOFF.md)

Keep all inputs, exports, backups and the entire runtime outside this repository. Treat the database and exports as sensitive. Do not expose the listener to a network.

## Personal alpha · 0.1.0-alpha.1

This local MVP supports quick saves by title or URL, multiple sources, favorites, search, filters, progress corrections, undo and reversible archiving. It has English and Indonesian interfaces, system and manual themes, local image uploads and optional Open Library lookup. Comic coverage remains unproven. The app has no login or encryption and is unsuitable for public hosting.

The React 19 and TypeScript client is built with Vite. A Node HTTP server serves the client and keeps the library in SQLite. On Linux x64 use Node 24, npm 11, Python 3, Bash and the browser libraries listed in [setup](docs/DEVELOPMENT_SETUP.md). Clone into a dedicated parent directory with room for a private sibling. From the checkout run the following for a synthetic check.

```bash
npm ci --ignore-scripts --no-audit --no-fund
export PLAYWRIGHT_BROWSERS_PATH="$PWD/.cache/ms-playwright"
bash tests/install-browser.sh
npm run build
npm test
npm run browser
```

For a first empty library in a **new workspace only**, run `npm run recover -- --empty` once before `npm start`. No spreadsheet is needed. The optional workbook importer stages a specific schema. Use portable JSON to preserve uploads and reading history separately from Git. See [handoff](docs/HANDOFF.md) before any import or replacement.

See the [changelog](CHANGELOG.md) and [proposed roadmap](docs/ROADMAP.md). No application license has been selected. Third-party dependencies and Lucide icons retain their respective licenses. See the lockfile and installed package notices. No provider artwork ships with the source.
