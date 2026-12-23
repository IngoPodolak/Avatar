// Erkennt ein Aktivierungswort mit einem Modell von openWakeWord, ganz ohne Netz.
export class Spotter {
  constructor(ort) { this.ort = ort; }
  async load({ mel, emb, word }) {
    const open = (b) => this.ort.InferenceSession.create(b, { executionProviders: ['wasm'] });
    [this.mel, this.emb, this.word] = [await open(mel), await open(emb), await open(word)];
    this.reset();
  }
  reset() { this.tail = new Float32Array(480); this.mels = Array.from({ length: 76 }, () => new Float32Array(32).fill(1)); this.embs = []; }
  async run(s, data, dims) { const r = await s.run({ [s.inputNames[0]]: new this.ort.Tensor('float32', data, dims) }); return r[s.outputNames[0]].data; }
  // 1280 Werte (80 ms), -1 … 1; Rückgabe 0 … 1
  async feed(chunk) {
    const x = new Float32Array(480 + chunk.length);
    x.set(this.tail);
    for (let i = 0; i < chunk.length; i++) x[480 + i] = Math.round(Math.max(-1, Math.min(1, chunk[i])) * 32767);
    this.tail = x.slice(-480);
    const m = await this.run(this.mel, x, [1, x.length]);
    for (let i = 0; i + 32 <= m.length; i += 32) this.mels.push(Float32Array.from(m.subarray(i, i + 32), (v) => v / 10 + 2));
    this.mels.splice(0, this.mels.length - 76);
    const w = new Float32Array(76 * 32);
    this.mels.forEach((r, i) => w.set(r, i * 32));
    this.embs.push(Float32Array.from(await this.run(this.emb, w, [1, 76, 32, 1])));
    if (this.embs.length > 16) this.embs.shift();
    if (this.embs.length < 16) return 0;
    const f = new Float32Array(16 * 96);
    this.embs.forEach((r, i) => f.set(r, i * 96));
    return (await this.run(this.word, f, [1, 16, 96]))[0];
  }
}
