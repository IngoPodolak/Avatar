"""Fehlalarme messen: echte deutsche und englische Sprache, die in keinem Training vorkam."""
import sys, os, itertools
import numpy as np
import datasets
import onnxruntime as ort
from openwakeword.utils import AudioFeatures

HOURS = 8
F, out, secs = AudioFeatures(device="cpu"), [], 0
rows = datasets.load_dataset("facebook/multilingual_librispeech", "german", split="test", streaming=True).cast_column("audio", datasets.Audio(sampling_rate=16000))
for row in rows:
    a = np.clip(row["audio"]["array"], -1, 1)
    out.append(F._get_embeddings((a / max(1e-3, np.abs(a).max()) * 0.4 * 32767).astype(np.int16)).astype(np.float32).reshape(-1, 96))
    secs += len(a) / 16000
    if secs > HOURS * 3600:
        break
sets = {"Deutsch": np.vstack(out), "Englisch": np.load("validation_set_features.npy").astype(np.float32)}


def alarms(y, t, n):
    # n Treffer hintereinander nötig; danach 2 Sekunden Pause
    count = run = 0
    rest = -1
    for i, v in enumerate(y >= t):
        run = run + 1 if v else 0
        if run >= n and i > rest:
            count, rest = count + 1, i + 25
    return count


for m in sys.argv[1:]:
    s = ort.InferenceSession(m)
    k = s.get_inputs()[0].name
    for lang, x in sets.items():
        y = np.array([s.run(None, {k: x[None, i : i + 16]})[0].ravel()[0] for i in range(len(x) - 16)])
        h = len(x) * 0.08 / 3600
        for n, t in itertools.product((1, 2, 3, 4), (0.5, 0.75, 0.9)):
            print(f"ERGEBNIS {os.path.basename(m)} {lang} {h:.1f}h  {n}x ab {t}: {alarms(y, t, n) / h:.2f}/h", flush=True)
