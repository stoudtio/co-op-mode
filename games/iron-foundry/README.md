# Iron Foundry

A third-person 3D platformer for Co-op Mode. The Co-designer shapes the game through play. See the [delivery plan](../../docs/architecture.md).

Move with **WASD** or the arrow keys and press **Space** to jump. Land on the raised platform to meet the unfinished blue core. Choose a name in the game. Falling returns Axel to the starting deck. Reload to restore the pristine opening. The Co-designer chooses the first creation.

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

## Private console and rehearsal

- `npm run build` produces the standalone game in `dist/`. It ignores private flags and contains no Workshop bridge. Keep publication separate from rehearsal.
- `npm run build:console` produces the private app assets in `dist-console/`. Serve them locally from the console shell. Never include that folder in a Pages export.
- In development or the console build, use `?training&workshop` for a disposable practice room with a generic avatar and helper. Use `?training` for practice without tools or `?workshop` for private creation in the foundry. Names, positions and changes live in memory through hot reload. A full reload resets them. Reset the host session separately.
- Hover to aim, click to lock a surface, or click an object's side to target its top. Clear with Escape or the target button for a global request. Hold V or the talk button to speak. Type sends synthetic input. Undo, redo and cancel use the same request channel. The console owns speech, permissions, target versions, revision history and validation.

The bridge uses window CustomEvents. The game emits `spark-request` with `{text,target}` and `spark-mic` with `{held,target}`. Both microphone edges use the target from press time. Targets are `null` for the world or `{id,point:{x,y,z}}` in metres. The game displays `spark-transcript` with `{text}` and `spark-reply` with `{kind,say}`. The game emits `spark-ready` once the listeners are registered. Restore a snapshot or apply a confirmed update with `spark-change` and `{bounce?, scene?, pad?}`. The pad stores the trampoline position as `{x,y,z}` in metres. Omitted fields stay unchanged. Bounce values are 0 off, 1 normal, 10 tenfold height. A scene replaces up to 24 shapes, with an empty array clearing the scene. See `src/game/solids.ts` for bounds. Created objects use `group-N` target IDs. The independent trampoline attaches to static level surfaces. Scene objects can have their own springs. The shell should relay accepted changes in order and send a reply on completion. A bare browser has no speech or editing service.

## How it's laid out

| Folder | What lives there | Rule |
|---|---|---|
| `src/game/` | State, level data, Rapier physics, `step()` | No three.js, no DOM (`specs/purity.test.ts`) |
| `src/render/` | The three.js view | Reads `GameState`, never writes it |
| `src/input/` | Keyboard, HUD and private bridge | The only DOM input code |
| `src/main.ts` | The fixed-step loop and hot reload | `GameState` survives every edit |

Everything is code-built. Anything that isn't must be listed in [`ASSETS.md`](ASSETS.md), or the tests fail.
