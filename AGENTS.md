# Development conventions

Keep source, comments, repository documentation and commits in English. Keep credentials, personal data, browser state and local exports out of Git. Test with synthetic fixtures only.

Use Linux Node 24 and npm. Review new dependencies, justify additions and keep package-lock.json synchronized. Follow docs/DEVELOPMENT_SETUP.md. Run `npm run smoke` for browser tooling changes. Add focused tests for changed behavior and report what ran, failures and untested platforms. The fixture only tests the environment.

Treat the approved product direction and DESIGN.md when available as visual authority. Use Hallmark only explicitly in app scope. Keep navigation, density and cover recognition intact. Use Unslop only explicitly on rendered UI. Audit first, do at most one authorized targeted pass, then verify regressions. Further edits need demonstrated defects. Neither tool replaces functional tests or visual inspection.

Use the production build and loopback server for application checks. Run npm run typecheck, npm run lint, npm test, npm run build and npm run browser. Keep tests on disposable profiles. Never enable online discovery on a personal library for QA. See docs/HANDOFF.md before import or replacement.

See docs/architecture/README.md for current storage boundaries and test coverage. Start with docs/STATUS.md and docs/HANDOFF.md. See docs/COMPANION.md for the MV3 build and isolated tests. Never rebuild a served checkout. Keep browser grants opt-in and test against synthetic content only.
