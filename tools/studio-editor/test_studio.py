import tempfile
import unittest
import wave
from pathlib import Path
from unittest.mock import patch
from xml.etree import ElementTree as ET

import cut
import media
import studio as s


def fixture(root):
    src = root / "fixture.mp4"
    media.run(
        media.ff(
            "-f",
            "lavfi",
            "-i",
            "testsrc2=size=320x180:rate=30",
            "-f",
            "lavfi",
            "-i",
            r"aevalsrc=sin(440*2*PI*t)*lt(t\,15)|sin(880*2*PI*t)*gte(t\,15):s=16000",
            "-t",
            "36",
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-c:a",
            "aac",
            str(src),
        )
    )
    manifest = root / "session.json"
    s.save(
        manifest,
        {
            "media": src.name,
            "sessionId": "demo",
            "mediaStartMs": 1000,
            "events": [
                {"eventId": str(i), "sessionId": "demo", "kind": k, "atMs": i + 1000}
                for i, k in [(0, "Intro"), (12000, "Build"), (24000, "Undo")]
            ],
        },
    )
    return manifest


class Test(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.root = Path(cls.tmp.name)
        cls.manifest = fixture(cls.root)
        cls.hw = media.check(cls.root)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def setUp(self):
        lib = tempfile.TemporaryDirectory(dir=self.root)
        self.addCleanup(lib.cleanup)
        ctx = patch.object(s, "ROOT", Path(lib.name))
        ctx.start()
        self.addCleanup(ctx.stop)
        self.act("import", path=str(self.manifest))

    def act(self, op, n=0, **kw):
        state = s.load(n) or {}
        s.act(
            n,
            dict(
                op=op,
                revision=state.get("revision"),
                version=state.get("version"),
                **kw,
            ),
        )
        return s.load(n)

    def test_trimmed_word_and_chapter(self):
        s.save(
            s.folder(0) / "words.json",
            [{"a": 10, "b": 25, "speaker": "A", "text": "hello"}],
        )
        self.act("timeline", ranges=[[15, 200]])
        word = s.view(0)["words"][0]
        self.assertEqual((word["a"], word["b"], word["at"]), (15, 25, 0))
        self.act("chapter", a=15, text="Start")
        self.assertEqual(s.view(0)["chapters"][0]["at"], 0)
        self.act("delete", a=15, b=25)
        self.assertFalse(s.view(0)["words"])
        with self.assertRaises(ValueError):
            self.act("chapter", a=15, text="Gone")

    def test_chapters(self):
        self.assertEqual(cut.errors([0, 300, 600], 900), [])
        for arr in ([1, 301, 601], [0, 300], [0, 299, 600], [0, 301, 601]):
            self.assertTrue(cut.errors(arr, 900))

    def test_audio(self):
        media.extract(s.folder(0) / "source.mp4", self.root, [0])
        with wave.open(str(self.root / "mic.wav")) as w:
            self.assertEqual((w.getnchannels(), w.getframerate()), (1, 16000))
        segments = [
            {"text": "hello", "offsets": {"from": i, "to": i + 1000}}
            for i in (1000, 19000)
        ]
        for solo, expected in [(True, ["A", "A"]), (False, ["A", "B"])]:
            words = media.attribute(self.root / "channels.wav", segments, 40, solo)
            self.assertEqual([x["speaker"] for x in words], expected)
        with self.assertRaises(FileNotFoundError):
            self.act("transcribe")
        self.assertFalse((s.folder(0) / "words.json").exists())

    def test_isolated_transcription_contract(self):
        # A deterministic CLI double exercises isolation, pins and cleanup.
        cli = s.ROOT / "fixture-cli"
        cli.write_text("""#!/bin/sh
while [ "$1" != "-of" ]; do
    [ "$#" -gt 0 ] || exit 1
    shift
done
echo '{"transcription":[{"text":"hello","offsets":{"from":1000,"to":1500}},{"text":"world","offsets":{"from":19000,"to":19500}}]}' > "$2.json"
""")
        cli.chmod(0o700)
        config = {"version": "1.9.6"}
        for key in ("cli", "large-v3-turbo", "vad"):
            config[key] = str(cli)
            config[key + "Sha256"] = media.digest(cli)
        s.save(s.ROOT / "whisper.json", config)
        self.act("transcribe")
        self.assertEqual([w["speaker"] for w in s.words(0)], ["A", "B"])
        self.assertFalse(list(s.folder(0).glob("*.wav")))
        self.assertFalse((s.folder(0) / "speech.json").exists())
        cli.write_text("changed")
        with self.assertRaisesRegex(ValueError, "Pin mismatch"):
            self.act("transcribe")

    def test_history(self):
        s.save(
            s.folder(0) / "words.json",
            [
                {"a": 1, "b": 10, "text": "school", "speaker": "A"},
                {"a": 12, "b": 20, "text": "ok", "speaker": "B"},
            ],
        )
        before = s.load(0)
        self.assertEqual(s.view(0)["flags"][0], 1)
        moved = self.act("move", a=12, b=20, before=1)
        self.assertEqual(s.view(0)["words"][0]["text"], "ok")
        self.assertEqual(self.act("undo")["cut"], before["cut"])
        self.assertEqual(self.act("redo")["cut"], moved["cut"])
        self.act("delete", a=1, b=10)
        self.assertEqual(len(s.view(0)["words"]), 1)
        self.act("timeline", ranges=[[100, 200], [0, 100]])
        self.act("preview", index=0)
        self.assertEqual(media.probe(s.folder(0) / "preview.mp4")["frames"], 100)
        self.assertEqual(
            self.act("veto", interval=[80, 120])["veto"], [[0, 20], [180, 200]]
        )
        for op in ["undo", "redo", "timeline"]:
            with self.assertRaises(ValueError):
                self.act(op, ranges=[[0, 200]])
        self.act("draft")
        cut.validate(s.load(0)["cut"]["ranges"], 1080, [[0, 20], [180, 200]])
        self.assertEqual(media.digest(self.root / "fixture.mp4"), before["sourceHash"])

    def test_release(self):
        asset = self.root / "cover"
        asset.write_text("v1")
        for n in [0, 1]:
            if n:
                self.act("import", 1, path=str(self.manifest))
            self.act("timeline", n, ranges=[[0, 1079]])
            self.act(
                "package",
                n,
                privacy=True,
                kids=True,
                music="Synthetic tones",
                thumbs=[0, 300, 600],
                shorts=[[0, 60], [300, 360], [600, 660]],
                assets=[str(asset)],
            )
            p = s.folder(n)
            s.save(
                p / "words.json", [{"a": 12, "b": 20, "text": "hello", "speaker": "A"}]
            )
            self.act("render", n)
            self.assertEqual(media.probe(p / "final.mp4")["frames"], 1079)
            self.assertEqual(
                [
                    m.get("start")
                    for m in ET.parse(p / "cut.fcpxml").iter("chapter-marker")
                ],
                ["0/30s", "360/30s", "720/30s"],
            )
            self.assertIn("00:00:35:29", (p / "cut.edl").read_text())
            self.assertIn("00:00:00,400", (p / "captions.srt").read_text())
            self.act("keep", n, role="Jason")
            with self.assertRaises(ValueError):
                self.act("publish", n)
            self.act("keep", n, role="Co-designer")
            if not n:
                with self.assertRaisesRegex(ValueError, "Episode 1"):
                    self.act("publish")
                asset.write_text("changed")
                with self.assertRaisesRegex(ValueError, "Delivery"):
                    self.act("publish")
                asset.write_text("v1")
        with self.assertRaisesRegex(ValueError, "Episode 0"):
            self.act("publish", 1)
        self.assertFalse(self.act("check")["published"])
        self.act("publish")
        with self.assertRaises(ValueError):
            self.act("undo")
        with patch.object(s, "today", return_value=s.today() + s.dt.timedelta(days=30)):
            self.assertTrue(s.view(0)["overdue"])
            with self.assertRaises(ValueError):
                self.act("done")
            s.sweep()
            self.assertTrue(self.act("done")["deleted"])
            for f in ("words.json", "captions.srt"):
                self.assertFalse((s.folder(0) / f).exists())
            for f in ("source.mp4", "final.mp4"):
                self.assertTrue((s.folder(0) / f).exists())
        self.assertFalse(self.act("change", 1, note="trim")["reviews"])
        with self.assertRaises(ValueError):
            self.act("render", 1)
        self.assertFalse(self.act("veto", 1, interval=[1, 10])["artifacts"])

    def test_guards(self):
        with self.assertRaises(ValueError):
            s.external(s.HERE / "private")
        with self.assertRaises(ValueError):
            s.act(0, {"op": "undo", "revision": "old", "version": "stale"})
        with self.assertRaises(ValueError):
            self.act("timeline", ranges=[[0, 2], [1, 3]])
        with self.assertRaises(ValueError):
            self.act("import", path=str(self.manifest))


if __name__ == "__main__":
    unittest.main()
