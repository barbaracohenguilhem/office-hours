# Agent Instructions

## Runtime

- Requires Node.js `>=22.12.0` (pinned in `.nvmrc` as `22.12` and declared in `package.json` under `engines.node`).
- Both `vite` (`^8.2.2`) and the native TypeScript test runner (`node --experimental-strip-types --test tests/*.test.ts`) rely on Node.js 22.12 or newer.
- If a version manager (`nvm`, `fnm`) or CI runner (`actions/setup-node` with `node-version-file: .nvmrc`) is used, activate the runtime from `.nvmrc` before installing dependencies or running scripts.

## Local checks

Run these commands under Node.js 22.12 or newer before finalizing changes:

```sh
npm ci
npm run build
npm test
```
