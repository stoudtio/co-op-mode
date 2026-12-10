# Prototype reuse audit for Iron Foundry v0

Read-only audit, 2026-12-10, via `git show`/`git ls-tree` of local-only prototype branches in a private repo. Citation format: `branch@sha:path`.
`E` = `docs/design/warrior-mage/engine-comparison` (the prototype package root, same path on all prototype branches).
Branch tips: engine-compare `f1b6435991`, axel-blender `7832ceb1cb`, axel-reference `a6715247e0`, axel-generators `b8f725a2c1` (each stacks on the previous; generators is a superset of all four). research/engine `28d544f543`, research/assets `1b1ccce983`, origin/feat/iron-horizon `4dda70bdde`, origin/claude/setup-iron-horizon-game-cIsdI `8259e78532`, origin/claude/setup-iron-horizon-unity-gpQmr `34fe42d55b`.

## 1. Inventory

### Prototype family (one stacked chain; take `codex/prototype-axel-generators` as the superset)
Stack: engine-compare (39 files, +2976) -> +blender (59 files, +4600) -> +reference (72, +5128) -> +generators (82, +5404). All based on main `93c02000f4`, all local-only.

| Branch | What it adds | Size | Builds standalone? |
|---|---|---|---|
| `prototype/warrior-mage-engine-compare@f1b6435991` | Babylon+Havok vs Three+Rapier first-person courtyard "Relic"; shared `world.ts`/`game.ts`/`main.ts` + per-engine adapters; procedural articulated hero + third-person chase camera; 3 procedural Axel studies (`axel-character.ts`, `axel-motion.ts`) | 39 files; `E/package-lock.json` 1233 lines; `public/axel-concepts.png` 2.4 MB | Yes. Own `package.json` (npm, not yarn), vite 7.3.6, three 0.186.0, @types/three 0.186.0, typescript 5.9.3, @babylonjs/core 9.27.1, @babylonjs/havok 1.3.14, @dimforge/rapier3d-compat 0.20.0 (`codex/prototype-axel-generators@b8f725a2c1:E/package.json`). Scripts: dev (port 4317), build = `tsc --noEmit && vite build`, lint = tsc strict. README says "monorepo manifest is untouched". |
| `codex/prototype-axel-blender@7832ceb1cb` | Original Blender-scripted Axel: 50 bones, 87,736 tris, 9 clips (Idle, Run, Jump, Aim, Fire, Pull, Blast, Grip, Deform); `.glb` 2,993,924 B; `tools/axel-blender/*.py`; rig validator; ClaudeCraft research docs | +59 files | Browser build uses committed GLB; regenerating needs Blender 5.2.2 on PATH (`E/research/AXEL-BLENDER.md`) |
| `codex/prototype-axel-reference@a6715247e0` | "Reference-driven" Axel built in TS (`src/axel-reference-model.ts`, 200 lines, RoundedBox/Extrude/Tube geometry, blond hair, almond eyes, cyan seams, faceted crystal sword); exported GLB 6,457,616 B, 113,976 tris, 355 primitives, 4 clips (hero, run, strike, cast), articulated rigid parts, NOT skinned (`E/public/models/axel/axel-reference-study.json`) | +72 files | Yes (same package) |
| `codex/prototype-axel-generators@b8f725a2c1` | Meshy/Rodin comparison scaffolding, 4 gpt image_gen reference PNGs (`public/references/axel-generation/`), GLB comparison viewer (`axel-import-lab.ts`), Iron World library notes | +82 files | Yes. But NO Meshy GLB ever landed: "no local GLB or Blender integration is claimed" (`E/research/AXEL-GENERATOR-COMPARISON.md`). Rodin untested. |
| `research/warrior-mage-engine@28d544f543` | One doc, 43 lines (`docs/research/warrior-mage-engine.md`): recommends Babylon+Havok first, Three+Rapier alternate; WebGL2 baseline | 1 file | n/a (docs) |
| `research/warrior-mage-assets@1b1ccce983` | One doc, 62 lines (`docs/research/warrior-mage-assets.md`): glTF/Blender pipeline, CC0 candidates (Quaternius, Poly Haven, Kenney) | 1 file | n/a (docs) |

Note: the research docs and engine-compare README were authored by Codex agents ("Authored by Codex" / "Prepared by Codex"), mostly unmeasured claims; both state "no ... performance measured".

