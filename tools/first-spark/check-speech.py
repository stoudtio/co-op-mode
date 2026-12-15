"""Exercise real offline transcription on a temporary computer-voiced clip."""
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "studio-editor"))
import studio
import media

with tempfile.TemporaryDirectory(prefix="studio-speech-") as tmp:
    root = Path(tmp)
    shutil.copyfile(studio.ROOT / "whisper.json", root / "whisper.json")
    studio.ROOT = root
    audio = root / "test.aiff"
    subprocess.run(["say","-o",str(audio),"Build a trampoline. Make it bounce ten times higher."],check=True)
    media.run(media.ff("-f","lavfi","-i","color=c=navy:s=320x180:r=30:d=8",
                       "-i",str(audio),"-af","adelay=500:all=1,apad","-t","8",
                       "-c:v","libx264","-c:a","aac",str(root / "test.mp4")))
    manifest = root / "session.json"
    studio.save(manifest,{"media":"test.mp4","sessionId":"fixture","solo":True,
                          "events":[{"eventId":"one","sessionId":"fixture","atMs":1800,"kind":"build"}]})
    studio.act(0,dict(op="import",path=str(manifest)))
    s=studio.load(0)
    studio.act(0,dict(op="transcribe",revision=s["revision"],version=s["version"]))
    words=studio.words(0)
    assert "trampoline" in " ".join(w["text"] for w in words).lower(), "Speech fixture not recognized"
    assert all(w["speaker"]=="A" for w in words)
    assert not list(studio.folder(0).glob("*.wav"))
    print(f"Synthetic media through local editor transcription passed ({len(words)} word timings).")
