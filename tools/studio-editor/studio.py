import datetime as dt
import json
import os
import shutil
import threading
import uuid
from pathlib import Path

import cut
import media

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
LEDGER = REPO / "games/iron-foundry/ASSETS.md"
ROOT = (
    Path(os.getenv("STUDIO_ROOT", "~/Library/Application Support/Studio Editor"))
    .expanduser()
    .resolve()
)
LOCK = threading.Lock()
STATUS = "Ready"
HW = False
ROLES = ["Co-designer", "Jason"]
FILES = ["final.mp4", "cut.fcpxml", "cut.edl", "captions.srt", "package.json"] + [
    f"{k}{i}.{ext}"
    for i in range(3)
    for k, ext in [("short", "mp4"), ("layout", "jpg")]
]


def progress(msg):
    global STATUS
    STATUS = msg


def today():
    return dt.date.today()


def external(p):
    p = Path(p).expanduser().resolve()
    if p.is_relative_to(REPO) or any((d / ".git").exists() for d in (p, *p.parents)):
        raise ValueError("Choose a private path outside Git")
    return p


def folder(n):
    if type(n) != int or n not in (0, 1):
        raise ValueError("Choose Episode 0 or 1")
    return ROOT / str(n)


def save(path, obj):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False, indent=2))
    tmp.replace(path)


def read(path):
    return json.loads(path.read_text())


def load(n):
    p = folder(n) / "cut.json"
    return read(p) if p.exists() else None


def words(n):
    path = folder(n) / "words.json"
    return read(path) if path.exists() else []


def credits():
    return [
        x
        for x in LEDGER.read_text().splitlines()
        if x.startswith("| ") and not x.startswith("| Path")
    ]


def ingest(n, path):
    manifest = external(path)
    spec = read(manifest)
    if "episode" in spec and spec["episode"] != n:
        raise ValueError("Select the matching episode before import")
    session = spec["sessionId"]
    if not session or not isinstance(session, str):
        raise ValueError("Session ID required")
    src = external(manifest.parent / spec["media"])
    if not src.is_file() or src.suffix.lower() not in (".mkv", ".mov", ".mp4"):
        raise ValueError("Choose MKV, MOV or MP4")
    path = folder(n)
    path.mkdir(mode=0o700, exist_ok=True)
    target = path / ("source" + src.suffix.lower())
    if target == src:
        raise ValueError("Choose a recording outside this episode folder")
    progress("Copying private media")
    shutil.copyfile(src, target)
    info = media.probe(target)
    mics = spec.get("mics", [0])
    track = spec.get("mix", 0)
    if len(mics) not in (1, 2) or any(
        type(i) != int or not 0 <= i < len(info["audio"]) for i in [*mics, track]
    ):
        raise ValueError("Check mic and mix stream indexes")
    events = []
    ids = set()
    for event in spec.get("events", []):
        ms = event["atMs"] - spec.get("mediaStartMs", 0)
        if event["sessionId"] != session or event["eventId"] in ids:
            raise ValueError("Mismatched or duplicate event")
        ids.add(event["eventId"])
        if 0 <= cut.frame(ms) < info["frames"]:
            events.append(
                {
                    "a": cut.frame(ms),
                    "b": cut.frame(ms) + 1,
                    "kind": event["kind"],
                    "eventId": event["eventId"],
                }
            )
    state = dict(
        **info,
        filename=target.name,
        sessionId=session,
        episode=n,
        events=sorted(events, key=lambda e: e["a"]),
        mix=track,
        mics=mics,
        solo=spec.get("solo", False),
        sourceHash=media.digest(target),
        veto=[],
        undo=[],
        redo=[],
        published=None,
        deleted=False,
        done=False,
        notes=[],
    )
    state["cut"] = cut.draft(state, [{"a": 0, "b": state["frames"]}])
    return state


