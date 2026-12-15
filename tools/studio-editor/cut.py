"""Half-open source frame intervals. All displays and deliveries use this mapping."""

import re

FPS = 30


def frame(ms):
    return round(ms * FPS / 1000)


def duration(ranges):
    return sum(b - a for a, b in ranges)


def subtract(ranges, start, end):
    out = []
    for a, b in ranges:
        if a >= end or b <= start:
            out.append([a, b])
        else:
            if a < start:
                out.append([a, start])
            if b > end:
                out.append([end, b])
    return out


def merge(ranges):
    result = []
    for a, b in sorted(ranges):
        if result and a <= result[-1][1]:
            result[-1][1] = max(result[-1][1], b)
        else:
            result.append([a, b])
    return result


def validate(ranges, total, veto):
    if not isinstance(ranges, list) or len(ranges) > 2000:
        raise ValueError("Invalid range count")
    last = 0
    for a, b in sorted(ranges):
        if not (type(a) == type(b) == int and last <= a < b <= total):
            raise ValueError("Use non-overlapping source frames within the recording")
        if subtract(veto, a, b) != veto:
            raise ValueError("Vetoed footage cannot return")
        last = b


def mapped(ranges, items):
    offset = 0
    for a, b in ranges:
        for item in items:
            start, end = item["a"], item["b"]
            if start < b and end > a:
                yield dict(
                    item,
                    a=max(start, a),
                    b=min(end, b),
                    at=offset + max(start - a, 0),
                    until=offset + min(b, end) - a,
                )
        offset += b - a


def chapters(cut):
    return list(
        mapped(
            cut["ranges"],
            [
                {"a": int(k), "b": int(k) + 1, "text": v}
                for k, v in sorted(cut["markers"].items(), key=lambda p: int(p[0]))
            ],
        )
    )


def errors(points, length):
    result = []
    if len(points) < 3:
        result.append("Add at least three chapters.")
    if not points or points[0] != 0:
        result.append("Start at 00:00.")
    for i, (a, b) in enumerate(zip(points, points[1:] + [length])):
        if b - a < 300 or b // 30 - a // 30 < 10:
            result.append(f"Chapter {i + 1} needs 10 seconds.")
    return result


def draft(state, words):
    n = state["frames"]
    events = state["events"]
    windows = [[max(0, e["a"] - 150), min(n, e["a"] + 240)] for e in events]
    windows.extend([max(0, w["a"] - 45), min(n, w["b"] + 60)] for w in words)
    ranges = merge(windows) or [[0, n]]
    for a, b in state["veto"]:
        ranges = subtract(ranges, a, b)
    marks = {}
    last = -300
    total = duration(ranges)
    candidates = list(mapped(ranges, events))
    if ranges:
        candidates.insert(0, {"a": ranges[0][0], "at": 0, "kind": "Opening"})
    candidates = list({e["at"]: e for e in reversed(candidates)}.values())[::-1]
    for e in candidates:
        if e["at"] >= last + 300 and (not marks or total - e["at"] >= 300):
            marks[str(e["a"])] = e["kind"]
            last = e["at"]
    title = "Building the Studio" if state["episode"] == 0 else "First encounter"
    topics = list(marks.values())[1:4]
    return {
        "ranges": ranges,
        "markers": marks,
        "title": title,
        "titles": [title, "Co-op Mode • " + title, title + " behind the scenes"],
        "description": f"Episode {state['episode']} of Co-op Mode. {title}."
        + (" Highlights include " + ", ".join(topics) + "." if topics else ""),
        "music": "",
        "kids": False,
        "privacy": False,
        "assets": [],
        "thumbs": [],
        "shorts": [
            [e["at"], min(total, e["at"] + 900)]
            for e in (
                candidates[:3]
                if len(candidates) >= 3
                else [{"at": total * i // 3} for i in range(3)]
            )
            if e["at"] < total
        ],
    }


def flags(words):
    pattern = (
        r"@|\d{3}|\b(address|school|phone|password|name|email|street|live at|dot com)\b"
    )
    return [
        w["at"]
        for i, w in enumerate(words)
        if re.search(
            pattern,
            " ".join(x["text"] for x in words[max(0, i - 2) : i + 1]),
            re.IGNORECASE,
        )
    ]


def edit(state, action, data, words):
    import copy

    old = state["cut"]
    cut = copy.deepcopy(old)
    ranges = cut["ranges"]
    if action in ("undo", "redo"):
        stack = state[action]
        if not stack:
            raise ValueError("No more history")
        cut = stack.pop()
        state["redo" if action == "undo" else "undo"].append(old)
    elif action == "draft":
        cut = draft(state, words)
    elif action == "timeline":
        cut["ranges"] = data["ranges"]
    elif action == "chapter":
        key = str(int(data["a"]))
        if not any(x <= int(key) < y for x, y in ranges):
            raise ValueError("Chapter must fall on kept footage")
        label = data["text"].strip()
        if label:
            cut["markers"][key] = label
        else:
            cut["markers"].pop(key, None)
    elif action == "package":
        for key in (
            "title",
            "description",
            "music",
            "kids",
            "privacy",
            "assets",
            "thumbs",
            "shorts",
        ):
            if key in data:
                cut[key] = data[key]
    elif action in ("delete", "move", "veto"):
        a, b = data["a"], data["b"]
        validate([[a, b]], state["frames"], state["veto"])
        if not any(x <= a < b <= y for x, y in ranges):
            raise ValueError("Select a kept interval")
        cut["ranges"] = subtract(ranges, a, b)
        if action == "move":
            pos = data["before"]
            for i, (x, y) in enumerate(cut["ranges"]):
                if x <= pos < y:
                    cut["ranges"][i : i + 1] = ([[x, pos]] if x < pos else []) + [
                        [a, b],
                        [pos, y],
                    ]
                    break
            else:
                raise ValueError("Choose a different destination word")
        if action == "veto":
            state["veto"] = merge(state["veto"] + [[a, b]])
            state["undo"] = []
            state["redo"] = []
    else:
        raise ValueError("Unknown action")
    validate(cut["ranges"], state["frames"], state["veto"])
    if action not in ("undo", "redo", "veto"):
        state["undo"] = state["undo"][-49:] + [old]
        state["redo"] = []
    if action not in ("draft", "undo", "redo") and cut["ranges"] != ranges:
        cut.update(thumbs=[], shorts=[], privacy=False)
    state["cut"] = cut
