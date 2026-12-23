"""Modelle vergleichen: Wie oft wird das Wort erkannt, wie oft meldet sich das Modell in fremder Sprache?"""
import numpy as np
import onnxruntime as ort


def scores(model, x):
    s = ort.InferenceSession(model)
    n = s.get_inputs()[0].name
    return np.array([s.run(None, {n: w[None].astype(np.float32)})[0].ravel()[0] for w in x])


def alarms(y, t):
    # Treffer innerhalb von 2 Sekunden zählen als einer
    hits = np.flatnonzero(y >= t)
    return 1 + int((np.diff(hits) > 25).sum()) if len(hits) else 0


def pick(models, words, speech, limit=0.3):
    pos, x = np.load(words), np.load(speech, mmap_mode="r")
    hours, out, best = len(x) * 0.08 / 3600, [], (-1, models[0])
    for m in models:
        p = scores(m, pos)
        y = scores(m, (x[i : i + 16] for i in range(len(x) - 16)))
        row = [f"{t}: {(p >= t).mean():.0%} erkannt, {alarms(y, t) / hours:.2f} Fehlalarme/h" for t in (0.35, 0.5, 0.75, 0.9)]
        # Vergleich bei gleicher Strenge: Wie viel wird erkannt, wenn höchstens „limit“ Fehlalarme je Stunde bleiben?
        ok = [t for t in np.linspace(0.05, 0.99, 95) if alarms(y, t) / hours <= limit]
        found = float((p >= ok[0]).mean()) if ok else 0.0
        out.append(f"{m} ({hours:.1f} h Sprache)\n  " + "\n  ".join(row) + f"\n  bei höchstens {limit} Fehlalarmen/h: Schwelle {ok[0] if ok else 1:.2f}, {found:.0%} erkannt")
        best = max(best, (found, m))
    return best[1], "\n".join(out) + f"\nGewählt: {best[1]}"
