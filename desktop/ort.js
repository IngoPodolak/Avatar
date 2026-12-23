// Nach „npm install“: nur die drei nötigen Dateien der Erkennung in die App legen
const fs = require('fs'), path = require('path');
const from = path.join(__dirname, 'node_modules/onnxruntime-web/dist'), to = path.join(__dirname, 'ear/ort');
fs.mkdirSync(to, { recursive: true });
for (const f of ['ort.wasm.min.mjs', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) fs.copyFileSync(path.join(from, f), path.join(to, f));
