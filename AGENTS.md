# AGENTS.md

Instructions for contributors and coding agents working in `office-hours`.

## Runtime

- Requires Node.js `>=22.12.0` (pinned in `.nvmrc` as `22.12` and declared in `package.json` under `engines.node`).
- Both `vite` (`^8.2.2`) and the native TypeScript test runner (`node --experimental-strip-types --test tests/*.test.ts`) rely on Node.js 22.12 or newer.
- If a version manager (`nvm`, `fnm`) or CI runner (`actions/setup-node` with `node-version-file: .nvmrc`) is used, activate the runtime from `.nvmrc` before installing dependencies or running scripts.

## Local verification (CI parity)

GitHub Actions runs a single `verify` job in `.github/workflows/ci.yml` on every pull request and push to `main` using Node.js 22. Run the exact same verification sequence locally under Node.js 22.12+ before pushing changes:

```sh
npm ci
npm test
npm run build
```

### What each command checks

1. `npm ci` — Performs a clean, reproducible dependency install from `package-lock.json` (matching the lockfile cached in CI).
2. `npm test` — Runs `node --experimental-strip-types --test tests/*.test.ts`, executing all 192 tests across 21 test files.
3. `npm run build` — Runs `tsc && vite build`, enforcing strict TypeScript type checking (`"strict": true` in `tsconfig.json`) and verifying the production Vite bundle builds cleanly.

## Guardrails

- Requires Node.js 22.12+ (pinned in `.nvmrc` and `package.json` `engines.node`, matching `node-version: 22` in `.github/workflows/ci.yml`).
- Do not weaken `tsconfig.json` strict checks or skip tests to make verification pass.
- Keep `package-lock.json` in sync whenever dependencies in `package.json` change so `npm ci` and CI caching stay valid.
