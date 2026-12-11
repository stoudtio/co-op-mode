# CONTEXT

Glossary for co-op-mode: a parent and kid building a video game in public, and filming the build as a YouTube **Series** made with tools they build here too.

## People

- **Executive Producer**: Jason. Owns the repo, approves everything that goes public, and hosts the Series. Builds the Editing platform by voice. Keeps his hands off the Workshop during the Co-designer's segments.
- **Co-designer**: Designs the Game, builds it by voice through the Workshop, and co-hosts the Series on camera. Design calls about the Game are theirs to make.

## The Game

- **Iron Foundry**: the Game. A third-person 3D platformer-collector set in a foundry.
- **Axel**: the hero of Iron Foundry.
- **v0**: the first playable version. One foundry level, keyboard controls, built with Three.js. Deliberately simple, so the Co-designer can play it before any bigger engine choice is made.
- **Gear**: the collectible. Axel collects about ten to win v0.
- **Hazard**: anything that sends Axel back to a Checkpoint, such as molten metal. Never a harsh fail state.
- **Checkpoint**: where Axel respawns after a Hazard.
- **The Machine**: the big foundry machine that powers up when every Gear is collected. Powering it up wins v0.
- **Code-built**: made by the AI as TypeScript (shapes, procedural textures, ZzFX sounds, Tone.js music), not imported. The default for every model, texture, sound and track in v0.
- **Asset ledger**: `games/iron-foundry/ASSETS.md`, which lists every non-code-built asset with its source, licence and URL. Only CC0 imports, the Co-designer's own drawings and Axel's origin art (the one AI-generated image, from the Co-designer's prompt) are allowed. The build fails on an unlisted asset, and the Publish checklist builds credits from it.
- **Migration**: the later move from v0's Three.js stack to "something better". Decided after the Co-designer has played v0.

## The Series

- **Series**: the YouTube show about building the Game in public.
- **Episode**: one published video in the Series.
- **Made for kids**: the YouTube audience setting used for the Series, set on every Episode, not just the channel. It turns off comments, the notification bell, cards and end screens, and personalised ads.
- **Co-op Mode**: the Series' name. Iron Foundry is its first season's game.
- **Editing platform**: the local web app at `tools/control-plane/` that the Executive Producer builds by voice, on camera. It captures recordings, transcribes them, cuts by editing the transcript, renders the Episode and holds the Publish checklist. It reads and writes GitHub issues for planning but never keeps its own copy. Previously called the Control plane, back when it did not cut video.
- **Script**: an Episode's two LLM-drafted documents in `episodes/NN/`: the Run-of-show and the Narration.
- **Run-of-show**: the beats of an Episode, written before filming. The Executive Producer gets lines; the Co-designer gets only questions, never lines.
- **Narration**: the cold open, recap and voice-over, drafted after filming from the cut's transcript.
- **"Meanwhile…"**: the short recurring segment showing the Editing platform being built.
- **Episode board**: the Editing platform's view of one Episode, linked to the map tickets and PRs it covers.
- **Shot list**: the planned segments of an Episode, drafted from its tickets and PRs and then edited by the hosts.
- **Capture log**: the record of which recordings and clips belong to which Episode.
- **Publish checklist**: the title, description, chapters and credits for an Episode, held until the Executive Producer approves it.

## Building by voice

- **Workshop**: the Co-designer's voice agent. A local app built on the Claude Agent SDK. It can edit only `games/iron-foundry/`, has no shell and no web access, and speaks a one-sentence explanation of each change. The Co-designer names its on-screen character.
- **Push to talk**: holding the Workshop's big USB button to speak. There is no always-on microphone.
- **Change**: one Workshop turn's edits, committed to that day's `workshop/YYYY-MM-DD` session branch with the Co-designer's sentence as the message. Not to be confused with a Checkpoint, which is in the Game.
- **Undo**: saying "undo that" or "go back" reverts the last Change. The Workshop handles it without asking the AI. "Redo" brings it back.
- **Pause**: the Executive Producer's word that quiets the Workshop until he resumes it.

## Invariants

- Nothing goes public on YouTube without the Executive Producer's approval.
- The Game is kid-safe by design: no accounts, no chat, no analytics, no cookies, no third-party scripts, no outbound links.
- Game logic does not depend on the renderer, so the Migration stays cheap.
- Every change goes through a PR; nothing is pushed directly to `main`.
- The Co-designer's voice audio never leaves the Mac, and their voice and drawings are never uploaded to a third-party AI service.
- The Workshop cannot change anything outside `games/iron-foundry/`, and a session's Changes reach `main` only through a PR the Executive Producer approves.
- Zero skipped or failing tests.

## Retired

The repo previously chartered an autonomous AI-crew World (World, Crew, Founder, Tick, Genesis, Directive, Ledger, Heartbeat and related terms). That effort was superseded on 2026-11-24 by [Wayfinder: Iron Foundry v0 + build-in-public Episode 1](https://github.com/stoudtio/co-op-mode/issues/14). Its research stays on the `research/*` branches.
