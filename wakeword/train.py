"""Trainiert ein openWakeWord-Modell für ein Aktivierungswort (synthetische Stimmen, CPU)."""
import os, sys, subprocess, shutil, yaml

phrase, name, samples, steps = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
cfg = yaml.safe_load(open("openwakeword/examples/custom_model.yml"))
cfg.update({
    "target_phrase": [phrase], "model_name": name,
    "n_samples": samples, "n_samples_val": max(500, samples // 4), "steps": steps,
    "target_accuracy": 0.7, "target_recall": 0.5,
    "background_paths": [p for p in ["./audioset_16k", "./fma"] if os.path.isdir(p)],
    "false_positive_validation_data_path": "validation_set_features.npy",
    "feature_data_files": {"ACAV100M_sample": "openwakeword_features_ACAV100M_2000_hrs_16bit.npy"},
    "rir_paths": ["./mit_rirs"],
    "piper_sample_generator_path": "./piper-sample-generator",
    "output_dir": "./model",
})
cfg["background_paths_duplication_rate"] = [1] * len(cfg["background_paths"])
yaml.safe_dump(cfg, open("model.yaml", "w"))
for step in ("--generate_clips", "--augment_clips", "--train_model"):
    # Training schreibt zuerst das ONNX-Modell; scheitert nur die Umwandlung nach TFLite, machen wir unten weiter
    r = subprocess.run([sys.executable, "openwakeword/openwakeword/train.py", "--training_config", "model.yaml", step])
    if r.returncode and not (step == "--train_model" and os.path.exists(f"model/{name}.onnx")):
        sys.exit(r.returncode)

os.makedirs("out", exist_ok=True)
onnx = f"model/{name}.onnx"
shutil.copy(onnx, "out/")
tfl = f"model/{name}.tflite"
if not os.path.exists(tfl):
    import onnx as ox, tempfile, tensorflow as tf
    from onnx_tf.backend import prepare
    rep = prepare(ox.load(onnx), device="CPU")
    with tempfile.TemporaryDirectory() as d:
        rep.export_graph(os.path.join(d, "tf"))
        open(tfl, "wb").write(tf.lite.TFLiteConverter.from_saved_model(os.path.join(d, "tf")).convert())
shutil.copy(tfl, "out/")
print(os.listdir("out"))
