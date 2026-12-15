# Co-op Mode glossary

These terms describe the agreed design. See the [architecture and delivery plan](docs/architecture.md) for what exists today and the [decision record](https://github.com/stoudtio/co-op-mode/issues/48#issuecomment-7748679097) for the full scope.

## People and products

- **Co-designer** — Designs the game, builds by voice and co-hosts the Series. Owns creative choices and can stop recording or veto footage.
- **Executive Producer** — Jason. Builds the Workshop and Studio by voice, runs production, approves PRs and controls releases.
- **Iron Foundry** — The first Game, a third-person 3D platformer. A published version runs independently of the Workshop.
- **Workshop** — The creative tools available while playing. The console runs on the paired MacBook. The host on Jason’s Mac manages changes, permissions, AI and history.
- **Studio** — The local production app for capture, editing, review and release preparation. Previously called the Editing platform or Control plane.
- **Co-op Mode** — The Series and its public home. YouTube hosts the videos. The site pairs episodes with frozen, playable versions.

## In the world

- **Axel** — The playable hero, based on the [credited origin art](games/iron-foundry/design/axel.png).
- **Companion** — The flying robot the Co-designer discovers, names and customizes. It starts as an unfinished blue core. Its creative role is to build, clarify and offer suggestions only when asked.
- **Builder’s glove** — Points at a place or object to give speech spatial context. A change to the whole world needs no target.
- **v0** — The first playable foundry. The opening has movement, jumping, a camera and one platform. The Co-designer decides what comes next.
- **Gear**, **Hazard**, **Checkpoint** and **Machine** — Earlier ideas for a collectible, danger, respawn point and goal. None prescribes the first creation.
- **Code-built** — Shapes, textures, sounds or music made in code. The **Asset ledger** records provenance and permitted exceptions in [ASSETS.md](games/iron-foundry/ASSETS.md).
- **Migration** — A future decision about changing engines after observing actual play.

## Creating through play

- **Play** — Open a validated game locally, even offline.
- **Create** — A parent-enabled session with the companion and recording off.
- **Showtime** — A visibly recorded session agreed in advance. Stop Recording ends capture immediately. **Pause** suspends AI work independently.
- **Push to talk** — Hold a button to speak. The Workshop microphone listens only while held.
- **Change** — One accepted, validated game edit. **Undo** and **Redo** navigate changes locally. **Time travel** extends this to named snapshots and alternate histories.
- **Blueprint book** — Deferred ideas and playable stages of large builds. The **Builder’s Journal** keeps local game memories that Jason can inspect, edit and erase.
- **Sketchpad** — A local drawing surface for shaping creations. **X-ray vision** lets the Co-designer inspect and experiment with mechanics.
- **Headquarters** — A customizable home for tools and memories. The **Museum** exposes approved exhibits only.
- **Delivery Crate** — An optional challenge curated by Jason. **Local co-op** lets Jason join privately with permissions granted by the Co-designer.

## Production

- **Studio Zero** — The first recording milestone. It can import the plain OBS sessions documenting its own development.
- **First Spark** — A private test of the entire two-Mac creation loop in a disposable training room.
- **Studio Editor** — The first-cut, revision, rendering and review milestone using Episode 0 material.
- **Episode 0** — Jason’s development story. Held until Episode 1 is filmed and approved.
- **Episode 1** — The first encounter with Axel, the companion and the foundry.
- **Meanwhile…** — A segment showing Jason building creative tools or the Studio.
- **Episode board** — A production view linked to GitHub planning. The **Capture log** associates recordings with episodes. The **Event timeline** aligns markers and game events with footage.
- **Script** — The **Run-of-show** guides filming and the **Narration** follows the actual cut. A **Shot list** identifies planned coverage. The Co-designer gets questions, never lines.
- **Premiere Night** — Joint review using Keep, Cut and Change. A veto is final. Changed material needs fresh review.
- **Publish checklist** — Records exact versions, approvals, audience setting, credits, chapters, privacy checks and retention dates. **Made for kids** is the intended channel and episode setting.

## Retired

The [autonomous World](https://github.com/stoudtio/co-op-mode/issues/3) and its Crew, Tick and Ledger model are retired. Earlier research remains on the research branches.
