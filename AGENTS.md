# Agent & Contributor Guide

## Local Verification Commands

Run these checks from the repository root before committing or opening a pull request:

```sh
npm run typecheck
npm test
npm run build
```

- `npm run typecheck` runs `tsc -p tsconfig.json && tsc -p tsconfig.tests.json` with strict mode, `noUnusedLocals`, and `noUnusedParameters` enabled.
  - `tsconfig.json` checks `src/` with `"types": []` so browser code stays isolated from Node globals.
  - `tsconfig.tests.json` extends `tsconfig.json` with `"types": ["node"]` and checks `tests/` and `vite.config.ts`.
- `npm test` runs the Node test suite (`node --experimental-strip-types --test tests/*.test.ts`).
- `npm run build` runs `npm run typecheck` followed by `vite build`.
