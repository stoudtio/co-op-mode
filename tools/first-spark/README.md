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
3. Click the floor, choose **Type**, and try “Build a trampoline here”, “Make it bounce ten times higher”, then Undo and Redo. Test a spinning red cube and a change to its size. The host supports a bounded vocabulary and up to 24 solids. Composite shapes in synthetic mode are stand-ins. Real game code needs Live Workshop below.
4. Test pause, cancel, restart, loss of connection and offline Play. Verify the console stops accepting edits until enabled again. Verify the recording indicator and immediate stop in a separate authorized solo run. A missing Studio connection displays unknown capture state.
5. See the [native guide](../console/README.md) for local speech, the benchmark, login and private reveal launch. For solo testing only, match the reveal app to `node tools/first-spark/host.mjs solo --synthetic reveal`. Keep the real opening out of practice and reset the save before filming.

## Live Workshop on the host Mac

Install from a reviewed checkout with Node 24, Xcode and the 1Password CLI by running `tools/first-spark/install-live.sh`. It creates a locally signed app in your Applications folder, prepares a separate session for each room and installs the Chromium version used to check builds. The installer refuses to overwrite an existing app. The MacBook needs a console app from the same version, because older ones can't receive builds.

1. Read [what leaves the Mac](../workshop/README.md#what-leaves-the-mac).
2. Save the Workshop's Anthropic key in the Private vault as an API Credential named **Workshop – Claude API key**.
3. Quit Workshop Host with Command-Q. Practice and Live Workshop share one port and keep separate histories.
4. Open **Live Workshop**. Choose the builder, the room and today's spending limit, confirm supervision and choose **Start paused**. Unlock 1Password if prompted. It checks access to the model, then builds and opens the game once.
5. Wait for **Connected** and choose **Enable Create**. On the MacBook choose **Type** and ask for a change. Most take under a minute.

Change **Daily limit** at any time. Switch on **Showpiece** to make the next change [look its best](../workshop/README.md#showpiece), for up to 15 minutes and $4. Relaunching keeps the same game and today's spending. No key belongs on the MacBook. The approval ends after four hours.

**The foundry** is the room for Episode 1. It has its own game and history, so practice changes don't appear in it. On the MacBook, quit the console and open it with `open /Applications/WorkshopConsole.app --args --reveal`. If the rooms don't match, the MacBook says so and Create stays off. After a private rehearsal, choose **Undo** until nothing is left to undo.

For a read-only preview, select **Share game** on the updated MacBook after connection. See [Director view](../console/README.md#director-view) for privacy, limits and testing. The host can display the game while Create stays paused.

## Production

- [Studio Zero](../control-plane/README.md) runs on port 4180. Use its source checklist before capture. [Episode 0](../../episodes/00/run-of-show.md) can use plain OBS footage imported later.
- [Studio Editor](../studio-editor/README.md) runs on port 4181. For a continuous take use **Prepare for Studio Editor**. Verify splits and recovered times by hand. Review in a second local window. The local reviewer controls assume trusted people at the desk.
- For on-device editor transcription install whisper.cpp 1.9.6, ffmpeg and Python 3.11+. Run `tools/first-spark/install-model.sh`, `python3 tools/first-spark/configure-editor.py` and `python3 -B tools/first-spark/check-speech.py`. The last command uses a temporary generated clip. This does not select the console recognition engine.
- Keep provider settings out of the repo. The Live Workshop app reads its key only from 1Password. For a live reveal room, `host.mjs <name> --live reveal` reads `WORKSHOP_ANTHROPIC_API_KEY` and needs `WORKSHOP_APPROVED=supervised-no-personal-details`.
- [Pages](../release/README.md) requires a separate release decision. Never publish the native bundle, local library, recordings, development history or private console build.

## Sign-off still required

- [ ] Measure the target hardware and run the neutral speech benchmark with consent. Compare supported local engines. No identifying data in reports.
- [ ] On two Macs, measure ten actual spoken changes individually from end of speech to playable change. Each must be within 60 seconds. Record durations, failures and whether position was preserved. Test undo separately.
- [ ] Verify the recording stop during a build, link loss, restore, correct microphone channels, markers and footage alignment. Check the private Episode 0 cut and a two-minute Resolve import.
- [ ] Rehearse privately, delete rehearsal media, use a new session and check the opening. Practice with the Co-designer only in training. Reconfirm consent before Showtime.
