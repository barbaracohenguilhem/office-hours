# AGENTS.md

Instructions for contributors and coding agents working on `office-hours`.

## Environment

- Requires Node.js 22.12+ (or a later supported LTS), matching `.github/workflows/release.yml` and `README.md`.
- Keep `dist/` ignored in `.gitignore` and never commit built artifacts.

## Local verification (CI parity)

Run the same install, test, build, and artifact checks executed by `.github/workflows/release.yml`:

```sh
npm ci
npm test
npm run build
npm run verify:dist
```

- `npm test` runs the full Node test suite (`tests/*.test.ts`).
- `npm run build` runs strict TypeScript typechecking (`tsc`) and builds both entry points (`index.html` and `studio.html`) into `dist/` via Vite.
- `npm run verify:dist` runs `scripts/verify-dist.mjs` to confirm `dist/index.html`, `dist/studio.html`, `dist/favicon.svg`, and every local asset referenced by both HTML entry points exist and are non-empty.

## Release packaging check

To test the release archive and checksum steps locally (replace `v12.0.0` with the target tag):

```sh
RELEASE_TAG=v12.0.0
mkdir -p /tmp/office-hours-release
tar -czf "/tmp/office-hours-release/office-hours-${RELEASE_TAG}.tar.gz" -C dist .
(cd /tmp/office-hours-release && sha256sum "office-hours-${RELEASE_TAG}.tar.gz" > SHA256SUMS.txt && sha256sum -c SHA256SUMS.txt)
```

## Guardrails

- Preserve existing `package.json` scripts (`dev`, `build`, `preview`, `test`) and do not weaken tests or TypeScript compilation.
- When editing GitHub Actions workflows, default top-level `permissions` to `contents: read`, isolate write scopes to publish jobs, and pass `github.ref_name` through `env:` instead of interpolating it directly into `run:` shell commands.
