# AGENTS.md

Instructions for contributors and coding agents working in `office-hours`.

## Local verification (CI parity)

GitHub Actions runs a single `verify` job in `.github/workflows/ci.yml` on every pull request and push to `main` using Node.js 22. Run the exact same verification sequence locally before pushing changes:

```sh
npm ci
npm test
npm run build
```

You can also run standalone typechecking at any time with:

```sh
npm run typecheck
```

### What each command checks

1. `npm ci` — Performs a clean, reproducible dependency install from `package-lock.json` (matching the lockfile cached in CI).
2. `npm run typecheck` — Runs `tsc -p tsconfig.json && tsc -p tsconfig.tests.json` with `"strict": true`, `"noUnusedLocals": true`, and `"noUnusedParameters": true` enabled:
   - `tsconfig.json` checks `src/` with `"types": []` so browser code stays isolated from Node globals.
   - `tsconfig.tests.json` extends `tsconfig.json` with `"types": ["node"]` and checks `tests/` and `vite.config.ts`.
3. `npm test` — Runs `node --experimental-strip-types --test tests/*.test.ts`, executing all 192 tests across 21 test files.
4. `npm run build` — Runs `npm run typecheck && vite build`, enforcing strict TypeScript type checking across source, tests, and config and verifying the production Vite bundle builds cleanly.

## Guardrails

- Requires Node.js 22.12+ (matches `node-version: 22` in `.github/workflows/ci.yml`).
- Do not weaken `tsconfig.json` or `tsconfig.tests.json` strict checks or skip tests to make verification pass.
- Keep `package-lock.json` in sync whenever dependencies in `package.json` change so `npm ci` and CI caching stay valid.
