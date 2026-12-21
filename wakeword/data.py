"""Lädt Hall, Hintergrundgeräusche und vorberechnete Merkmale für das Training."""
import os, subprocess, numpy as np, scipy.io.wavfile, datasets
from pathlib import Path
from tqdm import tqdm

def run(c): subprocess.run(c, shell=True, check=True)

os.makedirs("mit_rirs", exist_ok=True)
for row in tqdm(datasets.load_dataset("davidscripka/MIT_environmental_impulse_responses", split="train", streaming=True)):
    scipy.io.wavfile.write(os.path.join("mit_rirs", row["audio"]["path"].split("/")[-1]), 16000, (row["audio"]["array"] * 32767).astype(np.int16))

os.makedirs("audioset", exist_ok=True); os.makedirs("audioset_16k", exist_ok=True)
run("wget -q -O audioset/bal_train09.tar https://huggingface.co/datasets/agkphysics/AudioSet/resolve/main/data/bal_train09.tar && cd audioset && tar -xf bal_train09.tar")
ds = datasets.Dataset.from_dict({"audio": [str(i) for i in Path("audioset/audio").glob("**/*.flac")]}).cast_column("audio", datasets.Audio(sampling_rate=16000))
for row in tqdm(ds):
    scipy.io.wavfile.write(os.path.join("audioset_16k", row["audio"]["path"].split("/")[-1].replace(".flac", ".wav")), 16000, (row["audio"]["array"] * 32767).astype(np.int16))
run("rm -rf audioset")

os.makedirs("fma", exist_ok=True)
fma = iter(datasets.load_dataset("rudraml/fma", name="small", split="train", streaming=True).cast_column("audio", datasets.Audio(sampling_rate=16000)))
for _ in tqdm(range(2 * 3600 // 30)):
    row = next(fma)
    scipy.io.wavfile.write(os.path.join("fma", row["audio"]["path"].split("/")[-1].replace(".mp3", ".wav")), 16000, (row["audio"]["array"] * 32767).astype(np.int16))

base = "https://huggingface.co/datasets/davidscripka/openwakeword_features/resolve/main/"
run(f"wget -q {base}openwakeword_features_ACAV100M_2000_hrs_16bit.npy")
run(f"wget -q {base}validation_set_features.npy")
run("df -h .")