### Iron Horizon branches (name collision only, different game)
| Branch | What | Verdict |
|---|---|---|
| `origin/claude/setup-iron-horizon-game-cIsdI@8259e78532` | Phaser 3 + Next 16 2D top-down; `apps/iron-horizon/` (21 files, +1998). BootScene generates all textures programmatically ("no external assets needed", `apps/iron-horizon/CLAUDE.md`). Axel = blond, dark armour, cyan accents, crystal sword. 4-dir movement speed 160 (`src/game/entities/Player.ts`). | 2D, Nx-monorepo-coupled (project.json, no package.json). Ignore. |
| `origin/claude/setup-iron-horizon-unity-gpQmr@34fe42d55b` | Unity 2D C# (25 files, +5905): AxelController, CameraController (2D smooth follow, look-ahead, shake), Collectible.cs, GameManager | 2D Unity. Ignore (Collectible/GameManager are Unity-API code). |
| `origin/feat/iron-horizon@4dda70bdde` | Unity 6.3 LTS 2D; 152 files, +14101; `IronHorizon/` and `IronHorizonUnity/` duplicate trees; ForgeWarden boss (756 lines), PlayerController (moveSpeed 7, dash 20 for 0.15 s, cd 0.5 s) | 2D Unity, only `.meta` sprite folders, no art binaries. Ignore. The branch is also stale-main-based (carries unrelated apps). |

None of the three Iron Horizon branches contains any Three.js code or any binary art asset.

## 2. Provenance and licensing (matters for a kids' public channel)

- **Character identity**: Axel is the Co-designer's design ("Iron World designs"; "Source artwork supplied by Jason from the Co-designer's Iron World designs", `codex/prototype-axel-generators@b8f725a2c1:E/research/AXEL-GENERATOR-COMPARISON.md`; `E/research/IRON-WORLD-LIBRARY.md`). The reference image is `E/public/references/axel-target.png` ("user-supplied ... unmodified", `AXEL-REFERENCE.md`). Good for the co-design story; fine to reuse.
- **Procedural models (reference GLB, rig GLB, TS geometry)**: authored in code, "no external models, textures, stock clips or motion capture" (`AXEL-BLENDER.md`; rig json: "Original scripted geometry and animation; no external assets"). Clean provenance. The only data texture is a seeded-noise roughness map generated in code (`axel-reference-model.ts`).
- **AI-generated images (clear flag)**: `axel-front/side/back/sword.png` and `axel-concepts.png` were made with the Codex built-in `image_gen` from the Co-designer's art (`axel-generation/manifest.json`: "Generated views are interpretations ... hidden rear armor inferred"; sha256s recorded). These are AI-derived 2D images; fine as private reference, but for the public channel treat as not-for-display unless the Executive Producer decides to disclose it. Note three of the four are explicitly inferred (side/back/sword).
- **Meshy (Meshy 6 Lite free tier)**: output licensed CC BY 4.0, required credit line "Model created with Meshy - CC BY 4.0 License." (`AXEL-GENERATOR-COMPARISON.md`); free downloads limited to Lite; paid models need subscription; the Executive Producer ruled out any fee. Meshy output for Axel is AI-generated image-to-3D of a kid's artwork. **It was never downloaded, so there is nothing to reuse.** Rodin: "Awaiting sign-in, not tested."
- **ClaudeCraft (external repo)**: `CLAUDECRAFT.md` studies `levy-street/world-of-claudecraft@cecebab4da` as architecture reference. It contains credited Kenney sprites and 1,390 GLBs. Nothing is copied into the branch (docs and an inspection script only), but do NOT lift code or assets from it without checking its license; its `claudecraft-*.md` files quote its structure.
- **Design drift to be aware of**: Iron World doc names the sword "Nova Blade" and "removes the earlier pickaxe"; the duo image shows a taller copper-armoured Axel (`IRON-WORLD-LIBRARY.md`). Iron Foundry v0's "crystal sword + pickaxe on back" conflicts; confirm with the co-designer which is canonical.
- **Engine licenses**: Three MIT, Babylon Apache-2.0, Havok package MIT, Rapier Apache-2.0 (`research/warrior-mage-engine@28d544f543:docs/research/warrior-mage-engine.md`).

## 3. Three.js-side code worth lifting

All numbers below are from `prototype/warrior-mage-engine-compare@f1b6435991:E/src/game.ts` (first-person-oriented, `update()`), `E/src/world.ts`, `E/src/three.ts` unless noted.

