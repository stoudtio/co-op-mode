# The Workshop CLI prototype

This is the original typed Claude prototype. Use synthetic requests only. Request text can appear in Git commit subjects. The [First Spark plan](../../docs/architecture.md) replaces this path with a supervised Astra host and a paired console. The instructions below describe the prototype only. First Spark does not require an Anthropic key.

## What it does

- **Agent:** Claude Agent SDK, Sonnet 5.5 with Haiku 5.5 as fallback.
  - **Tools:** Read, Edit, Write, Glob and Grep, plus one `run_tests` tool. No Bash and no web.
  - **Locks:** `permissionMode: "dontAsk"`, `settingSources: []`, and no saved transcripts (`persistSession: false`).
  - **Path guard:** a PreToolUse hook (`src/guard.ts`, set to block if the hook itself fails) refuses any path outside `games/iron-foundry/`, any symlink that leads outside it, and `node_modules`, `.git` and build folders, whatever their case. Globs may use only plain characters.
  - **Writes:** only to `src/`, `specs/`, `public/`, `index.html` and `ASSETS.md`. `package.json`, the lockfile and every config stay read-only, because they run as tooling outside the browser.
- **Sandbox** (`src/sandbox.ts`): tests and the Vite dev server run the agent's code, so both run under macOS `sandbox-exec` with a scrubbed environment (no keys) and a per-run scratch folder as HOME and TMPDIR. They can run only node and `node_modules` binaries (no shell, `osascript`, `open` or `ps`), send no Apple Events, reach no system services except file watching, and can't inspect or signal other processes.
  - They can't read anything under `/Users` except the game.
  - They can write only to Vite's caches and their scratch folder.
  - Tests get no network; the dev server can only listen on localhost.
- **Session:** a worktree at `../co-op-mode-workshop-YYYY-MM-DD` on branch `workshop/YYYY-MM-DD`, with one commit per turn. Only changes under `games/iron-foundry/` are committed. That branch reaches `main` only through a PR Jason approves.
- **Undo and redo:** "undo that", "go back", "redo" and "put it back" are handled by the Workshop and never reach the model. Undo can't go past the session start.
- **Pause:** Jason's control. While paused, nothing reaches the agent.
- **Key:** it runs only on its own key, `WORKSHOP_ANTHROPIC_API_KEY`, and never falls back to another key. Each session also has a $5 cap through `maxBudgetUsd`.
- **Replies:** spoken by the local macOS voice (`say`).

## Not yet

- **Speech to text:** hold-to-talk is waiting for the engine benchmark (#32). For now, type what the Co-designer says.
- **The 60-second check:** requires ten spoken changes on the paired Macs with Astra. A typed run cannot qualify.

## Run

```sh
cd tools/workshop
npm ci
npm start  # requires the dedicated key in the environment. Add -- --quiet to mute speech.
```

Commands: `/pause`, `/resume`, `/quit`. The game runs at http://localhost:5173.

## Test

`npm run typecheck && npm test`. The tests cover the sandbox (real `sandbox-exec` runs, so CI is on macOS), the path guard (including the PreToolUse denial of a write outside the game), the agent lock-down options, voice commands, per-turn commits with undo and redo on a scratch repo, and pause.
