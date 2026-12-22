# First Spark Workshop host

Use [createEngine](src/engine.ts) from the supervised host. The original typed CLI below remains separate. On macOS, install dependencies with `npm ci` here and in the session's game directory. Supply a clean, dedicated Git checkout on a `workshop/<name>` branch. Use one engine per session.

```ts
import { createEngine } from './src/engine.ts';

const engine = await createEngine({ repo, gameDir, synthetic: true });
engine.resume(); // parent control only
const target = { id: 'floor', point: { x: 0, y: 0, z: 0 }, version: engine.revision };
await engine.turn('build a trampoline', target);
await engine.turn('make it bounce ten times higher');
await engine.turn('undo');
engine.close();
```

- The engine starts paused on every open. Only the host can resume. Pause, cancel and close abort active and queued work. Pause on disconnect. Close is permanent.
- Each result includes `kind`, `say`, `bounce`, `pad`, `scene` and `revision`. Use `engine.bounce`, `engine.pad`, `engine.scene` and `engine.revision` to reconnect. Studio can read `engine.synthetic` and the persistent `engine.reservations` count (0–10). Global turns omit the target. Points can identify a floor, platform or block. Send the displayed Git revision as `version` to reject stale targets. Placement and player position stay in the game. Apply bounce through the local change event without refreshing the page.
- Trampoline actions are place, boost, reset bounce and remove. Unknown speech stays local. The provider receives a trampoline action and current bounce or a structured creation request, plus fixed instructions and schema. It cannot choose a file, run commands or supply spoken text.
- Each proposed setting is tested against a private copy of the tracked game and cloned dependencies under the macOS sandbox. The host accepts only a complete passing Vitest report and the exact expected setting. Only `src/game/workshop.json` in the game can change. Keep game tests and dependencies installed from a trusted revision.
- Each accepted commit has a generic subject and a random event ID. Local Git refs under `refs/workshop/` preserve the base, events and preferred redo edges. Say “redo” for the last undone change or “redo other” for the other future. Typed `redo 2`, `redo 3` and so on select additional alternatives. Reopen the same checkout and branch to recover history and spending. Preserve the local Git directory. A fresh clone omits local session metadata.

## Building groups

Try “build two spinning red rings”, “add a floating rocket here”, “make it bigger”, “paint group one purple”, “move group two up” and “remove group one”. Each creation gets a local group number. “It” selects the last created or changed group. Removal is local. The [vocabulary and schema](src/scene.ts) define supported objects, colors, sizes, directions and effects. Unrecognized words reject the whole creation request. Only canonical design fields and the selected group’s relative geometry go to Astra. Pointing coordinates stay local. Without a point, creation starts at the origin.

The game file keeps `bounce`, an optional trampoline position `pad` and an optional `scene` array, empty by default. Up to eight groups share 24 solids with at most eight solids each. Each solid has a center in world space, full dimensions, uppercase hex color, Y spin in radians per second, vertical sine amplitude (`bob`) and angular speed, and upward launch velocity (`spring`). Zero disables an effect. The host checks bounds again after local placement. Synthetic mode uses primitive stand-ins for composite objects. It exercises the same staging path.

## Provider gate

Use synthetic mode for rehearsal. Live mode requires a supervising operator and a dedicated host project. The host parses commands locally and checks the final payload against a strict schema before serialization. It allows trampoline actions and bounce state, predefined design options, and up to eight relative shapes for an edit. Unknown fields, raw text, group identifiers and nonzero edit origins are rejected. The adapter sends no audio, transcript, user ID or pointer target. No fallback model is configured.

This limits the data sent. It cannot promise anonymity. The provider receives account, network and timing metadata. Even with `store: false`, standard abuse monitoring may retain content for up to 30 days, with exceptions. Review [OpenAI data controls](https://developers.openai.com/api/docs/guides/your-data) and [under-18 guidance](https://developers.openai.com/api/docs/guides/safety-checks/under-18-api-guidance). If a session could disclose personal data, stay in practice. Any future feature that processes personal data requires a separate privacy review and verified Zero Data Retention before use. Keep the current schema closed even on a project with ZDR.

The [Live Workshop launcher](../first-spark/README.md) requires confirmation of supervision and standard rates up to $8 input and $40 output per million tokens. It checks model access separately. The request is limited to 16 KiB including the schema. Estimating one token per byte plus 8,192 tokens for service overhead and up to 2,048 output tokens gives $0.279 per call at those rates. This is a conservative estimate. Project budget alerts do not enforce a spending cap. If any condition is uncertain, leave live use disabled. The host requires both an explicit `apiKey` and the operator attestation `WORKSHOP_ASTRA_VERIFIED=supervised-game-only-and-cost`. The flag records a manual decision. It cannot verify account settings or pricing.

Ten exclusive, non-refundable $0.50 reservations limit the host to a local $5 reservation budget per session branch, including failures and cancellations after reservation. Synthetic mode exercises the same counter with no real charges. Local commands and requests rejected before dispatch are free. A proposal that returns unchanged geometry still uses a reservation. The counter survives undo and restart under the Git common directory. Never include keys or requests in shell arguments, Git, or recordings.

Run `npm run typecheck && npm test` here. These checks do not establish live provider access, player position retention, or the paired-Mac timing gate.

---

# The code-writing Workshop

The host above can only place simple shapes from a fixed word list. This path lets the AI write real game code in the sandbox. It is a typed prototype that the paired console does not use yet. It replaces the Astra adapter only if it wins the comparison below. Jason operates it and types the requests, so keep names and personal details out: the text goes to Anthropic, and Opus 5.6 requires 30-day retention.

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

## What it does

- **Agent:** Claude Agent SDK, Opus 5.6 at medium effort with Opus 5.5 as fallback.
  - **Tools:** Read, Edit, Write, Glob and Grep, plus one `run_tests` tool that checks types and runs the unit tests. No Bash and no web.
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
- **The 60-second check:** requires ten spoken changes on the paired Macs. A typed run cannot qualify.
- **Getting new code to the MacBook:** the console app carries a fixed copy of the game. It needs to receive each new build over the pairing.

## Run

```sh
cd tools/workshop
npm ci
npm start  # requires the dedicated key in the environment. Add -- --quiet to mute speech.
```

Commands: `/pause`, `/resume`, `/quit`. The game runs at http://localhost:5173.

## Test

`npm run typecheck && npm test`. The tests cover the sandbox (real `sandbox-exec` runs, so CI is on macOS), the path guard (including the PreToolUse denial of a write outside the game), the agent lock-down options, voice commands, per-turn commits with undo and redo on a scratch repo, and pause.