def validate_package(c):
    length = cut.duration(c["ranges"])
    for key in ("title", "description", "music"):
        if not isinstance(c[key], str):
            raise TypeError("Invalid text")
    if not isinstance(c["assets"], list):
        raise TypeError("Provide a list of public asset files")
    for asset in c["assets"]:
        if not external(asset).is_file():
            raise ValueError("Missing public asset")
    if len(c["thumbs"]) > 3 or len(c["shorts"]) > 3:
        raise ValueError("Choose at most three candidates")
    for at in c["thumbs"]:
        if type(at) != int or not 0 <= at < length:
            raise ValueError("Invalid approved thumbnail frame")
    for a, b in c["shorts"]:
        if not type(a) == type(b) == int or not 0 <= a < b <= length or b - a > 1800:
            raise ValueError("Shorts require 1–1800 kept frames")


def invalidate(s):
    s.update(revision=uuid.uuid4().hex, reviews={}, artifacts={}, change=False)
    for f in FILES + ["preview.mp4"]:
        (folder(s["episode"]) / f).unlink(missing_ok=True)


def hashes(s):
    path = folder(s["episode"])
    c = s["cut"]
    names = (
        FILES[:5]
        + [f"short{i}.mp4" for i in range(len(c["shorts"]))]
        + [f"layout{i}.jpg" for i in range(len(c["thumbs"]))]
    )
    result = {f: media.digest(path / f) for f in names}
    result["ledger"] = media.digest(LEDGER)
    result["public"] = [media.digest(external(p)) for p in c["assets"]]
    return result


def approved(s):
    return bool(
        s
        and s["artifacts"]
        and all(s["reviews"].get(k) == s["revision"] for k in ROLES)
        and not s["change"]
    )


def verify(s):
    if media.digest(folder(s["episode"]) / s["filename"]) != s["sourceHash"]:
        raise ValueError("Source changed")
    if not s["artifacts"] or hashes(s) != s["artifacts"]:
        raise ValueError("Delivery changed or missing. Render and review again.")
    package = read(folder(s["episode"]) / "package.json")
    if package["cut"] != s["cut"] or package["revision"] != s["revision"]:
        raise ValueError("Delivery changed or missing. Render and review again.")


def deliver(s, w):
    path = folder(s["episode"])
    c = s["cut"]
    validate_package(c)
    media.render(
        path / s["filename"], path / "final.mp4", c["ranges"], s["mix"], progress
    )
    media.exports(path, s, w)
    package = {
        "cut": c,
        "revision": s["revision"],
        "credits": credits() + [c["music"]],
        "chapters": [
            {"time": media.clock(m["at"]), "title": m["text"]} for m in cut.chapters(c)
        ],
        "source": s["sourceHash"],
    }
    save(path / "package.json", package)
    for i, (a, b) in enumerate(c["shorts"]):
        progress(f"Rendering Short {i + 1}")
        media.render(path / "final.mp4", path / f"short{i}.mp4", [[a, b]], 0, progress)
    for i, at in enumerate(c["thumbs"]):
        filters = [
            "scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2",
            "scale=960:540,pad=1280:720:0:90:color=0x122438",
            "scale=1024:576,pad=1280:720:256:144:color=0x52372e",
        ]
        media.run(
            media.ff(
                "-ss",
                str(at / 30),
                "-i",
                str(path / "final.mp4"),
                "-vf",
                filters[i],
                "-frames:v",
                "1",
                str(path / f"layout{i}.jpg"),
            )
        )
    s["artifacts"] = hashes(s)


def overdue(s):
    return bool(
        s["published"]
        and not s["deleted"]
        and today() >= dt.date.fromisoformat(s["due"])
    )


def purge(s):
    path = folder(s["episode"])
    for name in [
        "words.json",
        "captions.srt",
        "channels.wav",
        "mic.wav",
        "speech.json",
        "words.tmp",
    ]:
        (path / name).unlink(missing_ok=True)
    s.update(deleted=True, undo=[], redo=[], notes=[])


def sweep():
    for n in (0, 1):
        s = load(n)
        if s and overdue(s):
            purge(s)
            s["version"] = uuid.uuid4().hex
            save(folder(n) / "cut.json", s)


def checklist(s):
    c = s["cut"]
    issues = cut.errors([m["at"] for m in cut.chapters(c)], cut.duration(c["ranges"]))
    if not all(c[k].strip() for k in ("title", "description", "music")):
        issues.append("Complete title, description and music credit.")
    if c["kids"] is not True or c["privacy"] is not True:
        issues.append("Confirm made for kids and privacy review.")
    if not s["artifacts"]:
        issues.append("Render the final package.")
    if s["change"]:
        issues.append("Revise the requested change.")
    return issues


