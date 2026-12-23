// Reicht das Mikrofon in Stücken von 80 ms weiter (16 kHz)
registerProcessor('tap', class extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(1280); this.n = 0; }
  process([[ch]]) {
    if (!ch) return true;
    for (const v of ch) { this.b[this.n++] = v; if (this.n === 1280) { this.port.postMessage(this.b.slice()); this.n = 0; } }
    return true;
  }
});
