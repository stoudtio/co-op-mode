# Iron Foundry stack re-check (accessed 2026-12-10)
Labels: FACT = read from a primary source today; INFERENCE = my reading.

## 1. Versions (npm registry `npm view`, 2026-12-10)
| pkg | 2026-11-24 plan | today | published | delta |
|---|---|---|---|---|
| vite | 8.3.8 | **8.4.2** (8.4.0 on 11-26, 8.4.1 on 12-02, 8.4.2 on 12-08) | 2026-12-08 | minor bump; engines still node ^20.19 or >=22.12 |
| three | 0.187.0 | 0.187.0 (r187, GitHub latest release r187, 2026-10-30) | unchanged | none |
| @types/three | 0.187.0 | 0.187.0 | 2026-10-30 | none |
| vitest | 5.1.1 | **5.1.2** (2026-11-25); 5.2.0-beta.2 is only a beta | | patch; engines node ^22.12 / ^24 / >=26 |
| @playwright/test | 1.65.1 | **1.65.2** (2026-12-01); 1.66.0 beta published 2026-12-09/10 | | patch; 1.65 bundles Chromium 158.0.8127.18 |
| typescript | 7.0.2 | 7.0.2 (latest), 7.1.1-rc, 7.1.0-beta, 7.2.0-dev nightly | | none |
Plan lines to update: Vite 8.4.2, Vitest 5.1.2, Playwright 1.65.2. (Others unchanged.)
Breaking changes (FACT, release notes):
- Vite 8.4.0 (github.com/vitejs/vite release v8.4.0): features only (e.g. `server.fs.strict: 'extended'`, stabilised `--configLoader`, wasm source-phase imports). No breaking change affecting the plan found.
- Vitest 5.1.2 (github.com/vitest-dev/vitest release v5.1.2): bug fixes only.
- Playwright 1.65.0 notes: "no longer tests on Node.js 20; use 22, 24 or 26"; Docker images carry Node 26. Pin Node 22 or 24 in CI (already needed by Vitest 5). 1.65.2 is bug fixes.
- three: no new release; the wiki Migration Guide (github.com/mrdoob/three.js/wiki/Migration-Guide) already lists 187 to 188 changes (lighting/AO, LightProbe deprecation, `builtinGIContext` removal), so r188 will change lighting looks (INFERENCE: r188 not yet on npm). 186 to 187 notes: TSL coercion, `setViewport`/`setScissor` no longer scale by pixel ratio with a render target bound. Stay on r187.

## 2. SwiftShader / Chrome (item b)
FACT (chromium.googlesource.com/chromium/src/+/main/docs/gpu/swiftshader.md, read today): automatic SwiftShader WebGL fallback is deprecated; "WebGL context creation will soon fail instead of falling back." Opt-in remains and works: `--use-gl=angle --use-angle=swiftshader-webgl --enable-unsafe-swiftshader`. Page does not mention Linux/macOS removal or a date. Note the page's flag is `swiftshader-webgl`, not plain `swiftshader`; plain `--use-angle=swiftshader` is documented there as the GLES driver, not the WebGL fallback.
FACT (blink-dev "Intent to Remove: SwiftShader Fallback", groups.google.com/a/chromium.org/g/blink-dev/c/yhFguWS_3pM, via search 2026-12-10): deprecation from Chrome 130; Chrome 139 Finch experiments removing SwiftShader on macOS and Linux (Windows moves to WARP). I could not find a shipped hard removal on Linux. A Feb 2026 Chromium Gerrit change ("Add feature that disallows GLES2 fallback") still says SwiftShader is allowed when `--enable-unsafe-swiftshader` is set. No chromestatus fetch was done (unverified).
FACT (Playwright): v1.65.0 bundles Chromium 158 (2026-11-05). Searching microsoft/playwright issues found no open SwiftShader/WebGL breakage; closed issue #38476 "do not force swiftshader on chromium mac" (2026-02-24) shows Playwright forces SwiftShader args itself on some platforms. I did NOT run a GitHub-hosted runner today, so "what bundled Chromium does on ubuntu runners" is unverified; INFERENCE: the opt-in flag still works with Chromium 158 and the existing plan holds.
Recommendation (robust, in priority order):
1. Primary: keep the flag set in `playwright.config.ts` `launchOptions.args: ['--use-angle=swiftshader-webgl','--use-gl=angle','--enable-unsafe-swiftshader']` (use the documented `swiftshader-webgl` spelling; keep the old pair as a one-line alternative if the first red run).
2. Make the renderer optional: `?headless` / `?renderer=none` skips `WebGLRenderer` and runs the same `step()` loop plus exposes `window.__game` state. The Playwright smoke asserts state (the player moved, the loop ticked) so it never depends on WebGL. Run a second, non-required WebGL test that is allowed to fail loudly only by being deleted if the flag dies (CLAUDE rule: no skipped tests, so make this decision once, not conditionally).
3. Cheapest and most durable: put the real logic assertions in Vitest against `step()`; Playwright only proves the bundle boots and loops.

## 3. Package manager (item a)
FACT (vite.dev/guide/static-deploy.html, read 2026-12-10): the official GitHub Pages workflow uses `npm ci`, `npm run build`, and `actions/setup-node` with `cache: 'npm'`. Vitest/Vite/Playwright docs are npm-first.
Recommendation: **npm** for the standalone repo. Reasons: matches the official workflow with zero edits (INFERENCE: fewest moving parts for a build-in-public series, copy-paste friendly for viewers), `package-lock.json` works with `npm ci` and setup-node cache, no Corepack/Yarn-version pinning. Yarn would add Corepack or `packageManager` pinning for no benefit in a 1-app repo. Pin Node via `.nvmrc` and `engines` (>=22.12).

## 4. Renderer seam: current facts (short)
- three.js: latest release r187 (2026-10-30). Package exports `three/webgpu` (checked 2026-11-24 by the original research; README today says builds include WebGL and WebGPU renderers). Migration Guide shows `WebGPURenderer` and TSL still change API between releases (TSL coercion in r187; r188 changes `builtinGIContext`, lighting nodes; `WebGLCubeRenderTarget` incompatible with WebGPURenderer). INFERENCE: usable but still moving; the migration guide has no "production-ready/default" statement. Keep WebGLRenderer for v0.
- Babylon.js: latest 9.39.0 (npm `@babylonjs/core`, 2026-12-08); 9.0.0 released 2026-03-26 (GitHub release 9.0.0); weekly-ish minor releases. Major is 9.
- Seam is sound: only `src/render/` imports three, so swapping is isolated to that folder.

## 5. GitHub Pages workflow (vite.dev/guide/static-deploy.html, 2026-12-10)
Single `deploy` job on ubuntu-latest, triggers push to main + workflow_dispatch; permissions contents: read, pages: write, id-token: write; concurrency group `pages`, cancel-in-progress true. Actions (page pins SHAs with version comments): actions/checkout v7.0.1, actions/setup-node v7.1.0 (`node-version: lts/*`, `cache: npm`), `npm ci`, `npm run build`, actions/configure-pages v6.0.0, actions/upload-pages-artifact v5.0.0 (`path: ./dist`), actions/deploy-pages v5.0.1 (`id: deployment`). Settings > Pages > Source = GitHub Actions. Copy SHAs from the page. Change `lts/*` to a pinned Node 22/24, and add `working-directory: games/iron-foundry` plus `path: games/iron-foundry/dist` if it stays in the co-op-mode subfolder. `base: './'` is fine for a project site.
Not verified: my WebFetch gave a summary, not the YAML text, so SHAs were not captured.
