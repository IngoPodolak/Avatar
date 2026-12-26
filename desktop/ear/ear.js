/* global ear */
import * as ort from './ort/ort.wasm.min.mjs';
import { Spotter } from './spot.js';

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL('./ort/', import.meta.url).href;
let stream, ac, spot, cfg, state = '', busy = false, queue = [], zeros = 0, rest = 0, turn = 0, last = 0, retryT, peak = 0, n = 0, fed = 0, moveT;
const tell = (s, x) => { if (s !== state) { state = s; ear.state(s, x || ''); } };
const bytes = async (n) => { const r = await fetch(`./model/${n}`); if (!r.ok) throw new Error('model'); return new Uint8Array(await r.arrayBuffer()); };

function stop() { turn++; clearTimeout(retryT); stream?.getTracks().forEach((t) => t.stop()); ac?.close().catch(() => {}); stream = ac = null; queue = []; }
// Welches Mikrofon steckt hinter „Standard“?
const usual = async () => (await navigator.mediaDevices.enumerateDevices()).find((d) => d.kind === 'audioinput' && d.deviceId === 'default')?.label || '';
let std = '';
// Wie laut die Person gerade war (dB); gleiche Rechnung wie rooms.py, damit der Vergleich zwischen Geräten stimmt
let parts = [];
const db = (v) => 10 * Math.log10(Math.max(1, v * 32768 ** 2) / 32768 ** 2);
function level() {
  if (!parts.length) return -100;
  const top5 = parts.slice(-14).sort((a, b) => b - a).slice(0, 5), quiet = [...parts].sort((a, b) => a - b)[Math.floor(parts.length / 5)];
  const loud = db(top5.reduce((a, b) => a + b, 0) / top5.length);
  return Number((loud + 0.3 * Math.max(0, loud - db(quiet))).toFixed(1));
}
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
    std = await usual();
    if (id !== turn) return s.getTracks().forEach((t) => t.stop());
    stream = s;
    s.getAudioTracks()[0].onended = () => again('mic');
    ac = new AudioContext({ sampleRate: 16000 });
    await ac.audioWorklet.addModule('./tap.js');
    if (id !== turn) return;
    const tap = new AudioWorkletNode(ac, 'tap', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
    tap.port.onmessage = (e) => { if (id === turn) { fed = Date.now(); queue.push(e.data); if (queue.length > 25) queue.shift(); pump(); } };
    ac.createMediaStreamSource(s).connect(tap);
    spot.reset(); zeros = 0; last = 0; fed = Date.now();
    ear.level(0, s.getAudioTracks()[0].label);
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
      let e = 0;
      for (const v of c) e += v * v;
      parts.push(e / c.length);
      if (parts.length > 50) parts.shift();
      const score = await spot.feed(c);
      // Bei zwei verlangten Treffern zählt der schwächere von zwei aufeinanderfolgenden
      const s = (cfg.hits || 1) > 1 ? Math.min(score, last) : score;
      last = score; peak = Math.max(peak, s);
      if (++n >= 12) { if (peak >= 0.05) ear.level(peak); n = 0; peak = 0; }
      if (rest > 0) { rest--; last = 0; continue; }
      if (s >= (cfg.threshold || 0.5)) { ear.level(peak); rest = 25; last = 0; spot.reset(); ear.heard(Number(score.toFixed(2)), level()); }
    }
  } catch (e) { console.error(e); } finally { busy = false; }
}
// Mikrofon ein- oder ausgesteckt (Dock, Aufwachen): zum gewählten zurückkehren, statt beim Ersatz zu bleiben
async function moved() {
  if (!cfg || !stream) return;
  const id = turn, all = await navigator.mediaDevices.enumerateDevices(), is = stream?.getAudioTracks()[0]?.label;
  if (id !== turn) return;
  if (cfg.mic ? is !== cfg.mic && all.some((d) => d.kind === 'audioinput' && d.label === cfg.mic) : (await usual()) !== std) start(cfg);
}
navigator.mediaDevices.addEventListener('devicechange', () => { clearTimeout(moveT); moveT = setTimeout(moved, 1500); });
// Es kommt kein Ton mehr an, obwohl das Mikrofon offen ist: neu öffnen
setInterval(() => { if (stream && ac && Date.now() - fed > 10000) start(cfg); else moved(); }, 15000);
ear.onOrder((c) => (c ? start(c) : (cfg = null, stop(), tell('off'))));
ear.ready();
