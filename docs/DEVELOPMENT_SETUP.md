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

## Application checks

Use a clean, unserved checkout under a disposable parent directory. Start without release variables, profile paths, deployment credentials or a running application. Work from the repository root after the setup above.

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run browser
npm run companion
npm run beta
node beta/package-local.mjs
```

The default build clears build/ including any earlier Companion build. The beta build writes dist/. The package command expects a local build without QRUB_BETA_ORIGIN. No server startup or personal profile is needed. See the [dependency review](development/dependencies.md) for pin checks.

Playwright refreshes test-results/ between runs. [The app suite](../tests/app.spec.ts) uses an ephemeral loopback server with a synthetic SQLite library and saves captures under `../private/work/QRUB-005A/<PASS or latest>/` relative to the checkout. Keep that output separate from other work. The [fixture](../tests/fixture.mts) can also be started with `node tests/fixture.mts` after building. It prints the port and temporary directory. Open the printed port on 127.0.0.1 and stop with Ctrl+C.

## Extension and browser storage

Set QRUB_TEST_CHROME to an absolute path to a compatible full Chromium executable. The headless shell above cannot load extensions. Use the builds from the previous section and a clean environment, with no QRUB_TEST_PACKAGE override.

```bash
npm run extension-test
npm run beta-test
node tests/personal.mts
```

The beta test exercises the browser edition with a temporary extension, synthetic accounts and loopback. The last test remaps SQLite pairing to a disposable server on port 4296. Leave that port free. See [Companion](COMPANION.md) for platform-specific limits. For a manual browser-only trial follow [the local guide](LOCAL.md) in a new browser profile. Never expose the workspace as a static file server.