### Movement tuning (copyable numbers, UNPROVEN for third-person platforming; "Combat numbers are temporary test settings", README)
- Walk 5.5 m/s, sprint (Shift) 9, crouch 3.4, slide 13 for 0.65 s (needs sprint-forward + C).
- Gravity 23 m/s^2; jump impulse 8.5 m/s; double jump (max 2 jumps). Apex = 8.5^2/(2*23) = 1.57 m single jump (my arithmetic).
- Dash 22 m/s for 0.18 s, cooldown 1.4 s, horizontal only, in move dir (or look dir if idle).
- Capsule: radius 0.32, standing 1.8 m, crouched 1.05 m; Rapier autostep 0.3, snap-to-ground 0.18, max slope 45 deg, skin 0.015 (`three.ts`).
- Fixed timestep: the prototype's main loop uses an accumulator (`main.ts`), displacement passed as metres-per-step. v0 spec of fixed 60 Hz matches.
- Fall reset at y < -10 to SPAWN; a crude checkpoint precursor.
- Third-person is not the genre intended here: these numbers are tuned for a first-person shooter. v0 wants gentler/more forgiving (no dash, probably no slide). Use as starting values, then tune with the kids.

### Third-person chase camera with geometry retraction (the most reusable piece)
`Game.cameraEye` (`game.ts`): desired offset = -lookDir * 3.6 m, + 0.65 m to the right shoulder (via yaw), +0.45 m up; ray from the eye (feet.y + height - 0.2) toward desired camera point; `safe = clamp(wallDistance(eye, ray, length) - 0.25, 0, length)`, camera = eye + ray*safe. `wallDistance` in `world.ts` is a ~10-line pure slab-test ray vs AABB list (no libraries). Verified in README ("camera stayed at z=28.156 before the wall face at z=28.4"). Hero mesh hidden when camera < 1 m from eye.
- Fits the seam: `wallDistance` is pure and DOM/three-free; `cameraEye` only reads state. LIFT as `src/game/camera.ts`, but make the camera a pure function `(playerPos, yaw, pitch, colliders) -> cameraPos`, not a getter on the game object.
- Limits: ray (a single point), no smoothing/damping, no sphere cast, so the camera can still clip corners and jitters when sliding along walls; add a small radius/ spring. Brute-force over all colliders; fine for one room (~100 boxes) and O(n) per frame.

### Procedural hero geometry
- `E/src/hero.ts` (60 lines, pure data): `heroShapes(HeroView) -> Shape[]` returning box/sphere/cylinder primitives {position,size,color,emissive,rotation}; engine-agnostic; hip/knee/shoulder gait, lean on dash/crouch. This matches v0's "box-and-cube greybox hero" and the "pure data to renderer" seam very closely, and the render adapter just maps Shape -> Mesh (`three.ts` `draw()`). It is a good model for the renderer-side pattern. Its style is armour-plus-visor (ivory/gold/cyan reactor), not Axel's blond/dark/cyan, so recolour: dark `#203b43`, cyan `#50e5df`; replace helmet with hair block; add sword/pickaxe parts. Caveat: it creates `Mesh`es by id in `heroMeshes` map every frame (OK for one hero).
- `E/src/axel-reference-model.ts` (200 lines, three-specific): the right color palette for Axel (steel `#242c3b`, cyan emissive `#62e9ff`/`#00cfff`, gold hair `#ec9b13`/`#ffc340`, crystal `#60ddff`). Too detailed for greybox (113,976 triangles, RoundedBox, Tube, Extrude); lift only the palette and the sword crystal ideas. Not v0 scope.
- `E/src/axel-character.ts` (259), `axel-motion.ts` (185): three "Vanguard/Strider/Conduit" procedural variants with 12 action studies and pose tables (walk/run/sprint cadence 6.3/9.6/11.8; stride .35/.66/.9; lean .045/.17/.29 in `axel-motion.ts`). Useful as reference for cadence-vs-speed pairing and lean amount; importing it would pull rendering-bound THREE.Group rigs into the game, so do not lift whole.

