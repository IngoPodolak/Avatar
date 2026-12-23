"""Trainiert ein openWakeWord-Modell für ein Aktivierungswort (synthetische Stimmen, CPU)."""
import os, sys, subprocess, shutil, yaml

phrase, name, samples, steps = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
cfg = yaml.safe_load(open("openwakeword/examples/custom_model.yml"))
# Mehrere Schreibweisen mit | trennen; doppelt genannte kommen öfter vor
phrases = [p.strip() for p in phrase.split("|") if p.strip()]
near = ["august", "angus", "arcus", "argument", "agnes", "august ist", "arm", "abgas", "argon", "markus", "marcus", "fergus", "focus", "corpus"]
if phrases[0].startswith("hey "):
    # Bewusst ohne „hey august“, „hey angus“ und „argus“ allein: Sie klingen (fast) gleich wie das Wort selbst.
    # Als Gegenbeispiele verwirren sie das Modell, es hört dann schlechter und meldet sich trotzdem öfter
    near = ["hey", "hey google", "hey jarvis", "hey siri", "hey alexa", "hey guys", "hey are you", "hey there", "hey marcus", "hey agnes", "hey jonas", "hey lucas", "hey thomas", "hey honey",
            "say yes", "they are", "a bus", "argument", "focus", "corpus", "cactus", "circus", "always", "hey what is this", "okay", "maybe", "hey you"]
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
    cfg["batch_n_per_class"] = {"ACAV100M_sample": 1024, "german": 256, "adversarial_negative": 75, "positive": 75}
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
def run(step):
    # Training schreibt zuerst das ONNX-Modell; scheitert nur die Umwandlung nach TFLite, machen wir unten weiter
    r = subprocess.run([sys.executable, tool, "--training_config", "model.yaml", step])
    if r.returncode and not (step == "--train_model" and os.path.exists(f"model/{name}.onnx")):
        sys.exit(r.returncode)


run("--generate_clips")
if german:
    subprocess.run(["/tmp/piper/bin/python", "wakeword/german.py", "clips", f"model/{name}"], check=True)
run("--augment_clips")
# Mehrere Größen und Strengen auf denselben Daten; das beste Modell gewinnt
tries = []
for size, weight in ((32, 1500), (64, 1000), (128, 500)):
    cfg.update({"layer_size": size, "max_negative_weight": weight})
    yaml.safe_dump(cfg, open("model.yaml", "w"))
    if os.path.exists(f"model/{name}.onnx"):
        os.remove(f"model/{name}.onnx")
    run("--train_model")
    tries.append(f"model/v{size}_{weight}.onnx")
    shutil.copy(f"model/{name}.onnx", tries[-1])

from pick import pick  # noqa: E402
best, report = pick(tries, f"model/{name}/positive_features_test.npy", "validation_all.npy" if german else "validation_set_features.npy")
print(report)
os.makedirs("out", exist_ok=True)
shutil.copy(best, f"model/{name}.onnx")
shutil.copy(best, f"out/{name}.onnx")
open(f"out/{name}.txt", "w").write(report + "\n")
