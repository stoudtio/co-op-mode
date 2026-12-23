# The Workshop

The host behind the paired console. Someone types what the Co-designer asked for, an AI writes the game code, and a checked build appears on the MacBook. Undo and redo are instant and free. For setup and launch see the [First Spark guide](../first-spark/README.md).

## From request to playable build

1. [`createEngine`](src/engine.ts) takes one request at a time. Undo, redo, pause, cancel and the trampoline are handled locally.
2. The builder gets its own copy of the current game, the request, the spot being pointed at and the last few requests that still stand. The recent requests are kept in memory only.
3. Only allowed files move from that copy to a clean one: `src/`, `specs/`, `public/`, `index.html` and `ASSETS.md`.
4. The clean copy must pass types and every unit test, build, and [open in a browser](src/look.ts) for a second with no errors and its Workshop controls in place. Anything else keeps the game as it was.
5. The change becomes one Git commit with a generic subject on the private session branch. Local refs under `refs/workshop/` keep the start, every change and both futures after an undo. “Redo other” picks the other future.
6. The console [fetches the build by its hash](../console/README.md#offline-and-transport-behavior) and swaps it in with the player in place.

The engine opens paused, and only the host can resume it. Pause, cancel and disconnect drop unfinished work.

## Who builds

The operator picks one before starting. Neither ever takes over from the other.

- **Opus 5.6** at low effort, on the Workshop's own Anthropic key.
- **Astra 6.3** as a backup, through the Codex sign-in on the host Mac. It isn't billed per change.

In the ten-request comparison (one run each, 2026-12-22) all three passed ten of ten:

| Builder | Median | Slowest | Within 60 s | Cost |
| --- | --- | --- | --- | --- |
| Opus 5.6, medium | 55 s | 96 s | 7 | $2.71 |
| Opus 5.6, low | 47 s | 91 s | 8 | $2.37 |
| Astra 6.3, medium | 43 s | 68 s | 8 | ChatGPT plan |

An instruction to plan briefly and skip new tests was added after that. Three of the slowest Opus requests were run once more with it: the door took 65 s, the robot 53 s and the volcano 50 s. These are typed runs on the host Mac. They do not pass the spoken two-Mac gate.

## Spending

Each Opus change may cost about $1 at most. The [meter](src/meter.ts) records that maximum first and replaces it with the actual cost when the change finishes. A change stopped partway stays at $1, because its real cost is unknown. A [showpiece](#showpiece) may cost about $4 in the same way. All sessions on this Mac share one daily limit, $5 unless the operator picks $10 or $20. It resets at local midnight. At the limit only undo, redo and the trampoline still work. Records are in `~/Library/Application Support/Co-op Mode/spending`. This is a local guard. Also set a monthly limit in the Claude Console.

## Showpiece

For a moment that should look its best. The operator switches it on in the host app for one change, and it switches itself off once that change starts. Opus then works at high effort for up to 15 minutes. It gets one more tool, `look`, which plays the build in the browser check below and returns up to four pictures, so it can see and fix its own work. In one side-by-side test, the same slow-motion water balloon took 69 seconds and $0.39 as an ordinary change, and 7 minutes and $1.59 as a showpiece. Astra has no showpiece mode.

## What leaves the Mac

The typed request, the recent typed requests, the pointed-at coordinates and the game code go to the chosen provider. A showpiece also sends pictures of the game it plays on the host, never of a person or a screen. Nothing checks that text for personal information, so an adult types it and leaves out names and personal details. The operator confirms this before every live session. Audio, recordings and drawings are never sent, and the console refuses to pass recognized speech to a live builder.

Opus 5.6 requires 30-day retention. Astra follows the data settings of the ChatGPT account. Sending the Co-designer's own speech would need a separate privacy decision first.

## Limits on the AI

- **Agent:** Claude Agent SDK, Opus 5.6 at low effort with Opus 5.5 as fallback.
  - **Tools:** Read, Edit, Write, Glob and Grep, plus one `run_tests` tool that checks types and runs the unit tests. A showpiece adds `look`. No Bash and no web.
  - **Locks:** `permissionMode: "dontAsk"`, `settingSources: []`, and no saved transcripts (`persistSession: false`).
  - **Path guard:** a PreToolUse hook (`src/guard.ts`, set to block if the hook itself fails) refuses any path outside `games/iron-foundry/`, any symlink that leads outside it, and `node_modules`, `.git` and build folders, whatever their case. Globs may use only plain characters.
  - **Writes:** only to `src/`, `specs/`, `public/`, `index.html` and `ASSETS.md`. `package.json`, the lockfile and every config stay read-only, because they run as tooling outside the browser.
- **Sandbox** (`src/sandbox.ts`): tests and the Vite dev server run the agent's code, so both run under macOS `sandbox-exec` with a scrubbed environment (no keys) and a per-run scratch folder as HOME and TMPDIR. They can run only node and `node_modules` binaries (no shell, `osascript`, `open` or `ps`), send no Apple Events, reach no system services except file watching, and can't inspect or signal other processes.
  - They can't read anything under `/Users` except the game.
  - They can write only to Vite's caches and their scratch folder.
  - Tests get no network; the dev server can only listen on localhost.
- **Browser check:** Chromium with its own sandbox on, the MacBook app's page rules, no service workers or extra windows, and no route to anything but the build itself.
- **Key:** Opus runs only on its own key and an empty configuration folder, so a bad key fails instead of using someone's sign-in.
- **Astra:** Codex has a shell, so a permission profile limits it to system files, Node and the game copy, with no network.
- **Known gap:** the AI can edit the game's tests along with the game. The browser check and undo are the backstop.
- **Log:** why a change was refused goes to `workshop.log` under Application Support → Co-op Mode. It never holds a request or a key.

## Practice

Practice (`synthetic: true`) uses no AI. It understands a [fixed word list](src/scene.ts), such as “build two spinning red rings”, “make it bigger” and “remove group one”, and stores up to 24 simple shapes in `src/game/workshop.json`.

## Compare Opus and Astra

Ten made-up requests, each on a fresh copy of the committed game. Both builders get the same guide. Only allowed files reach the clean copy that is graded: types, unit tests, sandboxed build, browser errors and measured jump heights.

```sh
npm run bench -- --who astra --out <dir>
npm run bench -- --who opus --out <dir>   # needs WORKSHOP_ANTHROPIC_API_KEY, stops at $5
npm run bench -- --view <dir>             # judge each pair without seeing who built it
```

- Run them one after the other when they share a folder. Results stay outside the repo.
- Astra runs through the local Codex sign-in, as Jason's own development work. Its dollar figure is what the same tokens would cost on the API.
- The two use different harnesses. Codex has a sandboxed shell. The Workshop agent has file tools and one test tool. Compare speeds with that in mind.

## The typed prototype

The original command line version, separate from the paired host. It uses a dated worktree and the Vite dev server.

```sh
cd tools/workshop
npm ci
npm start  # requires the dedicated key in the environment. Add -- --quiet to mute speech.
```

Commands: `/pause`, `/resume`, `/quit`. The game runs at http://localhost:5173.

## Test

`npm run typecheck && npm test`. The tests cover the sandbox (real `sandbox-exec` runs, so CI is on macOS), the path guard (including the PreToolUse denial of a write outside the game), the agent lock-down options, voice commands, per-turn commits with undo and redo on a scratch repo, and pause.