### Input handling
`main.ts`: key set + `pressed` set cleared each tick (edge-triggered presses), `ShiftLeft`, `KeyC`, `Space`, `KeyF`; pointer-lock mouse look (`yaw -= movementX*.002`, pitch clamp +/-1.4). It is entangled with DOM in `main.ts` and stored on the `Game` object (`keys`, `pressed`, `mouseDown`). Reference only: v0 `step(state,input,dt)` needs an `Input` snapshot struct built in the DOM layer. The `press`/`release`/`pressed.clear()` edge pattern is worth copying. Do not copy pointer lock; a kids' game likely wants click-drag or arrow-key camera, with pointer lock optional.

### Conflicts with the decided seam and the no-physics-engine decision
- `Game` (game.ts) holds `adapter: Adapter` and calls `adapter.move(displacement, crouch, dt)` for collision. That is exactly the physics-engine dependency v0 rejects: Rapier's `KinematicCharacterController` capsule + autostep + snap (`three.ts`). Also `Game.draw()` calls `adapter.draw(frame)`, so game and render are not separated; `Game` mutates state in `update()` with timers decremented inline. It is a class with mutable fields, not `step(state,input,dt)`.
- The prototype world collision "proxies are axis-aligned boxes" (README), and `world.ts` already has pure `blocked(p, radius)` and `wallDistance`. So a hand-rolled AABB resolver is a small step from `world.ts`; this is the strongest argument that no physics engine is needed. But `blocked()` is only an XZ-box overlap test used for enemies; it does not do swept-AABB resolution, ground detection or step-up. v0 still needs that written (~100-150 lines).
- Combat/AI/spells (shoot, pull, blast, melee, enemies) are out of scope for v0.
- `world.ts` uses module-level mutable `world[]`/`colliders` built at import time with a seeded RNG (LCG 16807); the seeded `rnd` idea is fine, the global is not.

## 4. Engine comparison evidence: what was actually measured

Only one measurement file exists: `prototype/warrior-mage-engine-compare@f1b6435991:E/evidence/headless-smoke-measurements.json` (identical in all stacked branches), recorded 2026-09-23T03:27:53Z. HeadlessChrome 153.0.0.0 on macOS (UA string "Intel Mac OS X 10_15_7", the UA freeze value; the README says the intended machine was an Apple M3/36 GB, "exact chip/GPU variant ... not inferred"), 1920x1080, WebGL 2, 30 s sample, 3 s warm-up excluded, camera-only deterministic workload, "No player physics workload".

| Metric | Babylon 9.27.1 + Havok | Three 0.186.0 + Rapier |
|---|---|---|
| initMs | 407 | 92 |
| frames in 30 s | 1802 | 1801 |
| FPS | 60.0025 | 60.0025 |
| p50 / p95 / p99 frame ms | 16.7 / 16.8 / 16.8 | 16.7 / 16.7 / 16.8 |
| hitches >50 ms | 0 | 0 |
| drawCalls | 411 | 387 |
| triangles | 64,096 | 36,240 |

Production build chunk sizes (uncompressed, from `E/evidence/README.md`): ~7.1 MB Babylon JS plus a Havok WASM; ~3.4 MB Three+Rapier JS. Chunk-size warnings from vite.

How much to trust it (the docs say so themselves): both runs pinned at the display refresh cadence (60.00 fps, p50 16.7 ms), so the result shows only that both stayed under 16.7 ms, NOT headroom; "not evidence of a winner or production 60 FPS" (`E/evidence/README.md`). Different materials/lighting calibrations (Babylon hemisphere 0.6 vs Three 2.1), different tessellation, so triangle/draw-call counts are not apples-to-apples. initMs "may benefit from browser/module cache" and is not a cold-network load. The exported samples predate the hero model ("must not be represented as measurements of the updated hero view"). Safari: not tested. Manual traversal: pending. No user's subjective feel verdict was recorded. The proposed 5-minute x3 gate in `research/warrior-mage-engine` was never run.

What is usable for the migration decision: (a) an order-of-magnitude bundle cost (Three+Rapier 3.4 MB vs Babylon 7.1 MB + WASM; Iron Foundry without Rapier would be smaller still); (b) init-time: 92 ms vs 407 ms (warm); (c) proof that both stacks hold 60 fps for a ~50-box courtyard plus ~400 draw calls on that machine in headless Chrome. It does NOT measure physics cost, skinned-character cost, WebGPU, Safari, mobile, or mid-range hardware. Also the Meshy/ClaudeCraft docs report no browser frame numbers ("Not measured locally"). The ClaudeCraft doc notes Apple Silicon auto-selects Medium quality in that game (`CLAUDECRAFT.md`), a reminder not to extrapolate.

