# Workshop for macOS

Private companion to the game. Requires macOS 13 or later, Xcode with Swift 5.9 or later, a logged-in desktop for WebKit tests, and a local network that allows Bonjour. The console package targets both Intel and Apple Silicon. Only the build Mac needs Xcode. No external Swift packages.

## Build and launch

For the integrated host use the [rehearsal guide](../first-spark/README.md). Build the private game first so the WebKit test has the real assets.

```sh
(cd games/iron-foundry && npm ci && npm run build:console)
(cd tools/workshop && npm ci)
(cd tools/console && swift test)
tools/console/build.sh --host-only
node tools/first-spark/host.mjs practice --synthetic
```

The Node launcher starts the host and supplies a private token in memory.

Prepare and validate the private game on the build Mac before packaging the console.

```sh
(cd games/iron-foundry && npm ci && npm test && npm run build:console)
tools/console/build.sh
open tools/console/.build/WorkshopConsole.app
```

The second build requires games/iron-foundry/dist-console/index.html. It never falls back to the public game. The script copies the existing private build and verifies the app signature. It cannot establish that the game passed acceptance. Keep the last accepted app installed until the replacement passes offline checks. Transfer just WorkshopConsole.app to Applications on the console Mac. Ad hoc signing is the local default. Set WORKSHOP_SIGN_IDENTITY to an installed signing identity for a stable build. Signing, notarization and target permissions must be verified separately. Select **Launch at login** in the installed console, then confirm in System Settings → General → Login Items. Login opens full-screen training with speech off.

* Start both apps and allow local network discovery. Select **Pair** on both within 90 seconds. Read the six digits on the console directly, enter them on the host and choose **Approve**. A wrong attempt ends the exchange. For a lost confirmation, forget on both and repeat.
* Restart either app to reconnect automatically. **Forget pair** on either end breaks trust. Clear the other end before pairing again. Only one console is supported.
* The game opens with ?training&workshop. For an approved private reveal only, quit the console and launch with `open /Applications/WorkshopConsole.app --args --reveal`. This uses ?workshop. Keep the host session matched to the room. A room mismatch disables creation and prevents the console from restoring another room’s snapshot.
* After separate consent and engine selection, launch with --speech to enable local speech and spoken replies. While a live builder is connected, only undo, redo, cancel and pause work by voice. Type everything else, so speech stays on the Mac. Use the game's hold control for targeting. The game passes the current target on spark-mic down. F8 is an untargeted fallback and can be mapped to a USB button. Enable standard function keys or use Fn. Releasing ends audio input before final transcription. Focus loss, link loss and a 30-second limit cancel input. The app writes no audio files. The console sends recognized instructions to the host. Keep input synthetic until privacy gates pass.
* **Stop Recording** or F12 on either active app sends stop independently of builds. **Cancel build** only cancels work. Use the host directly when disconnected. Treat unknown or unconfirmed capture as potentially active and check Studio. The apps expose no start or consent command.

## Director view

Use matching builds on both Macs. On the paired console choose **Share game**. The host displays the game camera at up to four frames per second, without controls, speech, transcripts or other windows. The WebKit game renders into its own canvas. No desktop capture permission or tunnel is required. **Stop sharing game** clears the preview. A missing acknowledgement, connection loss or room mismatch ends sharing. Reconnect with sharing off. Recording is independent.

The host displays the current or most recent build outcome and elapsed time, including local validation. Live Workshop shows what today's changes cost and the daily limit. Disconnect clears the diagnostic display.

The existing paired transport carries a bounded JPEG (up to 640 × 360 and 48,000 bytes) with at most one outstanding frame. The receiver acknowledges it with byte 0xf2. Byte 0xf1 ends the stream. Frames stay in memory and bypass the Node bridge, Studio, Git and the provider. Preview pixels are discarded after two seconds without a fresh frame. To check a release, verify sharing, stopping, disconnect and reconnect on both Macs, then test a build while sharing.

## Offline and transport behavior

WKWebView serves signed local assets via a restricted workshop scheme with a nonpersistent website data store. The console caches the last bridge scene, trampoline position and bounce separately for training and reveal under ~/Library/Application Support/WorkshopCache. It also keeps the last build it received, for offline play. No host, provider, Git or web server is needed for offline Play.

Network.framework discovers _spark-room._tcp. A fresh X25519 exchange uses a host public-key commitment, HKDF-SHA256 and a six-digit comparison derived from both keys. The code never traverses the link. Each direction uses a separate ChaChaPoly key with ordered counters. Reconnect incorporates the paired secret from ~/Library/Application Support/WorkshopPair (private directory, mode 0600 files). This is an application protocol and has not had an independent security review. Use a trusted network and protected local accounts.

**New builds.** Each status names the finished build for the current revision by its SHA-256 hash. If the console is playing another one, it asks for the new build in pieces of up to 48,000 bytes, one at a time, so Stop and status never wait behind it. It checks the hash, then reloads the game with the player where they were. It waits while someone is typing or talking. “Ready!” appears once the new build is playing. A host that sends no build, such as practice, returns the console to the copy inside the app. **Undo** in the top bar works even if a build breaks the controls inside the game.

**If graphics fail.** After a graphics hang WebKit can give every page a dead drawing context until its graphics process restarts. The app notices, restarts that process and reloads the game with the player in the same place, at most three times a minute.

**Game code is not trusted.** The AI writes it, so a request from the page counts only right after a finished click or Return, and a microphone hold only after a press or V. Each is used once. The page still supplies the words, so the daily limit, the checks and undo are the backstop. The page has no network.

The host POSTs JSON to http://127.0.0.1:4190/console with bearer authorization. Only request, cancel and stop are accepted from the peer. Connected status polls run once per second, including during builds. Transport heartbeats detect a silent peer after five seconds. Loss sends stop and disconnect, cancels outstanding HTTP builds and discards old replies. The bridge must invalidate pending edits, disable creation on disconnect, enforce fresh consent, and stop capture on heartbeat expiry even if the host process dies. Recording is unknown on stale status, bridge failure or recordingKnown false. A successful HTTP response alone cannot confirm stop.

## Neutral speech measurement

Quit the app between runs. Only after local consent, use the following on the target Mac.

```sh
open /Applications/WorkshopConsole.app --args --benchmark
open /Applications/WorkshopConsole.app --args --benchmark --hints
```

Run one command at a time. The benchmark opens without game or peer. Grant permissions, then hold F8 for each of 20 neutral prompts and release after speaking. It requires on-device US English recognition. It reports release-to-final milliseconds for the first phrase, mean for the remaining phrases and normalized whole-phrase errors, including timeouts. The first phrase is a process-cold sample, not a guarantee of cold OS caches. Hints use the phrase list. Retain only aggregate results. No third-party engine adapters or real speech measurements are included.

## Remaining acceptance

Verify OS, WebGL rendering, audio, button release, login, discovery, revocation and restart on both target Macs. Test a disconnected build, stale response rejection, offline scene recovery, a stop during a build and fresh consent with Studio. Compare supported local engines including whisper.cpp and Parakeet-MLX before choosing live speech. Studio owns preflight, sources, markers, timing, metering, spending and footage reconciliation. This app receives only recording state from that workflow.
