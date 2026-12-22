# AGENTS.md

Instructions for contributors and coding agents working in `office-hours`.

## Runtime

- Requires Node.js `>=22.12.0` (pinned in `.nvmrc` as `22.12` and declared in `package.json` under `engines.node`, matching `node-version: 22` in `.github/workflows/ci.yml` and `.github/workflows/release.yml`).
- Both `vite` (`^8.2.2`) and the native TypeScript test runner (`node --experimental-strip-types --test tests/*.test.ts`) rely on Node.js 22.12 or newer.
- If a version manager (`nvm`, `fnm`) or CI runner (`actions/setup-node` with `node-version-file: .nvmrc`) is used, activate the runtime from `.nvmrc` before installing dependencies or running scripts.
- Keep `dist/` ignored in `.gitignore` and never commit built artifacts.

## Local verification (CI parity)

GitHub Actions runs a single `verify` job in `.github/workflows/ci.yml` on every pull request and push to `main` (`npm ci`, `npm test`, `npm run build`), and `.github/workflows/release.yml` additionally runs `npm run verify:dist` on `v*` tag releases using Node.js 22. Run the full verification sequence locally under Node.js 22.12+ before pushing changes:

```sh
npm ci
npm test
npm run build
npm run verify:dist
```

### What each command checks

1. `npm ci` — Performs a clean, reproducible dependency install from `package-lock.json` (matching the lockfile cached in CI).
2. `npm test` — Runs `node --experimental-strip-types --test tests/*.test.ts`, executing all 192 tests across 21 test files.
3. `npm run build` — Runs `tsc && vite build`, enforcing strict TypeScript type checking (`"strict": true` in `tsconfig.json`) and building both production entry points (`index.html` and `studio.html`) into `dist/` via Vite.
4. `npm run verify:dist` — Runs `scripts/verify-dist.mjs` to confirm `dist/index.html`, `dist/studio.html`, `dist/favicon.svg`, and every local asset referenced by both HTML entry points exist and are non-empty.

## Release packaging check

To test the release archive and checksum steps locally (replace `v12.0.0` with the target tag):

```sh
RELEASE_TAG=v12.0.0
mkdir -p /tmp/office-hours-release
tar -czf "/tmp/office-hours-release/office-hours-${RELEASE_TAG}.tar.gz" -C dist .
(cd /tmp/office-hours-release && sha256sum "office-hours-${RELEASE_TAG}.tar.gz" > SHA256SUMS.txt && sha256sum -c SHA256SUMS.txt)
```

## Guardrails

- Requires Node.js 22.12+ (pinned in `.nvmrc` and `package.json` `engines.node`, matching `node-version: 22` in `.github/workflows/ci.yml` and `.github/workflows/release.yml`).
- Preserve existing `package.json` scripts (`dev`, `build`, `preview`, `test`) and do not weaken `tsconfig.json` strict checks or skip tests to make verification pass.
- Keep `package-lock.json` in sync whenever dependencies in `package.json` change so `npm ci` and CI caching stay valid.
- When editing GitHub Actions workflows, default top-level `permissions` to `contents: read`, isolate write scopes to publish jobs, and pass `github.ref_name` through `env:` instead of interpolating it directly into `run:` shell commands.