Other numbers, not benchmarks but model-cost data: reference Axel 113,976 tris / 6.46 MB / 355 prims; rigged Axel 87,736 tris / 50 bones / 2.99 MB; Meshy output 143,652 faces per Meshy UI (not measured in-browser). All far above a greybox hero's needs.

## 5. Recommendation

**LIFT** (copy, adapt to the seam)
- `E/src/world.ts` `wallDistance()` slab ray vs AABB (about 10 lines) and the `cameraEye` retract logic from `game.ts` -> pure `src/game/camera.ts`. It's the only part that is specifically a third-person camera, tested in the README at a wall.
- `E/src/hero.ts` `heroShapes()` pattern (pure `state -> primitive list`, renderer maps to meshes) -> `src/render/` greybox Axel; recolour to blond/dark/cyan, add sword/pickaxe boxes.
- Movement constants as starting values: walk 5.5, sprint 9, gravity 23, jump 8.5, capsule r .32/h 1.8, step .3. Re-tune in play with the kids.
- Axel palette from `axel-reference-model.ts` (steel `#242c3b`, cyan `#62e9ff`, hair `#ec9b13`/`#ffc340`, crystal `#60ddff`).
- Edge-triggered input set (`pressed` cleared per tick) pattern from `game.ts`.
- Rendering setup values from `three.ts` as a sane default (ACES tone mapping 1.15, PCFSoft, hemisphere + one directional with 2048 shadow map, fog), after confirming r187/Vite 8 compatibility.

**REFERENCE ONLY**
- `E/evidence/headless-smoke-measurements.json` and `E/evidence/README.md`: the only engine numbers; fine for the migration write-up with the caveats above.
- `E/src/axel-motion.ts`/`axel-character.ts`: gait cadence vs speed tables, lean amounts, slide/dash poses; read for ideas, don't import.
- `E/research/axel-motion-pipeline.md`, `axel-art-pipeline.md`, `AXEL.md` quality scorecard (planted-foot drift p95 <= 2 cm etc.): useful for the *later* "real Axel" phase, not v0.
- `research/warrior-mage-engine` and `research/warrior-mage-assets` docs: engine tradeoffs; CC0 source candidates (Quaternius, Poly Haven, Kenney) for post-v0 art. Not measured; some claims unverified.
- `IRON-WORLD-LIBRARY.md`: canonical sword name "Nova Blade", pickaxe removed, duo-image inconsistency; check before finalising v0 gear.
- `E/src/three.ts` Rapier controller options: the example of what v0 deliberately replaces.
- `CLAUDECRAFT*.md`: architecture lessons (sim/render split, IWorld facade) that mirror the decided seam; no code to take.

**IGNORE**
- All three Iron Horizon branches: 2D (Phaser, Unity), different engine, different game, Unity/C# or Phaser APIs.
- `Game` class as a whole, `adapter.ts`/`babylon*.ts`, Havok/Babylon pieces: contradicts the no-physics-engine and renderer-free decisions.
- Combat code (shoot/pull/blast/melee/enemies/effects): out of v0 scope.
- Blender rig GLB, reference GLB, `.blend` files, `tools/axel-blender/`: 3-6 MB, 90-114k tris, over-scoped for a box-hero v0 (could become the "real Axel" later; provenance is clean original code).
- Meshy/Rodin work: no output exists; Meshy would carry CC BY 4.0 attribution, AI-generated from a child's art, and a no-fee constraint.
- `axel-*.png` AI reference images and `axel-concepts.png`: AI-generated; do not ship in the public repo or video without a conscious decision (the original Co-designer art in `axel-target.png` is the safe reference).

## 6. Caveats and gaps
- All prototype branches are local-only and unpushed (confirmed by the task context); they hold ~4-14 MB of binaries (GLB, PNG, .blend). To reuse, copy files out via `git show`, don't merge.
- three 0.186.0 / vite 7.3.6 in the prototype vs decided r187 / Vite 8: API for what's lifted (`MeshStandardMaterial`, `WebGLRenderer`, `BoxGeometry`) is stable; I did not build anything.
- I didn't run any prototype; every claim about behaviour is from reading source and the READMEs. Figures like the 1.57 m jump apex are my own arithmetic.
- The `ForgeWarden.cs`/Unity files were not read beyond the headers; their verdict rests on being 2D Unity.
