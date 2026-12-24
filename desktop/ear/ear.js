/* global ear */
import * as ort from './ort/ort.wasm.min.mjs';
import { Spotter } from './spot.js';

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL('./ort/', import.meta.url).href;
let stream, ac, spot, cfg, state = '', busy = false, queue = [], zeros = 0, rest = 0, turn = 0, hits = 0, retryT, top = 0;
const tell = (s, x) => { if (s !== state) { state = s; ear.state(s, x || ''); } };
const bytes = async (n) => { const r = await fetch(`./model/${n}`); if (!r.ok) throw new Error('model'); return new Uint8Array(await r.arrayBuffer()); };

function stop() { turn++; clearTimeout(retryT); stream?.getTracks().forEach((t) => t.stop()); ac?.close().catch(() => {}); stream = ac = null; queue = []; }
async function open(label) {
  const audio = { echoCancellation: true, noiseSuppression: false, autoGainControl: true, channelCount: 1 };
  if (label) {
    // Die Kennung eines Mikrofons gilt nur für eine Adresse, sein Name überall
    const find = async () => (await navigator.mediaDevices.enumerateDevices()).find((d) => d.kind === 'audioinput' && d.label === label);
    let d = await find();
    if (!d) { (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach((t) => t.stop()); d = await find(); }
    if (d) return navigator.mediaDevices.getUserMedia({ audio: { ...audio, deviceId: { exact: d.deviceId } } });
  }
  return navigator.mediaDevices.getUserMedia({ audio });
}
async function start(c) {
  stop();
  const id = turn, again = (s, x) => { if (id !== turn) return; stop(); tell(s, x); const now = turn; retryT = setTimeout(() => now === turn && start(cfg), 5000); };
  cfg = c;
  try {
    if (spot?.name !== c.word) {
      const s = new Spotter(ort), [mel, emb, word] = await Promise.all(['mel', 'emb', c.word].map(bytes));
      await s.load({ mel, emb, word });
      if (id !== turn) return;
      s.name = c.word; spot = s;
    }
  } catch (e) { return again('model', String(e?.message || e)); }
  try {
    const s = await open(c.mic);
    if (id !== turn) return s.getTracks().forEach((t) => t.stop());
    stream = s;
    s.getAudioTracks()[0].onended = () => again('mic');
    ac = new AudioContext({ sampleRate: 16000 });
    await ac.audioWorklet.addModule('./tap.js');
    if (id !== turn) return;
    const tap = new AudioWorkletNode(ac, 'tap', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
    tap.port.onmessage = (e) => { if (id === turn) { queue.push(e.data); if (queue.length > 25) queue.shift(); pump(); } };
    ac.createMediaStreamSource(s).connect(tap);
    spot.reset(); zeros = 0;
    tell('on', c.word);
  } catch (e) { again('mic', e?.name); }
}
async function pump() {
  if (busy) return;
  busy = true;
  try {
    while (queue.length) {
      const c = queue.shift(), mute = stream?.getAudioTracks()[0]?.muted || c.every((v) => Math.abs(v) < 1e-5);
      // Stummes Mikrofon: nur Nullen. Dann ruht auch die Erkennung
      zeros = mute ? zeros + 1 : 0;
      if (zeros > 25) { if (state === 'on') { tell('mute'); spot.reset(); } continue; }
      if (state === 'mute') tell('on', cfg.word);
      const score = await spot.feed(c);
      top = Math.max(score, top * 0.9);
      if (rest > 0) { rest--; hits = 0; continue; }
      hits = score >= (cfg.threshold || 0.5) ? hits + 1 : 0;
      if (hits >= (cfg.hits || 1)) { rest = 25; hits = 0; spot.reset(); ear.heard(Number(score.toFixed(2))); }
    }
  } catch (e) { console.error(e); } finally { busy = false; }
}
ear.onOrder((c) => (c ? start(c) : (stop(), tell('off'))));
ear.ready();
