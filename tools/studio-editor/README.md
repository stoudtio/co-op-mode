# Studio Editor

A standalone local workbench for Episodes 0 and 1. Use **synthetic media only** until recording, privacy, pairing and review have been verified. No upload, remote model, telemetry or account. Studio Zero hands off closed recordings by local manifest. The editor reads the Iron Foundry asset ledger from this checkout.

## Start on macOS

Use Python 3.11+, ffmpeg and ffprobe with libx264, AAC and file-based `-/filter_complex` support (tested with ffmpeg 9). Run from this directory.

```sh
export STUDIO_ROOT="$HOME/Library/Application Support/Studio Editor"
python3 -B server.py
```

Open [Studio](http://127.0.0.1:4181). The one-second graph check chooses VideoToolbox for previews when available, otherwise CPU. Final renders use libx264 CRF 18. Use a dedicated 0700 root on encrypted local storage outside Git and sync folders. Encryption is an operator check. Each root holds one recording per episode. Change roots to start another project. Close the server with Ctrl-C. Never share the port.

To generate a 36-second test recording and manifest, use a fresh private directory outside Git.

```sh
python3 -B -c 'from test_studio import fixture; from pathlib import Path; import tempfile; print(fixture(Path(tempfile.mkdtemp())))'
```

Paste the printed path into Import session. Remove that temporary folder and the disposable library after rehearsal.

## Studio handoff

Use Prepare for Studio Editor in Studio Zero, or write a UTF-8 JSON manifest outside Git. Select the episode in Studio before import. Media can be absolute or relative to the manifest. Use one continuous local OBS MP4, MOV or MKV with composited camera, picture and audio starting together. For Resolve prefer 30 fps constant-rate MP4/MOV with zero timecode. The library keeps a byte copy and SHA-256 of the original. No file watcher or dependency on another Studio tool is required.

```json
{
  "sessionId": "synthetic-01",
  "media": "fixture.mp4",
  "mediaStartMs": 1000,
  "mix": 0,
  "mics": [0],
  "solo": false,
  "events": [
    {"sessionId": "synthetic-01", "eventId": "m1", "atMs": 13000, "kind": "Build"},
    {"sessionId": "synthetic-01", "eventId": "m2", "atMs": 25000, "kind": "Undo"}
  ]
}
```

Only `sessionId` and `media` are required. Times are session-relative integer milliseconds. The editor subtracts `mediaStartMs` (default zero), drops out-of-file events, and rejects duplicate IDs or another session. Use generic kinds without prompts or personal information. Audio indexes count audio streams from zero. `mix` selects the program track. Supply one stereo mic stream (A left, B right) or two isolated mic streams in A/B order. Set `solo` true for one speaker. Split/reconnect alignment needs upstream consolidation and verification.

## Local speech

On the host, the [setup guide](../first-spark/README.md) includes scripts to configure local speech. For manual setup, provision a trusted whisper.cpp **1.9.6** binary, large-v3-turbo and compatible Silero VAD model separately. Verify release provenance and pin all three SHA-256 values in `$STUDIO_ROOT/whisper.json` before use. The editor never fetches tools or models. It checks the declared version and each digest. The operator binds the binary digest to its release.

```json
{
  "version": "1.9.6",
  "cli": "/absolute/path/whisper-cli",
  "cliSha256": "verified lowercase SHA-256",
  "large-v3-turbo": "/absolute/path/ggml-large-v3-turbo.bin",
  "large-v3-turboSha256": "verified lowercase SHA-256",
  "vad": "/absolute/path/ggml-silero.bin",
  "vadSha256": "verified lowercase SHA-256",
  "snapMs": 50
}
```

Transcribe locally keeps stereo for energy attribution before downmixing to mono 16 kHz. It runs `-ojf -ml 1 -sow --vad` under macOS sandbox-exec with network denied, reports stages over SSE, and removes temporary WAV and Whisper JSON in cleanup. Similar channel energies display as unknown. A crash can leave temporary files in the private directory. Check it after interruptions. The CLI double in tests does not exercise recognition. Run `python3 -B calibration.py` for ten minutes of synthetic alternating pulses with deliberately displaced boundaries. 50 ms was the smallest tested window recovering all frame-aligned edges. Measure actual word error on approved speech before relying on this setting.

## Edit and review

1. Import opens the full recording. Transcribe, then draft from speech and events. The deterministic draft keeps context around speech and event windows, with the whole recording as fallback. Review reactions in context. Titles, chapters, three Short suggestions and privacy hints are starting points. Inspect every frame and word manually.
2. Enter half-open source frame ranges at 30 fps, rearrange rows, and save. Preview individual saved rows or the cut. Select a word to delete it, move it before another word or name a chapter. Clicking a highlight seeks the final render. Chapter times and SRT cues follow the sequence. Undo and redo persist in `cut.json` across restarts (50 edits). A fresh transcription resets history.
3. Save the package, including music credit, kids and privacy checks. Edit or reject Shorts by changing the JSON list. Render once to choose up to three approved thumbnail frames from the final player. Save and render again for the layouts. Enter paths for other affected public files individually, including the frozen build archive. Review all output files in the episode directory. FCPXML 1.10 references the local source, and the single-track CMX3600 EDL uses reel SOURCE at 30 fps non-drop. Check audio selection and relink manually in Resolve. Keep private paths and working files out of public materials.
4. Open Premiere Night on a second local window or attached display. Both windows sync via SSE. Reviewers are trusted local roles, with no identity authentication or paired-device transport. Change blocks approval pending revision. Cut takes a half-open **output** frame interval, removes it across clips and clears history. A veto cannot be undone or reintroduced through drafting or trimming in this library. The original remains private. Recheck external assets manually. Edits and re-renders reset both approvals. Verify public assets, ledger, package, derivatives and source by clicking Check release eligibility immediately before manual upload. Episode 0 also requires an imported and jointly approved Episode 1. An import represents filming for this fixture workflow. No actual filming is attested.
5. Record publication on the day of manual upload. This freezes the episode and sets a 30-day local calendar deadline. Delete derived data removes working transcripts, SRT and temporary audio. Automatic cleanup runs on startup and every minute while running. Overdue data blocks Done. Keep the app running for timely cleanup. Raw and final files stay in the private library. Independently remove rehearsal files, downloads, copies and backups.

## Verification

With port 4181 free, run the following from this directory. The browser test uses an installed Chrome and a disposable library.

```sh
python3 -B -m unittest -v
uv run --no-project --with playwright==1.57.0 python -B smoke.py
```

Live gates remain for model verification and speech timing, actual OBS sync and speakers, encrypted storage, authenticated paired review, private Episode 0 picture/audio/chapter comparison, a two-minute Resolve 21 Free import recording the compatible FCPXML version, and actual joint approvals. No hosted or release evidence is produced locally.
