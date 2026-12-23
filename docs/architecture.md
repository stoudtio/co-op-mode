# Co-op Mode architecture and delivery plan

[Wayfinder map](https://github.com/stoudtio/co-op-mode/issues/14) · [34 decisions](https://github.com/stoudtio/co-op-mode/issues/48#issuecomment-7748679097) · [Glossary](../CONTEXT.md)

## Baseline

Start with the [private rehearsal guide](../tools/first-spark/README.md). The repository includes a playable game, a dedicated macOS console, a supervised host, a Studio recording desk and an editor. Their presence does not establish device, live model, recording or release acceptance.

Practice understands a fixed list of game objects and edits. The live host lets the AI write real game code, as described in the [Workshop guide](../tools/workshop/README.md). The earlier Claude CLI is separate. The private game and public builds use separate outputs. Linkage to an episode export still requires a curated release.

## A change across two Macs

1. Jason approves a single-use six-digit pairing. The console discovers the host and reconnects over an encrypted connection. Measure the target MacBook’s OS, graphics, input and speech support before choosing the full-screen shell. Launch it at login. Cache the last validated game for offline Play.
2. In Create or Showtime, the glove identifies an object or location. Hold the USB button or keyboard fallback to speak. Transcribe on the console, discard temporary audio and speak replies locally. Local undo, redo, pause and cancel bypass the AI.
3. The host checks the session, target version, spending limit and privacy rules. Send only the typed request, the pointed-at spot and game code to Opus 5.6, or to Astra 6.3 when the operator picks the backup. An adult types and leaves out personal details. Verify provider access and retention controls before real use. Keep credentials and Git on the host. Keep drawings, recordings, raw transcripts, private journals and personal information away from remote models.
4. Stage edits separately from play. Allow game edits only within the existing guarded paths in `games/iron-foundry/`. Keep dependencies, configs, permissions and production controls read-only. Preserve sandboxed tests and preview, with no agent shell, web or push. Keep simulation independent from rendering.
5. Show construction while the current game remains playable. Validate before swapping in a change. Preserve position and state. Recheck queued targets after each change. Drop cancelled work and suspend on disconnect. A failed request must leave the last accepted version intact.
6. Save a recoverable revision with a generic subject. Preserve both futures when editing after undo. Associate the revision with a local event. No prompt text goes into Git. The Co-designer owns game choices and Jason approves PRs. No direct pushes to main. Run all applicable tests with zero skipped or failing checks.

**First Spark acceptance.** On the paired Macs, point at a surface, build a trampoline, multiply bounce by ten and undo. Measure ten spoken changes separately from end of speech to playable result, each within 60 seconds. Report failures, pause, spending, restart, cancellation and offline recovery separately. Typed simulations cannot pass this gate.

## Recording and review

Studio runs locally at the planned `tools/control-plane/`. GitHub holds planning. The local library holds media and session state. Start with approved OBS windows and sources, a composited camera, isolated mic channels and game audio. Use synthetic events until First Spark. Keep Jason’s T3 Code session independent of the game agent.

Correlate session and recording IDs, local offsets, markers, accepted revisions, outcomes and undo. Preserve offsets across file splits and reconnects. Exclude credentials, prompt text and unrelated window contents. Verify synchronization against actual footage.

Play and Create do not record. Showtime requires consent, source checks and visible OBS state. Stop Recording must work during builds. If the link drops, stop capture safely, suspend pending work and retain local play. Confirm recording state before resuming. AI pause alone does not stop OBS.

Process private media locally. Use transcript edits and timeline trims against one reversible cut. Draft the edit and publishing materials, flag privacy issues and review the rendered version. Keep an ffmpeg render path and FCPXML/EDL fallback. Never stage reactions. Cut vetoed material and renew both approvals for affected edits. Jason approves each release separately.

Keep raw recordings and final renders on encrypted local storage. Delete extracted audio and transcripts 30 days after publishing. Delete rehearsal media after use. Keep private materials outside the repo, including branches and PRs.

## Delivery gates

| Milestone | Exit evidence |
| --- | --- |
| [Studio Zero](https://github.com/stoudtio/co-op-mode/milestone/1) | Import plain OBS footage, capture an approved development session and reopen a marked moment. |
| [First Spark](https://github.com/stoudtio/co-op-mode/milestone/2) | Pass the two-Mac check above in the neutral room. |
| [Studio Editor](https://github.com/stoudtio/co-op-mode/milestone/3) | Review a private Episode 0 draft, test veto and revision handling, and verify recording stop. |
| [Iron Foundry reveal](https://github.com/stoudtio/co-op-mode/milestone/4) | Protect Pages releases and verify the opening privately on a clean save. |
| [Rehearsals](https://github.com/stoudtio/co-op-mode/milestone/5) | Jason checks the real setup alone. Practice in the disposable room without recording. |
| [Episode 1](https://github.com/stoudtio/co-op-mode/milestone/6) | Film the first encounter and review both episodes together. |
| [Launch](https://github.com/stoudtio/co-op-mode/milestone/7) | Release Episode 0, then Episode 1, each with an approved frozen build. Verify public links and retention dates. |

The [Pages workflow](../.github/workflows/iron-foundry.yml) requires a fresh owner dispatch and reviewed build digest. Verify that [release control](https://github.com/stoudtio/co-op-mode/issues/68) on the default branch before relying on it. Public source is visible even before deployment. Stage episode exports separately and exclude AI, private tools, memory, tracking and unpublished content. The standalone game has no accounts, chat, analytics, cookies, third-party scripts or outbound links. Site navigation stays outside the game. Upload manually after approvals.

[Later work](https://github.com/stoudtio/co-op-mode/milestone/8) includes the visual time machine, journal, blueprint book, sketchpad, X-ray controls, headquarters, museum, curated challenges and private co-op. Keep the creation tools reusable while implementing one game first.
