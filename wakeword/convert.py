"""ONNX-Modell von openWakeWord in TFLite umwandeln und prüfen.
onnx2tf dreht den Eingang [1, 16, 96] nach [1, 96, 16]; davor kommt eine Transposition, damit die
openWakeWord-App wie gewohnt [1, 16, 96] liefern kann."""
import sys, subprocess, os, numpy as np, onnx
src, dst = sys.argv[1], sys.argv[2]
name = onnx.load(src).graph.input[0].name
subprocess.run([os.path.join(os.path.dirname(sys.executable), "onnx2tf"), "-i", src, "-o", "/tmp/tfout", "-osd"], check=True)
import tensorflow as tf, onnxruntime as ort
m = tf.saved_model.load("/tmp/tfout")
f = m.signatures["serving_default"]
key, spec = list(f.structured_input_signature[1].items())[0]
x = np.random.rand(1, 16, 96).astype(np.float32)
want = ort.InferenceSession(src).run(None, {name: x})[0].ravel()

def build(perm):
    @tf.function(input_signature=[tf.TensorSpec([1, 16, 96], tf.float32)])
    def g(inp):
        return list(f(**{key: tf.transpose(inp, perm) if perm else inp}).values())[0]
    c = tf.lite.TFLiteConverter.from_concrete_functions([g.get_concrete_function()], m)
    return c.convert()

for perm in ([0, 2, 1], None):
    if perm is None and list(spec.shape) != [1, 16, 96]:
        continue
    blob = build(perm)
    it = tf.lite.Interpreter(model_content=blob); it.allocate_tensors()
    i, o = it.get_input_details()[0], it.get_output_details()[0]
    it.set_tensor(i["index"], x); it.invoke(); got = it.get_tensor(o["index"]).ravel()
    print("Eingang", spec.shape, "Umstellung", perm, "ONNX", want[:3], "TFLite", got[:3])
    if np.allclose(want, got, atol=1e-4):
        os.makedirs(os.path.dirname(dst) or ".", exist_ok=True)
        open(dst, "wb").write(blob)
        print("gespeichert", dst, len(blob))
        sys.exit(0)
sys.exit("Umwandlung stimmt nicht mit dem ONNX-Modell überein")
