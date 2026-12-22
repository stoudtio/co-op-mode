import array
import hashlib
import json
import re
import subprocess
import sys
import wave
from pathlib import Path
from xml.etree import ElementTree as ET

from cut import chapters, duration, frame, mapped


def digest(p):
    with p.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def offline(args):
    if sys.platform == "darwin":
        return [
            "sandbox-exec",
            "-p",
            "(version 1)(allow default)(deny network*)",
            *args,
        ]
    return ["unshare", "-Urn", "--", *args]


def run(args):
    p = subprocess.run(
        args, check=False, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL
    )
    if p.returncode:
        raise ValueError(
            f"{args[0]} failed ({p.returncode}). Check local tools, permissions and media."
        )
    return p.stdout


def ff(*args):
    return ["ffmpeg", "-nostdin", "-loglevel", "error", "-y", *args]


def source(path):
    return [
        "-protocol_whitelist",
        "file",
        "-format_whitelist",
        "mov,matroska,webm,avi",
        "-i",
        str(path),
    ]


def probe(path):
    info = json.loads(
        run(
            [
                "ffprobe",
                "-v",
                "error",
                *source(path),
                "-show_streams",
                "-show_format",
                "-of",
                "json",
            ]
        )
    )
    v = next(s for s in info["streams"] if s["codec_type"] == "video")
    audio = [s["channels"] for s in info["streams"] if s["codec_type"] == "audio"]
    if not audio:
        raise ValueError("Audio required")
    return {
        "frames": round(float(v.get("duration", info["format"]["duration"])) * 30),
        "width": v["width"],
        "height": v["height"],
        "audio": audio,
    }


def graph(ranges, track):
    parts = []
    for i, (a, b) in enumerate(ranges):
        trim = f"trim=start={a / 30:.9f}:end={b / 30:.9f}"
        parts.extend(
            [
                f"[0:v:0]fps=30,{trim},setpts=PTS-STARTPTS[v{i}]",
                f"[0:a:{track}]a{trim},asetpts=PTS-STARTPTS,afade=t=in:d=0.015,afade=t=out:st={(b - a) / 30 - 0.015:.9f}:d=0.015[a{i}]",
            ]
        )
    return ";\n".join(
        parts
        + [
            "".join(f"[v{i}][a{i}]" for i in range(len(ranges)))
            + f"concat=n={len(ranges)}:v=1:a=1[v][a]"
        ]
    )


def render(src, out, ranges, track, progress, hardware=False):
    if not ranges:
        raise ValueError("Empty cut")
    script = out.with_suffix(".graph")
    script.write_text(graph(ranges, track))
    codec = (
        ["h264_videotoolbox", "-b:v", "5M"] if hardware else ["libx264", "-crf", "18"]
    )
    try:
        with subprocess.Popen(
            ff(
                *source(src),
                "-/filter_complex",
                str(script),
                "-map",
                "[v]",
                "-map",
                "[a]",
                "-map_metadata",
                "-1",
                "-map_chapters",
                "-1",
                "-pix_fmt",
                "yuv420p",
                "-c:v",
                *codec,
                "-c:a",
                "aac",
                "-progress",
                "pipe:1",
                str(out),
            ),
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            text=True,
        ) as p:
            for line in p.stdout:
                if line.startswith("out_time_us=") and line[12:].strip().isdigit():
                    progress(
                        f"Rendering {min(100, int(line[12:]) * 30 // (10000 * duration(ranges)))}%"
                    )
            if p.wait():
                raise ValueError(
                    "Render failed. Check codecs and ffmpeg -/filter_complex support."
                )
    finally:
        script.unlink(missing_ok=True)


def check(root):
    import tempfile

    with tempfile.TemporaryDirectory(dir=root) as tmp:
        p = Path(tmp) / "check.mp4"
        run(
            ff(
                "-f",
                "lavfi",
                "-i",
                "color=size=320x240:rate=30",
                "-f",
                "lavfi",
                "-i",
                "sine",
                "-t",
                "1",
                str(p),
            )
        )
        for hw in (True, False):
            try:
                out = p.with_name("test.mp4")
                render(p, out, [[0, 15], [15, 30]], 0, lambda _: None, hw)
                if probe(out)["frames"] == 30:
                    return hw
            except ValueError:
                if not hw:
                    raise
    raise ValueError("Self-check duration mismatch")


def extract(src, folder, mics):
    if len(mics) == 2:
        mix = [
            "-filter_complex",
            f"[0:a:{mics[0]}]pan=mono|c0=c0[l];[0:a:{mics[1]}]pan=mono|c0=c0[r];[l][r]join=inputs=2:channel_layout=stereo[out]",
            "-map",
            "[out]",
        ]
    else:
        mix = ["-map", f"0:a:{mics[0]}"]
    stereo = folder / "channels.wav"
    run(
        ff(
            *source(src),
            *mix,
            "-ar",
            "16000",
            "-ac",
            "2",
            "-c:a",
            "pcm_s16le",
            str(stereo),
        )
    )
    run(ff("-i", str(stereo), "-ac", "1", "-ar", "16000", str(folder / "mic.wav")))


