# AGENTS.md

Instructions for contributors and coding agents working in `office-hours`.

## Local verification (CI parity)

Requires Node.js 22.12+ (or a later supported LTS, matching `node-version: 22` in `.github/workflows/ci.yml`). GitHub Actions runs a single `verify` job in `.github/workflows/ci.yml` on every pull request and push to `main`, and `.github/workflows/deploy.yml` / `.github/workflows/release.yml` additionally run preview smoke checks. Run the full verification sequence from the repository root before pushing changes:

```sh
npm ci
npm test
npm run build
npm run smoke-check
```

### What each command checks

1. `npm ci` — Performs a clean, reproducible dependency install from `package-lock.json` (matching the lockfile cached in CI).
2. `npm test` — Runs `node --experimental-strip-types --test tests/*.test.ts`, executing all 192 tests across 21 test files.
3. `npm run build` — Runs `tsc && vite build`, enforcing strict TypeScript type checking (`"strict": true` in `tsconfig.json`) and building the multi-entry Vite production bundle (`dist/index.html` and `dist/studio.html`).
4. `npm run smoke-check` — Verifies `dist/index.html`, `dist/studio.html`, and all referenced local assets on disk, then launches `npm run preview` on port `4173` and verifies HTTP 200 responses, root markup, and referenced assets over HTTP.

## CI/CD Workflows

- `.github/workflows/ci.yml`: Triggered on pull requests and pushes to `main`. Runs `npm ci`, `npm test`, and `npm run build` in the `verify` job.
- `.github/workflows/deploy.yml`: Triggered on pushes to `main` and `workflow_dispatch`. Runs `build` (`npm ci`, `npm test`, `npm run build`), gates deployment behind `smoke-check` (`npm run smoke-check`), and deploys `dist/` to the configured GitHub Environment (`production` or `staging`).
- `.github/workflows/release.yml`: Triggered on `v*` Git tags. Runs `npm ci`, `npm test`, `npm run build`, and `npm run smoke-check`, packages `dist/` into `office-hours-<tag>.tar.gz` with `SHA256SUMS.txt`, signs build provenance via `actions/attest-build-provenance`, and publishes a GitHub Release.

## Deployment Environment & Secrets

Configure the following secrets inside the protected GitHub Environment (`production` and, if used, `staging`) rather than in repository files:

- `VERCEL_TOKEN`: Least-privilege Vercel token scoped to deployments.
- `VERCEL_ORG_ID`: Target Vercel organization/team ID.
- `VERCEL_PROJECT_ID`: Target Vercel project ID for `office-hours`.

## Guardrails

- Requires Node.js 22.12+ (matches `node-version: 22` in `.github/workflows/ci.yml`).
- Do not weaken `tsconfig.json` strict checks or skip tests to make verification pass.
- Keep `package-lock.json` in sync whenever dependencies in `package.json` change so `npm ci` and CI caching stay valid.
- Keep `dist/` ignored in `.gitignore` — never commit built bundles.
- Keep top-level workflow `permissions` at `contents: read` and grant write permissions only on publishing or deployment jobs.
- Always pass event values such as `github.ref_name` or workflow inputs through step `env:` variables instead of interpolating them directly into shell commands.
- Use unique artifact names across build, smoke-check, and release jobs to prevent collisions across concurrent runs.
