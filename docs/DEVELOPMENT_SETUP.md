# Development setup

Verified on Ubuntu 26.04 x86-64 under WSL2 with Linux Node 24.24.0, npm 11.21.3 and Python 3.14.4. Use Bash, curl and sha256sum. In a prepared workspace, source the local environment first and use its existing browser cache. For an independent checkout with compatible Linux tools, run from the repository root in a fresh shell.

```bash
export PLAYWRIGHT_BROWSERS_PATH="${PLAYWRIGHT_BROWSERS_PATH:-$PWD/.cache/ms-playwright}"
npm ci --ignore-scripts --no-audit --no-fund
bash tests/install-browser.sh
npm run smoke
```

The lockfile pins Playwright Test 1.66.1. The installer checks Playwright's dry-run URL and target, then extracts just the Linux x64 Chrome Headless Shell build 1260. The SHA256 pin records the original HTTPS download. Update the URL, revision and reviewed digest together when upgrading. Use a dedicated cache. The standard Playwright installer can add FFmpeg and prune manually extracted builds.

For launch errors, check the selected Linux executable with `node -p process.execPath` and inspect dependencies with `ldd "$PLAYWRIGHT_BROWSERS_PATH"/chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell`. Supply missing libraries through the local environment. This host needed libnspr4, libnss3 and libasound2t64. Use a session permitted to open loopback and browser IPC sockets.

The smoke test serves two in-memory HTML pages on an ephemeral IPv4 loopback port. It checks input, navigation, layout, browser errors, network requests and shutdown. Inspect desktop.png and mobile.png under test-results/ after each run. Playwright refreshes that directory on the next run. Mobile here means viewport size only.

## Application

Use Linux Node 24.24 and npm 11 with the prepared Bash environment. From the workspace parent of this repository run the following.

```bash
source private/runtime/env.sh
cd alpha2
npm run typecheck
npm run lint
npm test
npm run build
npm run browser
bash run-local.sh --preview
```

For a new checkout, provision the runtime first and run the dependency and browser setup above before the checks. The local Bash helper is workspace-specific. A compatible Linux environment with the browser cache variable and required libraries also works. The candidate serves built HTML and referenced bundles from build/. Preserve dist/ for existing processes. Rebuild with the server stopped after client changes. Never use a filesystem server on the workspace root. Avoid installing global tools.

In this workspace the candidate is a linked worktree named alpha2 beside project. Start it with Bash, Python 3, flock and fuser available. The normal personal command npm start requires an existing database. For a new, intentionally empty workspace only, run `npm run recover -- --empty` before startup. It refuses an existing state directory. For a first workbook import use the separate procedure in HANDOFF.md. Never initialize over missing or damaged state. Port changes such as `npm start -- 4274` use the same database. Use only one personal process. Stop with Ctrl+C.

Unit tests use disposable Linux temporary roots. Browser tests start a dedicated synthetic fixture on an ephemeral port, without the live provider worker. They write synthetic captures outside the repository under the workspace QA directory private/work/QRUB-002.1/latest. Run against the current build. The original smoke fixture is independent. Neither test command initializes, restores or resets a personal profile.

## Independent checkout

For a separate machine use a fresh parent directory and clone into a child named project. Install Linux Node 24 and npm 11 on PATH and use the browser cache export above in every new shell. The workspace helper is optional. Install the required shared libraries through your normal Linux setup, or point LD_LIBRARY_PATH at a compatible local library directory. Run the smoke sequence above, then the application checks from inside the checkout. Skip the helper, directory change and personal startup in that sequence.

To explore synthetic records after building, run `node tests/fixture.mts`. It prints a JSON object with an ephemeral port and temporary profile root. Visit http://127.0.0.1 with that port. Stop with Ctrl+C. Its demo database is disposable and the online worker is disabled. Browser tests refresh generated outputs, so use a dedicated checkout when preserving earlier QA artifacts.
