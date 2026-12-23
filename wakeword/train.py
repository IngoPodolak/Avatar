"""Trainiert ein openWakeWord-Modell für ein Aktivierungswort (synthetische Stimmen, CPU)."""
import os, sys, subprocess, shutil, yaml

phrase, name, samples, steps = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
cfg = yaml.safe_load(open("openwakeword/examples/custom_model.yml"))
# Mehrere Schreibweisen mit | trennen; doppelt genannte kommen öfter vor
phrases = [p.strip() for p in phrase.split("|") if p.strip()]
near = ["august", "angus", "arcus", "argument", "agnes", "august ist", "arm", "abgas", "argon", "markus", "marcus", "fergus", "focus", "corpus"]
if phrases[0].startswith("hey "):
    near = ["hey " + w for w in near if " " not in w] + ["argus", "hey", "hey google", "hey jarvis", "hey siri", "hey guys", "hey are you", "hey our guest", "a bus", "hey art", "say august", "they argue", "hey argue"]
cfg.update({
    "target_phrase": phrases, "model_name": name,
    "n_samples": samples, "n_samples_val": max(500, samples // 4), "steps": steps,
    "target_accuracy": 0.7, "target_recall": 0.5, "layer_size": 64,
    "custom_negative_phrases": near,
    "target_false_positives_per_hour": 0.3,
    "background_paths": [p for p in ["./audioset_16k", "./fma"] if os.path.isdir(p)],
    "false_positive_validation_data_path": "validation_set_features.npy",
    "feature_data_files": {"ACAV100M_sample": "openwakeword_features_ACAV100M_2000_hrs_16bit.npy"},
    "rir_paths": ["./mit_rirs"],
    "piper_sample_generator_path": "./piper-sample-generator",
    "output_dir": "./model",
})
german = os.path.exists("german_features.npy")
if german:
    cfg["feature_data_files"]["german"] = "german_features.npy"
    cfg["false_positive_validation_data_path"] = "validation_all.npy"
    cfg["batch_n_per_class"] = {"ACAV100M_sample": 1024, "german": 256, "adversarial_negative": 100, "positive": 100}
    cfg.update({"layer_size": 128, "max_negative_weight": 3000})
cfg["background_paths_duplication_rate"] = [1] * len(cfg["background_paths"])
yaml.safe_dump(cfg, open("model.yaml", "w"))
# Ähnliche Wörter immer zur ersten Schreibweise suchen: Sie muss im englischen Wörterbuch stehen, denn
# das Modell, das openWakeWord für unbekannte Wörter herunterlädt, gibt es nicht mehr
tool = "openwakeword/openwakeword/train.py"
code = open(tool).read()
assert code.count("input_text=target_phrase,") == 2
code = code.replace("input_text=target_phrase,", 'input_text=config["target_phrase"][0],')
# Die eigenen ähnlichen Wörter kämen sonst nur je einmal vor; hier etwa jedes fünfte Beispiel
code = code.replace('adversarial_texts = config["custom_negative_phrases"]', 'adversarial_texts = config["custom_negative_phrases"] * (config["n_samples"] // 4 // max(1, len(config["custom_negative_phrases"])))')
assert code.count("generate_samples(text=adversarial_texts,") == 2
code = code.replace("generate_samples(text=adversarial_texts,", "generate_samples(text=list(np.random.permutation(adversarial_texts)),")
open(tool, "w").write(code)
for step in ("--generate_clips", "--augment_clips", "--train_model"):
    # Training schreibt zuerst das ONNX-Modell; scheitert nur die Umwandlung nach TFLite, machen wir unten weiter
    r = subprocess.run([sys.executable, tool, "--training_config", "model.yaml", step])
    if r.returncode and not (step == "--train_model" and os.path.exists(f"model/{name}.onnx")):
        sys.exit(r.returncode)
    if step == "--generate_clips" and german:
        subprocess.run(["/tmp/piper/bin/python", "wakeword/german.py", "clips", f"model/{name}"], check=True)

os.makedirs("out", exist_ok=True)
shutil.copy(f"model/{name}.onnx", "out/")
print(os.listdir("out"))
if german:
    subprocess.run([sys.executable, "wakeword/german.py", "rate", f"model/{name}.onnx"])
