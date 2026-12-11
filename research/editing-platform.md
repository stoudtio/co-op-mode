# Editing platform v1: stack and data model (research for #30)

Date: 2026-12-10. Answers [#30](https://github.com/stoudtio/co-op-mode/issues/30), decisions in #29. Labels: **FACT** = read or run today (source in brackets, see Sources); **INFERENCE** = my reasoning, not verified. No Resolve or OBS is installed on this machine, so the FCPXML and OBS parts are doc-based only. The dev Mac here is an **M3 Max, 36 GB** (FACT: `sysctl`), not a base M3; render timings below are for that chip.

## Recommendation (summary)

| Area | Pick |
|---|---|
| App | `tools/control-plane/`: Vite 8.4.2 + TypeScript 7.0.2 front end (Preact 11.3.0), **Hono 5.0.1 + @hono/node-server 2.1.11** back end on Node 24 (type stripping, no build step for the server), Zod 4.6.7 at file and HTTP boundaries, SSE for progress. Not Next.js. |
| Transcription | **whisper.cpp v1.9.6** (`whisper-cli`, `large-v3-turbo` ggml, `-ojf -ml 1 -sow`), run on a 16 kHz mono WAV extracted from the mic track. Same `whisper-server` binary can serve the Workshop push-to-talk. Parakeet-MLX is the benchmarked alternative, not the default. |
| OBS | `obs-websocket-js` **5.0.8** (protocol v5). Requests: `StartRecord`, `StopRecord`, `CreateRecordChapter`, `GetRecordStatus`; events: `RecordStateChanged`, `RecordFileChanged`. Record **Hybrid MP4**. |
| Cut to render | One ffmpeg pass: per kept range `trim`/`atrim` + `setpts`, 15 ms audio fades per range, `concat`, `overlay` for the camera, `h264_videotoolbox`. Command line via `-/filter_complex file` (not `-filter_complex_script`, see section 4). |
| Resolve fallback | **FCPXML** as primary export (Resolve 21 imports FCP 12 FCPXML), CMX3600 **EDL** of the main V+A cut as the safe second file. |
| State | Plain JSON files, no SQLite. Local data root **outside the repo**. Committed: episode metadata, scripts, cut lists, chapters, checklist. Never committed: footage, audio, transcripts, anything with the Co-designer's voice or words. |
| GitHub | `gh` CLI (`gh api graphql` first), spawned with `execFile` argument arrays. No token in the app, no cached issue state. |

## 1. App stack

- FACT: current versions via `npm view` today: vite 8.4.2, typescript 7.0.2, vitest 5.1.2, hono 5.0.1, @hono/node-server 2.1.11 (peer `hono ^4 || ^5.0.0-0`), fastify 5.12.8, next 16.5.1, preact 11.3.0, react 19.3.1, zod 4.6.7, ws 8.23.2, execa 10.2.1, tsx 4.23.15. The game pins vite 8.4.2, typescript 7.0.2, vitest 5.1.2, @playwright/test 1.65.2, @types/node 24.19.5, `engines.node >=22.12` [game package.json].
- FACT: Node v24.13.0 here runs a `.ts` file directly (`node t.ts` printed `1`). Hono needs Node >=22.12.
- **Recommendation**: reuse the game's pins exactly, add `hono`, `@hono/node-server`, `zod`, `preact`, `@preact/preset-vite` (INFERENCE: check its Vite 8 peer range before adding). Server runs with `node server/main.ts`; Vite dev proxies `/api` to it; production use is "run the server, it serves `dist/`". Tests: Vitest for the pure code (EDL to filtergraph, chapter validator, word-merge); Playwright for one transcript-edit flow.
- Why not Next.js (INFERENCE): a bundler, router and server runtime for a single-user localhost tool that mostly shells out to ffmpeg; long-running child processes and SSE fit awkwardly in its server model. Hono vs Fastify (5.12.8): both fine; Hono is smaller and has typed routes plus `streamSSE`. Choose Fastify only if you want built-in schema validation and don't mind more surface.
- Front end (INFERENCE): the transcript view is words as inline `<span data-w="id">` with range selection and Delete/Cmd-Z; Preact is enough, plain TS also works. Keep the undo stack as a list of Cut snapshots.
- **Invoking ffmpeg and whisper**: `node:child_process.spawn` with an argument array (no shell, no `execa` needed). Bind the server to `127.0.0.1` only (INFERENCE; it can start jobs and read files).
- **Render progress**: FACT (ran today): `ffmpeg ... -progress pipe:1 -nostats` prints `out_time_us=7500000` and `progress=continue|end` lines on stdout. Percent = `out_time_us / expectedDurationUs`, where the expected duration is the sum of kept ranges (known exactly). Push over SSE (`GET /api/jobs/:id/events`); cancel = `SIGTERM` to the child. Whisper progress: `-pp` prints percent to stderr (flag present in help, FACT), parse it the same way.
- Job model (INFERENCE): one in-process queue, concurrency 1 for GPU-heavy jobs (transcribe, render); job state written to `jobs/*.json` so a restart can show "interrupted".

## 2. Local transcription with word timings

All FACT unless marked; sources are repo files and PyPI/HF/GitHub APIs read today.

| Engine | Version / licence | Word timings | Notes |
|---|---|---|---|
| **whisper.cpp** | v1.9.6, 2026-11-23, MIT | `-ojf` full JSON has per-segment `offsets` in ms and a `tokens` array (id, p, offsets); `-ml 1 -sow` yields one word per segment; `--dtw large.v3.turbo` is a valid preset for token-level DTW timestamps | Metal on GPU on Apple Silicon (README); optional Core ML encoder; built-in `--vad` (Silero model path) to skip silence; models `ggml-large-v3-turbo` 1.5 GiB, `-q5_0` 547 MiB. Model licence for ggerganov/whisper.cpp HF repo reads `mit`. |
| Parakeet-MLX | 0.8.0, 2026-11-28, Apache-2.0; model `mlx-community/parakeet-tdt-0.6b-v3`, CC-BY-4.0 | JSON output has **tokens** (sub-words) with `start`/`end`; the CLI builds word-ish highlights by token. You merge tokens into words yourself (INFERENCE: join on a leading space) | Python >=3.10; default 120 s chunking for long audio; needs ffmpeg. Python, so Node calls it as a subprocess. 25 European languages incl. English. |
| mlx-whisper | 0.4.3, 2025-08-29, MIT | `word_timestamps=True` returns `segments[].words` | Stale (last release 2025-08). |
| WhisperX | 3.8.6, 2026-05-25, BSD-2-Clause | Forced alignment (wav2vec2) gives the best word timing by reputation (INFERENCE) | Python 3.10-3.13, PyTorch stack, diarization needs a gated Hugging Face model (INFERENCE); heaviest install, no native Metal path (INFERENCE). Skip for v1. |
| Apple SpeechAnalyzer | macOS 26.0+, on-device | `audioTimeRange` attribute exists, but a 2025 forum report says "majority of the results contain no audioTimeRange" on a 53-minute file and another says each result was one word with no pause gap | Swift only, so you would ship a helper binary. Unreliable timings reported; skip. |

- **Accuracy of word timings** (INFERENCE): whisper token timestamps drift by roughly a few tenths of a second without DTW; DTW and VAD reduce but do not remove it. Cutting needs about 50 ms precision, so **snap every cut to the nearest low-energy point** (search +/-120 ms around the word boundary on the audio RMS) and pad each kept range by 30 ms of room tone. Treat the transcript as a navigation aid, not the final authority.
- **Speed** (INFERENCE, not measured here; no whisper model is installed): large-v3-turbo with Metal should run many times faster than real time, so 60-90 min should be minutes, not an hour; Parakeet is expected to be faster still. Measure both on a real 10-minute Episode sample before locking. The separate short-phrase benchmark ticket does not answer this long-form question.
- **Speaker** (INFERENCE): do not diarize with a model. The mic pair is L = parent, R = Co-designer, so transcribe the L+R mono sum once and tag each word by comparing L vs R RMS over the word's interval. FACT: whisper.cpp's own `-di` does an energy comparison on stereo like this (`estimate_diarization_speaker` in cli.cpp), but it is per segment; do it per word in your own code. Cross-talk and leakage will mislabel some words; show the speaker colour in the UI and allow one-click relabel.
- **Audio never leaves the Mac**: whisper.cpp and Parakeet run offline after the model download. Pin model files by SHA (README lists SHA1s) and run with network egress blocked in the job wrapper (INFERENCE).
- **Shared engine with the Workshop**: whisper.cpp ships `whisper-server` (FACT: `/inference` endpoint, WAV via multipart, `response_format`). One long-lived server with the model loaded can serve both the push-to-talk (short WAVs) and batch transcription (one long WAV), avoiding a second copy of a 1.5 GiB model in memory. If the other ticket's benchmark picks Parakeet for short phrases, the platform can still use whisper.cpp for long-form; engines are swappable behind one interface `transcribe(wavPath) -> Word[]` (INFERENCE).
- Transcript pipeline: `ffmpeg -i rec.mp4 -map 0:a:1 -ac 1 -ar 16000 mic.wav`, then `whisper-cli -m ggml-large-v3-turbo.bin -f mic.wav -ojf -ml 1 -sow --vad -vm <silero.bin> -of out`, then parse ms offsets into seconds.

## 3. obs-websocket from Node

- FACT: `obs-websocket-js` **5.0.8** (npm modified 2026-06-17), MIT, deps include `ws`, `@msgpack/msgpack`, `crypto-js`; implements the v5 protocol (that is what 5.x of the package means). The protocol repo's latest release tags are old (`5.0.1`, 2022) but master is current (last commit 2026-11-24) and its docs show `obsWebSocketVersion: 5.5.2`.
- FACT (protocol.md on master): `StartRecord` (no fields), `StopRecord` returns `outputPath`, `CreateRecordChapter` takes optional `chapterName` (added v5.5.0; "As of OBS 30.2.0, the only file format supporting this feature is Hybrid MP4"), `GetRecordStatus`, `GetRecordDirectory`. Events: `RecordStateChanged {outputActive, outputState, outputPath}` where `outputState` is one of `OBS_WEBSOCKET_OUTPUT_STARTING/STARTED/STOPPING/STOPPED` and `outputPath` is only set on stop; `RecordFileChanged {newOutputPath}` (v5.5.0, fires on file splits).
- FACT: OBS Studio stable is 33.0.3 (2026-11-22); 33.1.0-beta1 exists (2026-12-04). INFERENCE: OBS 33 ships an obs-websocket >= 5.5 (bundled since OBS 28); verify with `GetVersion` at connect and refuse to run chapters if `obsWebSocketVersion < 5.5.0`.
- **Capture logging** (INFERENCE): on `RecordStateChanged` with `STARTED`, create a Recording row with `startedAt = Date.now()` (wall clock is the sync key) and the Episode id; on `STOPPED` store `outputPath` and `endedAt`; on `RecordFileChanged` append a new file to the same Recording. A "chapter" button calls `CreateRecordChapter` and also stores `{wallClock, name}` in the Recording so chapters survive a non-Hybrid format. Reconnect with backoff; on connect call `GetRecordStatus` to adopt a recording already in progress.
- Read the password from an env var, never the repo. The server binds to `127.0.0.1`; OBS default port 4455 (INFERENCE from docs memory).
- Recording format: **Hybrid MP4** (chapters work; crash-resilience per OBS docs, INFERENCE) with tracks T1 mix, T2 mic pair, T3 game as you planned. MKV works for ffmpeg input too but loses `CreateRecordChapter`.

## 4. Transcript cut to ffmpeg

**Recommendation: re-encode in one pass using `trim`/`atrim` + `setpts` per kept range, then `concat`.** Rejected alternatives:
- Concat demuxer with `inpoint`/`outpoint`: FACT (ffmpeg docs): it "works best with intra frame codecs", and for non-intra codecs you "will usually get extra packets" before the in point and after the out point. Screen captures from OBS are inter-frame H.264, so cuts land on keyframes or show extra frames. It also cannot overlay or mix audio. Fine only for stream-copy previews.
- `select`/`aselect` with `between()`: works in one input pass but audio fades at boundaries are awkward and `setpts=N/FRAME_RATE/TB` assumes constant frame rate. Not better than `trim`.
- Stream copy: not frame-accurate; rejected.

Choices (all INFERENCE unless marked):
- **Accuracy**: decode the whole input and cut by `trim`, never `-ss`/`-to` as input options, so cut points are frame-exact and independent of keyframes in MP4 or MKV.
- **VFR screen capture**: put `fps=30` (or the project rate) at the head of the video chain, before `trim`. Then all timestamps are CFR and range maths is `frame = round(t*30)`. Snap range boundaries to the 1/30 s grid in the cut model, so chapters computed from the cut equal rendered time.
- **Audio pops**: each range's audio gets `afade=t=in:d=0.015` and `afade=t=out:st=<dur-0.015>:d=0.015`, then plain `concat`. Chosen over `acrossfade` because FACT: `acrossfade` overlaps its inputs by default (`overlap` enabled), which shortens the timeline by the fade each cut and would shift chapters; with fades inside each range, output duration is exactly the sum of ranges.
- **Audio mix**: from the mic pair downmix to mono (`pan=mono|c0=0.5*c0+0.5*c1`) so both speakers are centred, merge with game stereo, final stereo AAC 192 kb/s. Loudness: add a second pass with `loudnorm` to -14 LUFS later; not needed for v1.
- **Many cuts**: put the graph in a file; FACT: ffmpeg 9.0.2 here **rejects `-filter_complex_script`** ("Unrecognized option"); use `-/filter_complex graph.txt`. Each stream is `split`/`asplit` N ways.
- **Camera**: if the camera is a separate file, `scale=360:-2` and `overlay=W-w-32:H-h-32` after the concat. **Open question**: if the OBS scene already composites the camera corner, skip the overlay entirely and the render is only cut+fade (simpler, and the EDL/FCPXML is single-track).

Sketch (tested today with synthetic 60 fps screen + 29.97 fps camera inputs; output was 1920x1080 H.264 + stereo AAC and exactly 7.5 s for ranges 1.0-4.0 and 8.0-12.5; FACT):

```
[0:v]fps=30,format=yuv420p,split=2[sv0][sv1];
[0:a:0]pan=mono|c0=0.5*c0+0.5*c1,asplit=2[m0][m1];      # mic pair (T2)
[0:a:1]asplit=2[g0][g1];                                # game (T3), stereo. After amerge: c0=mic, c1=gameL, c2=gameR
[1:v]fps=30,scale=360:-2,format=yuv420p,split=2[cv0][cv1];
[sv0]trim=start=1.000:end=4.000,setpts=PTS-STARTPTS[s0];   # repeat per range i
[cv0]trim=start=1.000:end=4.000,setpts=PTS-STARTPTS[c0];
[m0][g0]amerge=inputs=2,pan=stereo|c0=c0+c1|c1=c0+c2,
  atrim=start=1.000:end=4.000,asetpts=PTS-STARTPTS,
  afade=t=in:d=0.015,afade=t=out:st=2.985:d=0.015[a0];
[s0][s1]concat=n=2:v=1:a=0[sv];  [c0][c1]concat=n=2:v=1:a=0[cv];
[a0][a1]concat=n=2:v=0:a=1[a];
[sv][cv]overlay=W-w-32:H-h-32[v]
```
Run: `ffmpeg -i screen.mp4 -i cam.mp4 -/filter_complex graph.txt -map "[v]" -map "[a]" -c:v h264_videotoolbox -b:v 12M -c:a aac -b:a 192k -movflags +faststart -progress pipe:1 -nostats out.mp4`. The test used a one-file two-audio-stream layout; with OBS multi-track MP4 map the audio streams by index (`0:a:1` = T2, `0:a:2` = T3) and check with `ffprobe`. If cam and screen are separate files with a different wall-clock start, offset one input with `-itsoffset` computed from the Recording `startedAt` values (INFERENCE).

**Render time** (FACT, measured today on this M3 Max, synthetic `testsrc2` 1080p30 + sine, 120 s clip): `h264_videotoolbox -b:v 12M` 9.3 s; `libx264 -preset medium -crf 20` 13.1 s; `hevc_videotoolbox -b:v 8M` 9.8 s (about 13x and 9x real time). Synthetic sources are unlike screen content and the test has no decode, trim or overlay cost, so INFERENCE: a real 12-minute Episode render is a few minutes, dominated by decoding the long source. Recommend **`h264_videotoolbox` for previews and `libx264 -crf 18 -preset medium` for the final upload render** (better quality per bit and software encoding is only about 1.4x slower here); H.264 for compatibility, not HEVC.

**Chapters** (FACT, YouTube Help `answer/9884579`): at least three timestamps in ascending order, first must be `00:00`, minimum chapter length 10 s. Validator (pure function, Vitest): after rendering, map each chapter's source wall-clock to output time via the Cut (output time = sum of kept range durations before it; a chapter inside a deleted range snaps to the next kept word), then check the three rules, formatting `m:ss` or `h:mm:ss`. Show errors next to the transcript row.

## 5. EDL / FCPXML for Resolve

- FACT (Blackmagic "About DaVinci Resolve 21", updated 2026-06-03): "Support for importing and exporting Final Cut Pro 12 FCPXML"; the free version limits mastering/output to UHD or lower (fine for 1080p). The page does not list EDL or AAF import. I could not verify the "21.1.x" patch version from a primary source today; it is the user's stated target.
- INFERENCE (long-standing Resolve behaviour, unverified today): Resolve imports CMX3600 EDL and FCPXML via File > Import > Timeline. EDL is frame-accurate but carries one video+audio edit per line, reel/clip name and source timecode only: no PiP, no two-lane layout, no audio track mapping, no size/position. FCPXML carries lanes (camera as a connected clip above the spine) and per-clip audio.
- **Recommendation**: export both. `episode-NN.fcpxml` is the real hand-off (screen on the spine, camera as a lane-1 connected clip, `<chapter-marker>` elements for chapters). `episode-NN.edl` is the safety net for the main cut (screen video + mic audio), titled with the source file names as clip names.
- Minimal FCPXML (INFERENCE; version number must be validated by actually importing into Resolve 21 before Episode 1; start at `1.10`, widely importable, and raise only if needed):

```xml
<fcpxml version="1.10"><resources>
  <format id="r1" frameDuration="1/30s" width="1920" height="1080"/>
  <asset id="a1" name="screen" start="0s" duration="3600s" hasVideo="1" hasAudio="1" format="r1">
    <media-rep kind="original-media" src="file:///Users/NAME/Movies/co-op-mode/ep01/screen.mp4"/></asset>
</resources><library><event name="Episode 01"><project name="Episode 01">
  <sequence format="r1" duration="720s" tcStart="0s"><spine>
    <asset-clip ref="a1" offset="0s" start="1s" duration="3s" name="cut 1">
      <chapter-marker start="1s" duration="1/30s" value="Intro"/></asset-clip>
    <asset-clip ref="a1" offset="3s" start="8s" duration="4500/1000s" name="cut 2"/>
  </spine></sequence></project></event></library></fcpxml>
```
- Gotchas (all INFERENCE): times are rationals and must be multiples of the frame duration (use 1/30s units, e.g. `90/30s`); URLs must be percent-encoded `file://` paths; the camera clip should be a connected `<asset-clip lane="1">` inside the spine clip; VFR sources import with wrong lengths, so point the export at the same CFR-normalized files if you transcode (or tell Resolve project fps = 30); audio channel/track routing from OBS multi-track is not preserved, expect to re-pick the track; rendered fades and the overlay position are not exported, Resolve must redo them. Add one Vitest that validates the XML against well-formedness and checks rational alignment.

## 6. Where state lives

**Recommendation: plain JSON files, no database.** One user, one Episode at a time, a few hundred words per minute, git-friendly diffs for the small files. SQLite (better-sqlite3 13.2.0, or Node's built-in sqlite) buys nothing until you query across Episodes (INFERENCE).

Layout:

```
repo (public, committed)
  episodes/NN/episode.json     # metadata, status, links, checklist, chapters (titles+rules), cut summary
  episodes/NN/script.md  runofshow.md  narration.md   # LLM-drafted, parent-reviewed
  episodes/NN/cut.json         # kept ranges as {recordingId, startMs, endMs}, no text
  episodes/NN/export/episode-NN.fcpxml  episode-NN.edl  # contain filenames only
  tools/control-plane/         # app + tests
local only (outside repo; CONTROL_PLANE_DATA, default ~/Movies/co-op-mode/)
  ep01/recordings/*.mp4  audio/*.wav  transcript.json  renders/*.mp4  jobs/*.json
```

- FACT (read today): the repo has **no root `.gitignore`**. Add one before any footage exists, ignoring `*.mp4 *.mkv *.mov *.wav *.m4a transcript*.json renders/ .data/`, plus a Vitest/CI check that fails if a tracked file matches (INFERENCE: cheaper than trusting memory).
- **Not in a public repo**: raw footage, extracted audio, transcripts (they contain the Co-designer's words, possibly name, school, location), whisper JSON, thumbnails with the face, the OBS password. Also keep transcript text out of GitHub issues and PR comments (those are public too).
- Cut ranges are timestamps only and safe; chapter titles are authored by the parent. `episode.json` stores no child name. Use "the Co-designer" in all committed text.
- COPPA (FACT from Federal Register summary, 2025-04-22): amended rule effective 2025-06-23, compliance date 2026-04-22; the rule treats an audio file containing a child's voice as personal information with a narrow exception (collected only to respond to the child's request, deleted right after). INFERENCE, **not legal advice**: a parent filming their own child for a family channel is a different case from an operator collecting data from children, but the safe posture is the same: minimise, keep local, delete raw audio and transcripts after publish (retention rule in the Checklist), and mark videos made-for-kids on YouTube as planned. Confirm with the parent's own judgment or counsel.
- Transcripts are derived data: regenerate from recordings, so losing them is cheap. Back up recordings (Time Machine or encrypted external) rather than the repo.

## 7. GitHub integration

- FACT: `octokit` 5.0.7 (npm) exists, `gh` is the user's standing tool. **Recommendation: `gh` CLI.** The app never holds a token; `gh` already carries the keychain login. Read: `gh api graphql -f query=...` (one call for issue + labels + linked PRs + checks), fallback `gh issue view --json`. Write: `gh issue comment`, `gh issue edit --add-label`, `gh issue create`. Always `execFile('gh', [...])` with an argument array; never interpolate into a shell string.
- **No copy of issue state**: `episode.json` stores only `{repo, number, role}` links; the board fetches live on load and on a manual refresh button; at most an in-memory 30 s cache. Show "GitHub unreachable" instead of stale data. If rate limits ever bite, add an ETag cache in memory (INFERENCE).
- Board writes go through narrow endpoints (comment, label, state) rather than a generic proxy.
- Octokit would be justified only if the app is ever hosted off this Mac or needs webhooks; neither is in v1.

## 8. Data model (TypeScript, Zod-validated on read)

```ts
type Ms = number;                      // integer milliseconds on a Recording's own clock
type EpisodeId = string;               // "01"
type Link = { repo: string; number: number; kind: "issue" | "pr"; role?: string };

interface Episode {
  id: EpisodeId; title: string; status: "planned" | "recorded" | "cut" | "rendered" | "ready" | "published";
  links: Link[];                       // tickets and PRs (GitHub canonical; no copied state)
  shots: Shot[]; recordingIds: string[];
  cutPath: string;                     // episodes/NN/cut.json
  publish: Checklist;
}
interface Shot { id: string; name: string; note?: string; planned: boolean; clipIds: string[] }  // from the run-of-show

interface Recording {                  // = Clip source file
  id: string; episodeId: EpisodeId; path: string;       // local data root, not committed
  startedAt: string; endedAt?: string;                  // ISO wall clock (sync key)
  format: "hybrid-mp4" | "mkv"; fps: number; durationMs: Ms;
  tracks: { index: number; role: "mix" | "mics" | "game"; channels: number }[];
  obsChapters: { atMs: Ms; name: string }[];
}
interface Clip { id: string; recordingId: string; startMs: Ms; endMs: Ms; shotId?: string }

interface Word { id: number; text: string; startMs: Ms; endMs: Ms; speaker: "parent" | "co-designer" | "unknown"; conf?: number }
interface Transcript { recordingId: string; engine: { name: "whisper.cpp" | "parakeet-mlx"; version: string; model: string }; words: Word[] }   // local only

interface KeptRange { recordingId: string; startMs: Ms; endMs: Ms }       // snapped to frame grid and low-energy points
interface Chapter { title: string; atWordId?: number; outMs?: Ms }        // outMs derived from the Cut
interface Cut { episodeId: EpisodeId; layout: "screen+cam-corner"; ranges: KeptRange[]; chapters: Chapter[]; version: number }

type CheckState = "todo" | "done" | "n/a";
interface Checklist {
  title: string; description: string; chapters: Chapter[]; credits: string;    // credits built from games/iron-foundry/ASSETS.md
  madeForKids: boolean;                // must be true before "ready"
  approval: { state: "held" | "approved"; by?: string; at?: string };           // upload stays manual
  items: { key: string; label: string; state: CheckState }[];
  retention: { rawDeletedAt?: string; transcriptDeletedAt?: string };
}
```
Ordering of `ranges` is the reorder: a range moved earlier in the list plays earlier. Word ids are stable (index in the original transcript) so deleting and undoing never renumbers.

## 9. Risks and open questions

1. **Camera as separate source or composited in OBS?** Decides whether the renderer needs `overlay`, a sync offset and a second input at all (see section 4). Recommend deciding now; compositing in the OBS scene removes the biggest sync risk.
2. **Word-timing accuracy vs the 50 ms goal**: unmeasured here. Run a 10-minute sample through whisper.cpp (DTW + VAD) and Parakeet, score cut-point errors by ear, and set the snap window from that.
3. **FCPXML version and import behaviour in Resolve 21.1.x** are unverified (no Resolve here). Do a 2-minute dry import before Episode 1; keep EDL as fallback.
4. **COPPA/privacy posture** is unresolved legal judgment; the technical rules above (local-only transcripts, no root `.gitignore` gap) are cheap insurance. Decide the retention period.
5. **Whisper hallucinations** on silence or game audio: mitigate with VAD and by transcribing the mic track only, never the mix.
6. **Hybrid MP4 vs MKV**: chapters only in Hybrid MP4 (FACT); crash recovery of MP4 is less certain than MKV (INFERENCE). Keep the wall-clock chapter log as a backup.
7. **Dev machine**: this Mac is an M3 Max (the brief said M3); timings may be slower on a base M3.
8. **ffmpeg CLI drift**: ffmpeg 9.0.2 dropped `-filter_complex_script`; pin the ffmpeg version in the README and add a startup self-check that runs a 1-second test graph.
9. **LLM-drafted scripts** in `episodes/NN/` are committed; ensure the prompt context never includes transcript text.
10. **Shared whisper-server memory/priority** with the Workshop PTT: a long transcription job could delay a push-to-talk reply; run PTT on a second server instance or pause batch jobs while PTT is active (INFERENCE).

## Sources (all checked 2026-12-10)

- npm registry via `npm view` (vite, typescript, vitest, hono, @hono/node-server, fastify, next, obs-websocket-js, octokit, preact, react, zod, ws, execa, tsx, better-sqlite3).
- `games/iron-foundry/package.json` and `ASSETS.md` in this repo; `node t.ts` and local ffmpeg 9.0.2 tests run today.
- whisper.cpp: `gh release list` (v1.9.6, 2026-11-23); README, `examples/cli/README.md`, `examples/cli/cli.cpp`, `examples/server/README.md`, `models/README.md` via `gh api repos/ggml-org/whisper.cpp/...`.
- parakeet-mlx: `gh api repos/senstella/parakeet-mlx` (README, `cli.py`, `pyproject.toml`); https://pypi.org/pypi/parakeet-mlx/json; https://huggingface.co/api/models/mlx-community/parakeet-tdt-0.6b-v3 (licence cc-by-4.0); https://huggingface.co/api/models/ggerganov/whisper.cpp (mit).
- PyPI JSON for mlx-whisper 0.4.3, whisperx 3.8.6, mlx-audio 0.6.10; `gh api repos/ml-explore/mlx-examples/contents/whisper/README.md`.
- obs-websocket protocol: `gh api repos/obsproject/obs-websocket/contents/docs/generated/protocol.md`; OBS releases via `gh release list --repo obsproject/obs-studio`.
- Apple SpeechAnalyzer: https://developer.apple.com/documentation/speech/speechanalyzer (page body did not load; macOS 26.0 minimum and the timing reports come from search results) and forum thread https://developer.apple.com/forums/thread/795798.
- FFmpeg docs: https://ffmpeg.org/ffmpeg-formats.html#concat-1 (inpoint/outpoint), https://ffmpeg.org/ffmpeg-filters.html#acrossfade.
- YouTube Help: https://support.google.com/youtube/answer/9884579 (chapters).
- Resolve 21: https://www.blackmagicdesign.com/support/content/readme/6aefbffe870f4ba686e61ecb83b19ec0 (updated 2026-06-03); https://www.motionmedia.com/mm-blog/davinci-resolve-21-beta-4-fcpxml-ai-updates.
- COPPA: https://www.federalregister.gov/documents/2025/04/22/2025-05904/childrens-online-privacy-protection-rule and law-firm summaries from the same search (not read in full).
