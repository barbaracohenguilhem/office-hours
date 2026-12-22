# Repository Agent Guidelines

## Local Verification Commands

Requires Node.js 22.12+ (or a later supported LTS). Run all verification steps from the repository root:

```sh
npm ci
npm test
npm run build
npm run smoke-check
```

- `npm test`: Runs the full Node.js test suite (`tests/*.test.ts`).
- `npm run build`: Runs strict TypeScript type-checking (`tsc`) followed by the multi-entry Vite production build (`dist/index.html` and `dist/studio.html`).
- `npm run smoke-check`: Verifies `dist/index.html`, `dist/studio.html`, and all referenced local assets on disk, then launches `npm run preview` on port `4173` and verifies HTTP 200 responses, root markup, and referenced assets over HTTP.

## CI/CD Workflows

- `.github/workflows/deploy.yml`: Triggered on pushes to `main` and `workflow_dispatch`. Runs `build` (`npm ci`, `npm test`, `npm run build`), gates deployment behind `smoke-check` (`npm run smoke-check`), and deploys `dist/` to the configured GitHub Environment (`production` or `staging`).
- `.github/workflows/release.yml`: Triggered on `v*` Git tags. Runs `npm ci`, `npm test`, `npm run build`, and `npm run smoke-check`, packages `dist/` into `office-hours-<tag>.tar.gz` with `SHA256SUMS.txt`, signs build provenance via `actions/attest-build-provenance`, and publishes a GitHub Release.

## Deployment Environment & Secrets

Configure the following secrets inside the protected GitHub Environment (`production` and, if used, `staging`) rather than in repository files:

- `VERCEL_TOKEN`: Least-privilege Vercel token scoped to deployments.
- `VERCEL_ORG_ID`: Target Vercel organization/team ID.
- `VERCEL_PROJECT_ID`: Target Vercel project ID for `office-hours`.

## Guardrails

- Keep `dist/` ignored in `.gitignore` — never commit built bundles.
- Keep top-level workflow `permissions` at `contents: read` and grant write permissions only on publishing or deployment jobs.
- Always pass event values such as `github.ref_name` or workflow inputs through step `env:` variables instead of interpolating them directly into shell commands.
- Use unique artifact names across build, smoke-check, and release jobs to prevent collisions across concurrent runs.
