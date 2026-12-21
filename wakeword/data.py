"""Lädt Hall, Hintergrundgeräusche und vorberechnete Merkmale für das Training."""
import os, subprocess, numpy as np, scipy.io.wavfile, datasets
from pathlib import Path
from tqdm import tqdm

def run(c): subprocess.run(c, shell=True, check=True)

os.makedirs("mit_rirs", exist_ok=True)
for row in tqdm(datasets.load_dataset("davidscripka/MIT_environmental_impulse_responses", split="train", streaming=True)):
    scipy.io.wavfile.write(os.path.join("mit_rirs", row["audio"]["path"].split("/")[-1]), 16000, (row["audio"]["array"] * 32767).astype(np.int16))

os.makedirs("audioset", exist_ok=True); os.makedirs("audioset_16k", exist_ok=True)
# Geräusche aus AudioSet (Aufbau des Datensatzes ändert sich gelegentlich: notfalls ohne, dann mehr Musik)
try:
    n = 0
    for row in tqdm(datasets.load_dataset("agkphysics/AudioSet", "balanced", split="train", streaming=True).cast_column("audio", datasets.Audio(sampling_rate=16000))):
        scipy.io.wavfile.write(os.path.join("audioset_16k", f"a{n}.wav"), 16000, (row["audio"]["array"] * 32767).astype(np.int16))
        n += 1
        if n >= 1500: break
except Exception as e:
    print("AudioSet nicht verfügbar:", e)
if not os.listdir("audioset_16k"):
    os.rmdir("audioset_16k"); open("no_audioset", "w").close()

os.makedirs("fma", exist_ok=True)
fma = iter(datasets.load_dataset("rudraml/fma", name="small", split="train", streaming=True).cast_column("audio", datasets.Audio(sampling_rate=16000)))
for _ in tqdm(range((4 if os.path.exists('no_audioset') else 2) * 3600 // 30)):
    row = next(fma)
    scipy.io.wavfile.write(os.path.join("fma", row["audio"]["path"].split("/")[-1].replace(".mp3", ".wav")), 16000, (row["audio"]["array"] * 32767).astype(np.int16))

base = "https://huggingface.co/datasets/davidscripka/openwakeword_features/resolve/main/"
run(f"wget -q {base}openwakeword_features_ACAV100M_2000_hrs_16bit.npy")
run(f"wget -q {base}validation_set_features.npy")
run("df -h .")
