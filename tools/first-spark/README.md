# First Spark · private rehearsal

**Start in the practice room.** No recording, microphone, live provider call or publication is required for the synthetic run. Use the [production checklist](../../episodes/01/run-of-show.md) only after a solo technical rehearsal.

## On Jason’s Mac

From the repo root, use Node 24, npm, Swift and Xcode. Install and test from the reviewed commit. The rehearsal copies the committed game into an isolated Git repository, runs tests in the macOS sandbox and disposes of its fixture afterwards.

```sh
(cd tools/workshop && npm ci)
(cd games/iron-foundry && npm ci && npm run build:console)
(cd tools/console && swift test)
tools/console/build.sh --host-only
tools/console/build.sh
node --test tools/first-spark/*.test.mjs tools/release/*.test.mjs
node tools/first-spark/rehearse.mjs
```

Open [Practice.command](Practice.command) for a fresh synthetic run. To reopen a particular session, use `node tools/first-spark/host.mjs demo --synthetic training` again with the same name. The host opens paused. The terminal controls are **enable**, **pause**, **cancel**, **stop** and **quit**. Pause affects creation. Stop also asks Studio to end capture. Verify OBS directly if uncertain.

Each session stores local Git history under Application Support → Co-op Mode → sessions. No remote is configured. Reopening restores the session’s original game checkout. Choose a fresh name for a new game version. Keep the host and console on the same build.

## On the MacBook

Transfer only the universal `tools/console/.build/WorkshopConsole.app` to Applications. It targets macOS 13 or newer. Local ad hoc signing is not notarization. Verify the actual machine allows the app and supports WebGL before relying on it. Never put a provider key on this Mac.

1. Open the app normally. The practice room must appear. Leave the speech option off initially.
2. Pair both apps on a trusted local network. Enter the six digits from the console on Jason’s host and approve. Keep the code out of recordings. On the host enter **enable**.
3. Click the floor, choose **Type**, and try “Build a trampoline here”, “Make it bounce ten times higher”, then Undo and Redo. Test a spinning red cube and a change to its size. The host supports a bounded vocabulary and up to 24 solids. Composite shapes in synthetic mode are stand-ins. This is not general-purpose code generation.
4. Test pause, cancel, restart, loss of connection and offline Play. Verify the console stops accepting edits until enabled again. Verify the recording indicator and immediate stop in a separate authorized solo run. A missing Studio connection displays unknown capture state.
5. See the [native guide](../console/README.md) for local speech, the benchmark, login and private reveal launch. For solo testing only, match the reveal app to `node tools/first-spark/host.mjs solo --synthetic reveal`. Keep the real opening out of practice and reset the save before filming.

## Live Workshop on the host Mac

Install once from a reviewed checkout with Node 24, Xcode, the 1Password CLI and Workshop dependencies installed. Run `tools/first-spark/install-live.sh`. It creates a locally signed app in your Applications folder and prepares the separate `live-training-first-spark` session. Leave the console on the MacBook unchanged. The installer refuses to overwrite an existing app.

1. Review the [game-only data policy](../workshop/README.md#provider-gate). Use a supervised session with a dedicated operator project. Stay in practice if personal data could reach the provider, including through a linked user identifier. Check [standard pricing](https://developers.openai.com/api/docs/models/gpt-6.3-astra) against the displayed limits.
2. Quit Workshop Host on the host Mac with Command-Q. Practice and Live Workshop share one port. They keep separate histories, so the practice scene will be replaced on the console while connected to live.
3. Open **Live Workshop**. Confirm supervision and pricing and choose **Start paused**. Unlock 1Password if prompted. The app reads the concealed credential of the API Credential item named **Workshop – OpenAI API key (First Spark)** from the Private vault. It checks model access with a metadata lookup. Approval lasts at most four hours.
4. Wait for **Connected**. Choose **Enable Create** on the host only. Try a typed game change in training. Choose **Pause** to stop creation or quit the app to end the host. Recording is independent.

Relaunching preserves the same game and reservations. When all ten are used, only local operations such as undo remain available. No key, vault session or API budget controls belong on the MacBook.

For a read-only preview, select **Share game** on the updated MacBook after connection. See [Director view](../console/README.md#director-view) for privacy, limits and testing. The host can display the game while Create stays paused.

## Production

- [Studio Zero](../control-plane/README.md) runs on port 4180. Use its source checklist before capture. [Episode 0](../../episodes/00/run-of-show.md) can use plain OBS footage imported later.
- [Studio Editor](../studio-editor/README.md) runs on port 4181. For a continuous take use **Prepare for Studio Editor**. Verify splits and recovered times by hand. Review in a second local window. The local reviewer controls assume trusted people at the desk.
- For on-device editor transcription install whisper.cpp 1.9.6, ffmpeg and Python 3.11+. Run `tools/first-spark/install-model.sh`, `python3 tools/first-spark/configure-editor.py` and `python3 -B tools/first-spark/check-speech.py`. The last command uses a temporary generated clip. This does not select the console recognition engine.
- Keep provider settings out of the repo. Before replacing `--synthetic` with `--live`, verify access, retention and costs per the [host requirements](../workshop/README.md). The separate command-line host reads WORKSHOP_OPENAI_API_KEY. The Live Workshop app reads only 1Password. Ten local reservations represent a ceiling estimate, not an invoice. Check actual costs independently.
- [Pages](../release/README.md) requires a separate release decision. Never publish the native bundle, local library, recordings, development history or private console build.

## Sign-off still required

- [ ] Measure the target hardware and run the neutral speech benchmark with consent. Compare supported local engines. No identifying data in reports.
- [ ] On two Macs, measure ten actual spoken changes individually from end of speech to playable change. Each must be within 60 seconds. Record durations, failures and whether position was preserved. Test undo separately.
- [ ] Verify the recording stop during a build, link loss, restore, correct microphone channels, markers and footage alignment. Check the private Episode 0 cut and a two-minute Resolve import.
- [ ] Rehearse privately, delete rehearsal media, use a new session and check the opening. Practice with the Co-designer only in training. Reconfirm consent before Showtime.
