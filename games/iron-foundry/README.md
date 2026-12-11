# Iron Foundry

A third-person 3D platformer-collector set in a foundry. The Co-designer designs it, and AI builds it by voice, on camera, for the **Co-op Mode** series. See the map: [Wayfinder: Iron Foundry v0 + build-in-public Episode 1](https://github.com/stoudtio/co-op-mode/issues/14).

This is the empty starting point: a lit foundry floor. Axel, the jump and everything else are built on camera.

![Axel's origin art](design/axel.png)

Axel started as the Co-designer's idea, turned into a picture with an AI image tool (ChatGPT). That picture is the brief the Workshop builds from. Everything in the game itself is built in code.

## Run it

```bash
npm ci
npm run dev        # http://localhost:5173, edits hot-reload without restarting the level
npm test           # Vitest: game logic, purity rule, asset ledger
npm run test:e2e   # Playwright: built game (headless + WebGL) and the hot-reload promise
```

Node 22.12+ (`.nvmrc` pins 24). `?headless` runs the game loop without WebGL.

## How it's laid out

| Folder | What lives there | Rule |
|---|---|---|
| `src/game/` | State, level data, Rapier physics, `step()` | No three.js, no DOM (`specs/purity.test.ts`) |
| `src/render/` | The three.js view | Reads `GameState`, never writes it |
| `src/input/` | Keyboard → `InputFrame` | The only DOM input code |
| `src/main.ts` | The fixed-step loop and hot reload | `GameState` survives every edit |

Everything is code-built. Anything that isn't must be listed in [`ASSETS.md`](ASSETS.md), or the tests fail.
