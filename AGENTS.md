# AGENTS.md

Instructions for contributors and coding agents working in `office-hours`.

## Local verification (CI parity)

GitHub Actions runs a single `verify` job in `.github/workflows/ci.yml` on every pull request and push to `main` using Node.js 22. Run the exact same CI verification sequence plus Biome lint and format checks locally before committing or pushing changes:

```sh
npm ci
npm run check
npm test
npm run build
```

### Verification commands

- **Clean install (`npm ci`)** — Performs a clean, reproducible dependency install from `package-lock.json` (matching the lockfile cached in CI) and installs `lefthook` hooks via `prepare`.
- **Lint (strict)**:
  ```sh
  npm run lint
  ```
- **Format check (strict)**:
  ```sh
  npm run format:check
  ```
- **Combined lint, format, and import-order check**:
  ```sh
  npm run check
  ```
- **Auto-format files**:
  ```sh
  npm run format
  ```
- **Test suite (`npm test`)** — Runs `node --experimental-strip-types --test tests/*.test.ts`, executing all 192 tests across 21 test files.
- **Type-check and production build (`npm run build`)** — Runs `tsc && vite build`, enforcing strict TypeScript type checking (`"strict": true` in `tsconfig.json`) and verifying the production Vite bundle builds cleanly.

## Guardrails

- Requires Node.js 22.12+ (matches `node-version: 22` in `.github/workflows/ci.yml`).
- Do not weaken `tsconfig.json` strict checks or skip tests to make verification pass.
- Keep `package-lock.json` in sync whenever dependencies in `package.json` change so `npm ci` and CI caching stay valid.
- All Biome checks run in strict mode and exit non-zero on errors. Do not disable core Biome lint rules or bypass pre-commit hooks (`--no-verify`) to make a check pass.

## Pre-commit hooks

`lefthook` is configured in `lefthook.yml` and installed automatically via `npm install` (`prepare` script). On `git commit`, `lefthook` runs `biome check` strictly against staged TypeScript, JavaScript, JSON, and CSS files only, blocking commits with lint or formatting errors.

## Formatting and editor alignment

- Formatter and linter configuration lives in `biome.json` (2-space indentation, LF line endings, 100-character line width, single quotes for JS/TS, recommended Biome rules).
- `.editorconfig` and `.vscode/settings.json` mirror `biome.json` so editors format on save consistently.
- Generated build artifacts (`dist/`), `node_modules/`, and `package-lock.json` are excluded from Biome checks.

## Staged adoption path and git blame

This repository supports two clean adoption strategies for formatting guardrails:

1. **Dedicated baseline formatting commit (used here)**: Run full-repo formatting (`npm run format`) and baseline lint cleanup in one isolated commit separate from feature changes, and record its SHA in `.git-blame-ignore-revs` so `git blame` remains readable (`git config blame.ignoreRevsFile .git-blame-ignore-revs`).
2. **Incremental staged-only rollout**: When adopting on active branches, rely on `lefthook`'s staged-file pre-commit hook to enforce compliance on every touched file while pairing with a strict CI gate (`npm run lint`, `npm run format:check`, `npm run build`, `npm test`) on pull requests.
