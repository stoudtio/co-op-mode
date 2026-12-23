# Studio Zero

Local capture desk for #39, #40, #49 and the host side of #55. Node 24, npm, macOS, OBS and an optional already-configured GitHub CLI. The board reads public issue and PR states with `gh` on page load. It never writes to GitHub. With no CLI or network, links remain usable and show “offline”. Numbered episode manifests follow [model.ts](model.ts). Episodes 00 and 01 have outline cards until manifests exist.

## Start locally

From the repo root, choose an encrypted, non-synced directory outside Git. The default is `~/Movies/co-op-mode`. Use one Studio process per library and a private OS account. Protect the entire directory including SQLite sidecars and backups.

```sh
cd tools/control-plane
npm ci
npm run build
export CONTROL_PLANE_DATA="$HOME/Movies/co-op-mode"
npm start
```

Open http://127.0.0.1:4180. The editor link expects a separately running http://127.0.0.1:4181. Without `OBS_WEBSOCKET_PASSWORD` the desk stays offline and can still import and review. Rebuild after UI edits. Stop OBS before shutting down the host.

## Private OBS setup for an authorized session

1. Use OBS WebSocket 5.5+ on local port 4455 with authentication enabled. Restrict access to the host. Enable Advanced output and Hybrid MP4, tracks 1–3, and set the recording directory exactly to the library root. Disable global desktop and mic devices and avoid automatic recording, transitions, nested scenes and groups.
2. Create one program scene. Add macOS Screen Capture in **Window** mode per approved window, AV capture composited in the corner, a stereo CoreAudio input with the mic pair (left parent, right the Co-designer) and macOS Audio Capture in **Application** mode for game audio. Route the pair to T1 and T2, game to T1 and T3. Disable camera and window audio. Verify meters, channels, actual recording format, free space for the planned duration, privacy, consent, and framing manually. Keep T3 Code independent. Never show prompts, notifications, unrelated windows or credentials.
3. Set the local plan with exact OBS source names. Use the numeric `window` values of the approved window inputs and the game audio input’s `application` bundle ID from OBS input settings. The example values are placeholders. IDs may change after restarting apps. Supply the password privately in zsh, never in a file in this repo or a command argument.

```sh
export STUDIO_SCENE='{"scene":"Studio","windows":{"Code":123,"Preview":456},"camera":"Corner","mics":"Pair","game":"Game sound","application":"example.game"}'
read -rs 'OBS_WEBSOCKET_PASSWORD?OBS password: '
export OBS_WEBSOCKET_PASSWORD
npm start
unset OBS_WEBSOCKET_PASSWORD
```

4. Select the episode, choose solo Development or connected Showtime, confirm each check afresh and start. Studio checks the active scene, enabled source set, input kinds, window IDs, game application, global devices, audio routing and mute state, directory and a 1 GiB free-space floor. Unsupported setups fail closed. It does not inspect pixels, prove encryption or determine whether the right person has consented. Scene switches, source settings or visibility changes during capture trigger a conservative stop. Keep OBS visible. If state is unknown or a stop fails, **stop directly in OBS immediately**. A disconnected host cannot guarantee a remote stop. Reconnection retries pending stops. AI pause does not pause recording.

## Library and recovery

Import by relative path under the library root, actual local start and measured duration in seconds. Use MP4 or MKV. Studio references the file in place and rejects duplicate canonical paths. Select a highlight to seek after wrap. Playback depends on browser codecs. The log still identifies the file segment and offset if playback is unsupported. For a continuous, verified take, choose Prepare for Studio Editor, confirm the microphone track and solo setting, then paste the generated private manifest path into the editor. Split and uncertain takes need separate alignment before editing.

`studio.sqlite` stores local session snapshots, IDs, wall-clock boundaries, split paths and sanitized events. Each write is atomic. Back up with Studio closed. OBS can report the **next** file on a split without providing the first path. Attach an unlinked segment manually after wrap. On reconnect Studio checks active output and duration against the saved take. Unknown active output is adopted with estimated start under the last selected start episode (00 after restart). Unconfirmed ends and recovered starts are flagged. Check splits missed while disconnected, actual durations and offsets against footage. Never assume a guessed boundary is frame accurate.

## Host bridge

Use server-to-server requests to `http://127.0.0.1:4180`. No token. Loopback Host and same-origin browser checks, JSON POSTs only, 4 KiB limit. Local processes are trusted. Never forward this port, expose it to a LAN or treat the heartbeat as pairing. The paired bridge owns authentication and must stop heartbeats immediately on console loss.

- `POST /api/heartbeat` with `{}` every second while the console is connected. A heartbeat less than five seconds old enables Showtime. A one-second watchdog requests stop on expiry.
- `GET /api/state` gives `online`, `active` (null when unknown), `linked`, `pending`, `sessionId` and sanitized `sessions`. Require online, active true, no pending stop and the current Studio session ID. Use the matching session’s mode and start time. Play and Create are rejected by the start API.
- `POST /api/workshop-events` with exactly `{"sessionId":"<Studio UUID>","eventId":"build-1","atMs":1200,"kind":"build"}`. IDs use 1–64 ASCII letters, digits, underscores or hyphens. Use opaque IDs, never identifying text. Kinds are build, undo, redo, failed, marker and stop. Send integer recording-relative milliseconds or Unix milliseconds (at least 10¹²). Replays with identical payload are idempotent. Conflicts fail. Out-of-bounds times beyond a one-second future tolerance use receive time and flag drift. Valid delayed events keep their original offsets. No raw prompts, transcripts or arbitrary metadata.
- `stop` targets the active session even during a build. Emergency `POST /api/stop` with `{}` bypasses session matching. Verify `confirmed` and inactive OBS. Recheck on failure and use OBS directly. Fresh agreement is required for a new take.

## Verification and remaining gates

Run `npm run privacy && npm run build && npm test && npm run test:e2e` with local Chrome. CI installs Chromium. Tests use fake OBS events and disposable synthetic bytes. The Git index guard checks names across the repo including forced additions. It cannot detect disguised content, secrets in arbitrary text or prior history.

Still required privately with authorization: import actual pre-Studio footage, verify the Mac’s OBS settings and chapter support, capture approved Episode 0 narration and highlights, force splits and reconnect, check standalone file recovery and playback sync, and reopen the library. Verify paired transport, source and consent workflows, both screens, live audio and spending telemetry, AI suspension, stop during a real build, disconnect and fresh consent, then reconcile build and undo against footage. Audio meters remain in OBS. The paired heartbeat reports today's spending or synthetic mode. Reservations are ceilings, not invoices. No live recording, deployment, release approval or two-Mac acceptance is implied.