def act(n, d):
    s = load(n)
    path = folder(n)
    op = d["op"]
    if op == "import":
        if s:
            raise ValueError("Episode already exists in this library")
        s = ingest(n, d["path"])
        invalidate(s)
    else:
        if not s or d["revision"] != s["revision"] or d["version"] != s["version"]:
            raise ValueError("Stale view. Reload first.")
        if s["published"]:
            if op == "purge":
                purge(s)
            elif op == "done" and not overdue(s):
                s["done"] = True
            else:
                raise ValueError("Published package locked or retention overdue")
        elif op in ("keep", "publish", "check"):
            if checklist(s):
                raise ValueError("Complete the checklist first")
            verify(s)
            if op == "keep":
                if d["role"] not in ROLES:
                    raise ValueError("Invalid reviewer")
                s["reviews"][d["role"]] = s["revision"]
            else:
                if not approved(s):
                    raise ValueError("Both approvals required")
                if n == 0:
                    other = load(1)
                    if not approved(other):
                        raise ValueError("Episode 1 must be filmed and approved first")
                    if not other["published"]:
                        verify(other)
                    s["episode1Revision"] = other["revision"]
                elif n == 1 and not (load(0) or {}).get("published"):
                    raise ValueError("Publish Episode 0 first")
                if op == "check":
                    return
                s.update(
                    published=str(today()), due=str(today() + dt.timedelta(days=30))
                )
        elif op == "change":
            if not d["note"].strip():
                raise ValueError("Describe the change")
            s["notes"].append(d["note"])
            s.update(change=True, reviews={})
        elif op == "veto":
            a, b = d["interval"]
            ranges = s["cut"]["ranges"]
            cut.validate([[a, b]], cut.duration(ranges), [])
            pos = 0
            for start, end in ranges:
                x, y = max(a - pos, 0), min(b - pos, end - start)
                if x < y:
                    cut.edit(s, op, {"a": start + x, "b": start + y}, [])
                pos += end - start
            s["cut"]["assets"] = []
            invalidate(s)
        elif op in ("render", "preview", "transcribe"):
            if media.digest(path / s["filename"]) != s["sourceHash"]:
                raise ValueError("Source changed")
            if op == "render":
                if s["change"]:
                    raise ValueError("Revise before re-rendering")
                invalidate(s)
                s["version"] = uuid.uuid4().hex
                save(path / "cut.json", s)
                deliver(s, words(n))
            elif op == "preview":
                ranges = s["cut"]["ranges"]
                if "index" in d:
                    ranges = [ranges[int(d["index"])]]
                media.render(
                    path / s["filename"],
                    path / "preview.mp4",
                    ranges,
                    s["mix"],
                    progress,
                    HW,
                )
                return
            else:
                transcript = media.transcribe(path, s, progress)
                if not transcript:
                    raise ValueError("No words detected")
                pending = s["change"]
                invalidate(s)
                s["change"] = pending
                s["cut"]["privacy"] = False
                save(path / "words.json", transcript)
                s.update(undo=[], redo=[], transcribed=True)
        else:
            before = s["cut"]
            cut.edit(s, op, d, words(n))
            validate_package(s["cut"])
            if before == s["cut"]:
                raise ValueError("No changes to save")
            invalidate(s)
    s["version"] = uuid.uuid4().hex
    save(path / "cut.json", s)


def view(n):
    s = load(n)
    if not s:
        return {}
    c = s["cut"]
    w = list(cut.mapped(c["ranges"], words(n)))
    return dict(
        {k: v for k, v in s.items() if k not in ("undo", "redo")},
        words=w,
        flags=cut.flags(w),
        chapters=cut.chapters(c),
        highlights=list(cut.mapped(c["ranges"], s["events"])),
        issues=checklist(s),
        overdue=overdue(s),
        credits=credits(),
        hardware=HW,
        library=str(folder(n)),
        episode1Approved=approved(load(1)),
    )
