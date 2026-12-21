#!/bin/bash
# Werkzeuge für das Training eines openWakeWord-Modells (nach dem Beispiel-Notebook von openWakeWord)
set -e
sudo apt-get update -qq && sudo apt-get install -y -qq ffmpeg libsndfile1
git clone -q --depth 1 --branch v2.0.0 https://github.com/rhasspy/piper-sample-generator
wget -q -O piper-sample-generator/models/en_US-libritts_r-medium.pt https://github.com/rhasspy/piper-sample-generator/releases/download/v2.0.0/en_US-libritts_r-medium.pt
git clone -q https://github.com/dscripka/openwakeword
pip install -q --upgrade pip
pip install -q torch==2.1.2 torchaudio==2.1.2 --index-url https://download.pytorch.org/whl/cpu
pip install -q -e ./openwakeword
pip install -q piper-phonemize webrtcvad mutagen==1.47.0 torchinfo==1.8.0 torchmetrics==1.2.0 speechbrain==0.5.14 \
  audiomentations==0.33.0 torch-audiomentations==0.11.0 acoustics==0.2.6 tensorflow-cpu==2.8.1 tensorflow_probability==0.16.0 \
  onnx_tf==1.10.0 pronouncing==0.2.0 datasets==2.14.6 deep-phonemizer==0.0.19 "numpy<1.24" "pyarrow<15" onnx==1.14.1 soundfile librosa
M=openwakeword/openwakeword/resources/models; mkdir -p $M
for f in embedding_model.onnx embedding_model.tflite melspectrogram.onnx melspectrogram.tflite; do
  wget -q https://github.com/dscripka/openWakeWord/releases/download/v0.5.1/$f -O $M/$f
done
