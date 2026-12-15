"""Measure frame-grid error on ten minutes of synthetic, alternating mic pulses."""

import array
import random
import statistics
import tempfile
import wave
from pathlib import Path

from media import attribute


def measure():
    rng = random.Random(41)
    with tempfile.TemporaryDirectory() as root:
        wav = Path(root) / "pulses.wav"
        segments = []
        with wave.open(str(wav), "wb") as out:
            out.setparams((2, 2, 16000, 0, "NONE", ""))
            for i in range(600):
                samples = array.array("h", [0]) * 32000
                samples[6400 + i % 2 : 25600 : 2] = array.array("h", [5000]) * 9600
                out.writeframes(samples.tobytes())
                segments.append(
                    {
                        "text": "pulse",
                        "offsets": {
                            "from": 1000 * i + 200 + rng.randrange(0, 46, 5),
                            "to": 1000 * i + 800 - rng.randrange(0, 46, 5),
                        },
                    }
                )
        for window in (0, 20, 40, 50, 60):
            words = attribute(wav, segments, window, False)
            errors = [
                abs(w[k] * 1000 / 30 - i * 1000 - ref)
                for i, w in enumerate(words)
                for k, ref in [("a", 200), ("b", 800)]
            ]
            yield (
                window,
                statistics.mean(errors),
                statistics.quantiles(errors, n=100)[94],
            )


if __name__ == "__main__":
    for window, mean, p95 in measure():
        print(f"{window} ms window: mean {mean:.2f} ms, p95 {p95:.2f} ms")
