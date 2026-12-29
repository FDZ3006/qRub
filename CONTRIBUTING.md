# Working on qRub

Start with a [local trial](docs/LOCAL.md) and [file feedback](https://github.com/FDZ3006/qRub/issues/new/choose) using fictional examples. Describe the task you were doing, the edition and browser, what you expected and what happened. For reading sites, give a hostname and a made-up example path. Keep accounts, exports, cookies and personal images out of issues and commits.

## Run from source

Use Linux or WSL, Node.js 24, npm 11 and Python 3. In a clean checkout with no deployment variables, run these commands.

```bash
npm ci --ignore-scripts --no-audit --no-fund
npm run beta
npm run preview
```

Open [localhost](http://localhost:4287/) or [the demo](http://localhost:4287/demo). Stop the server before rebuilding. Use a separate browser profile. The local preview supplies a synthetic session and must stay on loopback. To generate the local reader ZIP after building, run `node beta/package-local.mjs`. To build the optional extension run `npm run companion` and load `build/companion` unpacked. See [Companion](docs/COMPANION.md) for site grants and local transfer.

## Code map

Start with the [architecture and data flow](docs/architecture/README.md). For changes to stored records, read the [library decision](docs/decisions/001-library-authority.md) and [recovery checks](docs/maintenance/recovery.md) first. Compare changes to sync traffic with the [synthetic baseline](docs/development/baseline.md).

| Path | Responsibility |
| --- | --- |
| src | React UI, shared validation, import review, cover consent and browser storage |
| companion | Manifest V3 client, on-demand page capture, local queue and reader script |
| beta | Loopback preview, hosted Worker, Google sessions and revision-checked D1 storage |
| server | Separate personal SQLite edition. See [local setup](docs/DEVELOPMENT_SETUP.md) and [recovery](docs/HANDOFF.md) before running it. |
| tests | Synthetic libraries, offline browser fixtures and authorization checks |

The local preview and the hosted app share the browser UI. They have separate storage origins. A transfer from Companion is a reviewed copy. Pairing with the SQLite server is a different workflow. Never use a production database for tests. For hosted operations, read [the deployment notes](docs/BETA.md).

## Check a change

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run companion
npm run beta
node beta/package-local.mjs
```

For Chromium, follow [browser setup](docs/DEVELOPMENT_SETUP.md). Run `npm run smoke` and `npm run browser`. Extension tests require a full Chromium executable in `QRUB_TEST_CHROME`. Run `npm run extension-test`, `npm run beta-test` and `node tests/personal.mts` with port 4296 free. Building the SQLite client clears build/companion, so rebuild Companion afterwards.

For a code proposal, use a small branch with English documentation, a regression test and a summary of checks and limitations. Explain any permission, storage or cost changes. Only submit work you are authorized to share. By submitting code, you agree to make your contribution available under the [PolyForm Noncommercial License 1.0.0](LICENSE). Identify any third-party material and include its license and notices.

Follow the [code of conduct](CODE_OF_CONDUCT.md). For interface changes, check keyboard navigation and visible focus, then describe any remaining [accessibility barriers](ACCESSIBILITY.md).
