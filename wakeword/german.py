"""Deutsch fürs Training: 236 deutsche Stimmen sagen das Wort und Ähnliches, dazu echte deutsche Sprache.

Das Beispiel-Training von openWakeWord kennt nur Englisch; in einem deutschen Haushalt springt es sonst zu
leicht an und überhört deutsch gefärbte Aussprache.
  german.py clips <Ordner>   künstliche Beispiele ergänzen (eigene Umgebung mit piper-tts)
  german.py speech           echte Sprache als Merkmale ablegen (Multilingual LibriSpeech, CC BY 4.0)
"""
import os, sys, random, uuid
import numpy as np

# Lautschrift, damit deutsche Stimmen „Hey“ nicht wie „Hai“ sprechen
YES = ["Hej Argus", "Hej Argus", "Häi Argus", "[[hˈeːj ˈaːɡəs]]", "[[hˈeːj ˈaːɾɡəs]]", "[[hˈeːj ˈaːɾɡəs]]", "[[hˈɛɪ ˈaːɡʊs]]"]
NAMES = "August Markus Marcus Angus Agnes Janis Jonas Klaus Lars Arno Aron Anna Achim Lukas Rufus Magnus Artur Marlis Argentinien Argument Google Siri Jarvis Alexa Leute Mama Papa Autos du".split()
NEAR = [f"Hej {n}" for n in NAMES] * 3 + [
    "August", "Augsburg", "Argument", "Arbeit", "Abgas", "Ärger", "Markus", "am Markt", "Argus", "Hej", "Hey", "ein Bus", "Zirkus", "Fokus", "Kaktus", "Hej, Argumente helfen hier nicht",
    "Heute ist August", "Im August ist es heiß", "He, aufhören", "Hä, was ist?", "Ein Arzt muss her", "Heikel, aber gut", "Hey, alles klar", "Hey, ach so", "Hej August, komm mal her", "Hej Markus, kommst du",
    "Ich habe heute lange gearbeitet", "Kannst du mir bitte das Salz geben", "Morgen gehen wir einkaufen", "Der Bus fährt um acht", "Mach bitte das Licht aus", "Wie spät ist es eigentlich", "Das Essen ist fertig",
    "Wo hast du den Schlüssel hingelegt", "Es regnet schon wieder", "Hast du die Tür abgeschlossen", "Wir sehen uns nachher", "Das war ein guter Film", "Ruf mich später an", "Die Wäsche ist trocken", "Was gibt es Neues"]


def clips(folder):
    import io, wave
    from scipy.io import wavfile
    from scipy.signal import resample_poly
    from piper import PiperVoice, SynthesisConfig
    voice, rnd = PiperVoice.load("de_DE-mls-medium.onnx"), random.Random(7)
    speakers = voice.config.num_speakers
    for part, texts, n in (("positive_train", YES, 6000), ("positive_test", YES, 600), ("negative_train", NEAR, 6000), ("negative_test", NEAR, 600)):
        done = 0
        while done < n:
            b = io.BytesIO()
            with wave.open(b, "wb") as w:
                voice.synthesize_wav(rnd.choice(texts), w, syn_config=SynthesisConfig(
                    speaker_id=rnd.randrange(speakers), length_scale=rnd.uniform(.75, 1.35), noise_scale=rnd.uniform(.5, .95), noise_w_scale=rnd.uniform(.5, 1)))
            b.seek(0)
            rate, a = wavfile.read(b)
            if len(a) < rate * .25:
                continue
            a = resample_poly(a.astype(np.float32), 320, 441) if rate == 22050 else a.astype(np.float32)
            wavfile.write(os.path.join(folder, part, uuid.uuid4().hex + ".wav"), 16000, np.clip(a, -32767, 32767).astype(np.int16))
            done += 1
        print(part, done, flush=True)


def speech(hours=14, keep=2):
    import datasets
    from openwakeword.utils import AudioFeatures
    F, out, secs = AudioFeatures(device="cpu"), [], 0
    rows = datasets.load_dataset("facebook/multilingual_librispeech", "german", split="train", streaming=True)
    rows = rows.shuffle(seed=3, buffer_size=400).cast_column("audio", datasets.Audio(sampling_rate=16000))
    for row in rows:
        a = (np.clip(row["audio"]["array"], -1, 1) * 32767 * random.uniform(.15, 1)).astype(np.int16)
        out.append(F._get_embeddings(a).astype(np.float32).reshape(-1, 96))
        secs += len(a) / 16000
        if len(out) % 200 == 0:
            print(f"{secs / 3600:.1f} h", flush=True)
        if secs > hours * 3600:
            break
    x = np.vstack(out)
    cut = int(len(x) * keep / hours)
    test, train = x[:cut], x[cut:]
    train = np.concatenate([train[o:][: (len(train) - o) // 16 * 16].reshape(-1, 16, 96) for o in (0, 5, 11)])
    np.random.default_rng(1).shuffle(train)
    np.save("german_features.npy", train)
    np.save("german_test.npy", test)
    # Die Prüfung auf Fehlalarme bekommt den deutschen Teil dazu
    np.save("validation_all.npy", np.vstack([np.load("validation_set_features.npy").astype(np.float32), test]))
    print("deutsche Merkmale", train.shape, test.shape)


def rate(model):
    """Fehlalarme je Stunde in deutscher Sprache, die im Training nicht vorkam."""
    import onnxruntime as ort
    s, x = ort.InferenceSession(model), np.load("german_test.npy")
    n = s.get_inputs()[0].name
    y = np.array([s.run(None, {n: x[None, i : i + 16]})[0].ravel()[0] for i in range(len(x) - 16)])
    for t in (.5, .75, .9):
        hits = np.flatnonzero(y >= t)
        print(f"Deutsch, Schwelle {t}: {1 + int((np.diff(hits) > 25).sum()) if len(hits) else 0} Fehlalarme in {len(x) * .08 / 3600:.1f} h")


if __name__ == "__main__":
    {"clips": clips, "speech": speech, "rate": rate}[sys.argv[1]](*sys.argv[2:])
