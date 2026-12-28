# Dependency review

Snapshot of main at `85a6619`, 2026-12-28. Recheck the [manifest](../../package.json) and [lockfile](../../package-lock.json) before changing a version.

- A clean Linux install with Node 24.24.0 and npm 11.21.3 resolved all 15 direct pins. All 122 non-root lock entries had integrity and license metadata and registry.npmjs.org URLs. The lock includes packages for other platforms. Metadata alone does not establish redistribution rights.
- The public npm registry returned no reported vulnerabilities for this lock and no outdated direct dependencies at review time. No version changes were made. These checks do not assess application logic or unreported issues.
- The browser shell installer pins a revision and archive digest separately. The extension and OAuth fixture tests also need full Chromium. Never update the browser digest from an unverified local archive.

| Surface | Direct packages at review | Recheck when upgrading |
| --- | --- | --- |
| Browser and UI | react and react-dom 19.3.1, lucide-react 1.96.0 | Matching React types, focus, keyboard and narrow layouts |
| Shared data | zod 4.6.7, @noble/hashes 2.5.1 | Parsing historical backups and exact payload checksums |
| Server and sign-in | sharp 0.35.6, ipaddr.js 2.5.0, jose 6.3.1 | Native image loading, origin checks, Worker bundle and auth fixtures |
| Build and test | vite 8.4.6, typescript 7.1.2, @biomejs/biome 2.6.12, @playwright/test 1.66.1 | Both production builds, CLI options and browser pins |
| Type declarations | @types/node 26.6.12, @types/react 19.3.4, @types/react-dom 19.3.0 | Node types are two majors ahead of the Node 24 runtime. Keep runtime tests on 24. Evaluate aligning the types in a separate change. |

## Repeat in a disposable checkout

Run the last two commands only when registry access is intended. npm audit sends dependency information to the configured registry. Check its response and exit status, including network errors.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm ls --depth=0
npm audit --json
npm outdated --json
```

Review any upgrade separately. Check [CI](../../.github/workflows/check.yml), [the browser installer](../../tests/install-browser.sh), [the local package notice list](../../beta/package-local.mjs), and both client builds. The project typecheck covers src and server. Runtime fixtures also exercise the extension, Worker and tests.

## Source checks in Companion 0.7.0

The candidate adds one pinned build dependency, htmlparser2 12.0.0. A Manifest V3 worker has no page DOM. The streaming parser reads chapter links and image metadata without executing page scripts. Vite bundles its tokenizer and entities locally. The [packager](../../companion/build.mjs) ships both licenses. The seven new lock entries include transitive dependencies. The earlier registry audit predates this change.
