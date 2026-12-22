"""Install the pinned VAD model and prepare local whisper.cpp settings outside Git."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import urllib.request

os.umask(0o077)
home = Path.home() / "Library/Application Support"
directory = home / "Co-op Mode/models"
root = Path(os.environ.get("STUDIO_ROOT", home / "Studio Editor")).expanduser().resolve()
if any((p / ".git").exists() for p in (root, *root.parents)):
    raise SystemExit("Keep the editor library outside Git.")
cli = Path(shutil.which("whisper-cli") or "").resolve()
if not cli.is_file() or "version: 1.9.6" not in subprocess.check_output(
    [cli, "--version"], stderr=subprocess.STDOUT, text=True
):
    raise SystemExit("Install whisper.cpp 1.9.6 first.")

def sha(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()

model = directory / "ggml-large-v3-turbo.bin"
if not model.exists() or sha(model) != "1fc70f774d38eb169993ac391eea357ef47c88757ef72ee5943879b7e8e2bc69":
    raise SystemExit("Run tools/first-spark/install-model.sh before setup.")
vad = directory / "ggml-silero-v6.2.0.bin"
expected = "2aa269b785eeb53a82983a20501ddf7c1d9c48e33ab63a41391ac6c9f7fb6987"
if not vad.exists():
    revision = "9ffd54a1e1ee413ddf265af9913beaf518d1639b"
    url = f"https://huggingface.co/ggml-org/whisper-vad/resolve/{revision}/{vad.name}"
    with tempfile.NamedTemporaryFile(dir=directory) as temp, urllib.request.urlopen(url,timeout=60) as response:
        shutil.copyfileobj(response,temp)
        temp.flush()
        if sha(Path(temp.name)) != expected:
            raise SystemExit("Bad VAD model checksum.")
        os.link(temp.name,vad)
if sha(vad) != expected:
    raise SystemExit("Unexpected VAD model.")
config = {"version":"1.9.6", "snapMs":50}
for name, path in (("cli",cli),("large-v3-turbo",model),("vad",vad)):
    config[name] = str(path)
    config[name+"Sha256"] = sha(path)
root.mkdir(mode=0o700,parents=True,exist_ok=True)
target = root / "whisper.json"
if target.exists():
    if json.loads(target.read_text()) != config:
        raise SystemExit("An existing editor configuration differs. Left unchanged.")
else:
    with target.open("x") as f:
        json.dump(config,f,indent=2)
print("Editor transcription configured. Verified Whisper version and model checksums.")
