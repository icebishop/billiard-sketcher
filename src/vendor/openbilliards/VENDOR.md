# Vendored OpenBilliards kernel

| Field | Value |
| --- | --- |
| Source | https://github.com/facebookexperimental/openbilliards |
| Pinned commit | `d91013e479272f65533b508a4c851b549659a3b1` |
| Kernel version string | `0.1.0+snapshot` (from `kernel_version()`) |
| `pool_wasm_bg.wasm` SHA-256 | `f4559ab99d55eb0a2fd3df8e5ee03ed43e1e3c82184c6e92bbfeff1b45c26b6c` |
| Kernel build id (`KERNEL_BUILD`) | `f4559ab99d55` |
| Copy date | 2026-12-30 |

The version string does not identify a build, so `manifest.js` also exports the
commit SHA and the wasm hash prefix.

## What was copied

| Here | Upstream path at the pinned commit |
| --- | --- |
| `pool-wasm/` | `web/dist/pool-wasm/` (wasm-bindgen glue, wasm binary, `.d.ts`, license files) |
| `pool-sdk/` | `web/dist/pool-sdk/` (compiled TypeScript SDK: `*.js`, `*.d.ts`) |
| `LICENSE`, `NOTICE`, `THIRD_PARTY_NOTICES.md` | repository root |

Every file was checked against the upstream git blob hash. The files are not
modified.

Not copied: `web/dist/pool-rules/`. `pool-sdk/rules/backend.js` imports it
dynamically only when the SDK rules engine is used. The sketcher does not use
that engine.

## License summary

- OpenBilliards is MIT licensed (`LICENSE`, Copyright (c) Meta Platforms, Inc.
  and affiliates).
- Parts of the physics kernel are derived from pooltool and stay under the
  Apache License 2.0. See `NOTICE`, `THIRD_PARTY_NOTICES.md`,
  `pool-wasm/LICENSE-Apache-2.0.txt` and `pool-wasm/NOTICE-pooltool.txt`.
- Rust crates compiled into the wasm binary are under MIT or MIT-compatible
  terms. See `pool-wasm/LICENSE-rust-crates.txt`.

## Updating

1. Copy `web/dist/pool-wasm/` and `web/dist/pool-sdk/` from the new commit,
   plus the root `LICENSE`, `NOTICE` and `THIRD_PARTY_NOTICES.md`.
2. Run `sha256sum pool-wasm/pool_wasm_bg.wasm` and update this file and
   `manifest.js` (`COMMIT`, `KERNEL_BUILD`, and `PINNED_KERNEL_VERSION` if
   `kernel_version()` changed).

## Loading in the Vite build (verified)
Checked with Vite 8.2.2 (`npm run build` + `npm run preview`, Chromium via Playwright).

Working approach (no fallback needed):

- `vite.config.js` sets `worker: { format: 'es' }`.
- The app creates the worker with
  `new Worker(new URL('./simulation/kernelWorker.js', import.meta.url), { type: 'module' })`
  only after a user action.
- The worker does `import * as glue from '.../pool-wasm/pool_wasm.js'` and
  `await init(glue)` from `pool-sdk/index.js`. The glue finds its sibling wasm
  through `new URL('pool_wasm_bg.wasm', import.meta.url)`, and Vite emits it as
  a hashed same-origin asset (`assets/pool_wasm_bg-<hash>.wasm`).
- Results: no `.wasm` or worker request before the first click. After the click
  the browser requests `assets/kernelWorker-<hash>.js` and the wasm. The worker
  posts `{ type: 'ready', version: '0.1.0+snapshot' }`.
- The `?url` fallback was not used.
- Build warning: `pool-sdk/engine.js` imports `node:fs/promises` and `node:url`
  only inside its Node branch. Vite externalizes them for the browser. The
  warning is harmless and the branch never runs in the browser.