def attribute(path, segments, window, solo):
    result = []
    with wave.open(str(path)) as audio:

        def energy(a, b):
            audio.setpos(min(audio.getnframes(), max(0, a * 16)))
            samples = array.array("h", audio.readframes(max(1, b - a) * 16))
            return tuple(sum(x * x for x in samples[i::2]) for i in range(2))

        def snap(t):
            return min(
                range(max(0, t - window), t + window + 1, 5),
                key=lambda x: (sum(energy(max(0, x - 3), x + 3)), abs(t - x)),
            )

        last = 0
        for s in segments:
            text = s["text"].strip()
            if not text or re.fullmatch(r"\[.*\]", text):
                continue
            a, b = s["offsets"]["from"], s["offsets"]["to"]
            l, r = energy(a, b)
            start = max(last, frame(snap(a)))
            last = max(start + 1, frame(snap(b)))
            result.append(
                {
                    "a": start,
                    "b": last,
                    "text": text,
                    "speaker": "A"
                    if solo or l > r * 1.4
                    else "B"
                    if r > l * 1.4
                    else "?",
                }
            )
    return result


def transcribe(folder, state, progress):
    cfg = json.loads((folder.parent / "whisper.json").read_text())
    if cfg["version"] != "1.9.6":
        raise ValueError("Expected whisper.cpp 1.9.6 pins")
    for key in ["cli", "large-v3-turbo", "vad"]:
        if digest(Path(cfg[key])) != cfg[key + "Sha256"]:
            raise ValueError(f"Pin mismatch for {key}")
    progress("Separating microphones")
    try:
        extract(folder / state["filename"], folder, state["mics"])
        progress("Running isolated whisper.cpp 1.9.6")
        run(
            offline(
                [
                    cfg["cli"],
                    "-m",
                    cfg["large-v3-turbo"],
                    "-f",
                    str(folder / "mic.wav"),
                    "-ojf",
                    "-ml",
                    "1",
                    "-sow",
                    "--vad",
                    "-vm",
                    cfg["vad"],
                    "-of",
                    str(folder / "speech"),
                ]
            )
        )
        progress("Matching speakers and quiet points")
        segments = json.loads((folder / "speech.json").read_text())["transcription"]
        return attribute(
            folder / "channels.wav", segments, cfg.get("snapMs", 50), state["solo"]
        )
    finally:
        for name in ("speech.json", "mic.wav", "channels.wav"):
            (folder / name).unlink(missing_ok=True)


def clock(f):
    return f"{f // 108000:02}:{f // 1800 % 60:02}:{f // 30 % 60:02}"


def tc(f):
    return clock(f) + f":{f % 30:02}"


def stamp(f):
    return clock(f) + f",{round(f % 30 * 1000 / 30):03}"


def exports(folder, state, words):
    cut = state["cut"]
    ranges = cut["ranges"]
    total = duration(ranges)
    root = ET.Element("fcpxml", version="1.10")
    add = ET.SubElement
    res = add(root, "resources")
    add(
        res,
        "format",
        id="r1",
        frameDuration="1/30s",
        width=str(state["width"]),
        height=str(state["height"]),
    )
    asset = add(
        res,
        "asset",
        id="r2",
        name="SOURCE",
        start="0s",
        duration=f"{state['frames']}/30s",
        hasVideo="1",
        hasAudio="1",
        format="r1",
    )
    add(
        asset,
        "media-rep",
        kind="original-media",
        src=(folder / state["filename"]).as_uri(),
    )
    project = add(
        add(add(root, "library"), "event", name="Studio"), "project", name=cut["title"]
    )
    spine = add(
        add(
            project,
            "sequence",
            format="r1",
            duration=f"{total}/30s",
            tcStart="0s",
            tcFormat="NDF",
        ),
        "spine",
    )
    edl = ["TITLE: STUDIO", "FCM: NON-DROP FRAME", ""]
    pos = 0
    for i, (a, b) in enumerate(ranges, 1):
        clip = add(
            spine,
            "asset-clip",
            ref="r2",
            offset=f"{pos}/30s",
            start=f"{a}/30s",
            duration=f"{b - a}/30s",
            name="SOURCE",
        )
        for c in chapters(cut):
            if a <= c["a"] < b:
                add(
                    clip,
                    "chapter-marker",
                    start=f"{c['a']}/30s",
                    duration="1/30s",
                    value=c["text"],
                )
        edl.append(
            f"{i:03}  SOURCE   V     C        {tc(a)} {tc(b)} {tc(pos)} {tc(pos + b - a)}"
        )
        pos += b - a
    (folder / "cut.fcpxml").write_bytes(
        b'<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE fcpxml>\n'
        + ET.tostring(root, encoding="utf-8")
    )
    (folder / "cut.edl").write_text("\n".join(edl) + "\n")
    captions = [
        f"{i}\n{stamp(w['at'])} --> {stamp(w['until'])}\n{w['text']}\n"
        for i, w in enumerate(mapped(ranges, words), 1)
    ]
    (folder / "captions.srt").write_text("\n".join(captions))
