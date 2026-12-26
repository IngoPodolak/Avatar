// Aktivierungswort: ein unsichtbares Fenster hört zu und erkennt das Wort auf dem PC selbst.
// Es geht kein Ton ins Netz; nur die Modelle werden einmal geladen (openWakeWord, von GitHub).
const { app, BrowserWindow, ipcMain, protocol, net } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const OWW = 'https://github.com/dscripka/openWakeWord/releases/download/v0.5.1/';
const MODELS = {
  // Eigenes Modell, liegt der App bei; es meldet sich seltener falsch, wenn es zweimal kurz hintereinander zustimmen muss
  hey_argus: [null, null, 'Hey Argus', 2],
  mel: [OWW + 'melspectrogram.onnx', 'ba2b0e0f8b7b875369a2c89cb13360ff53bac436f2895cced9f479fa65eb176f'],
  emb: [OWW + 'embedding_model.onnx', '70d164290c1d095d1d4ee149bc5e00543250a7316b59f31d056cff7bd3075c1f'],
  hey_jarvis: [OWW + 'hey_jarvis_v0.1.onnx', '94a13cfe60075b132f6a472e7e462e8123ee70861bc3fb58434a73712ee0d2cb', 'Hey Jarvis'],
  hey_mycroft: [OWW + 'hey_mycroft_v0.1.onnx', 'c2a311e8fa1338de89c31b3b46dc4dffd4af2f9a8d6ddead48893c2d301b1f18', 'Hey Mycroft'],
  hey_rhasspy: [OWW + 'hey_rhasspy_v0.1.onnx', '5a9b3ed3be2910e35780e097905aa9f35a9c10038df47914cf2b3ec4d670f6ea', 'Hey Rhasspy'],
  alexa: [OWW + 'alexa_v0.1.onnx', '6ff566a01d12670e8d9e3c59da32651db1575d17272a601b7f8a39283dfbae3e', 'Alexa'],
};
const WORDS = Object.entries(MODELS).filter(([, m]) => m[2]).map(([k, m]) => [k, m[2]]);
const TYPES = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', wasm: 'application/wasm' };
protocol.registerSchemesAsPrivileged([{ scheme: 'avatar-ear', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

async function model(name) {
  if (!MODELS[name][0]) return fs.readFileSync(path.join(__dirname, 'ear', name + '.onnx'));
  const [url, sha] = MODELS[name], f = path.join(app.getPath('userData'), 'wakeword', name + '.onnx');
  const good = (b) => crypto.createHash('sha256').update(b).digest('hex') === sha;
  try { const b = fs.readFileSync(f); if (good(b)) return b; } catch { /* noch nicht geladen */ }
  const r = await net.fetch(url);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const b = Buffer.from(await r.arrayBuffer());
  if (!good(b)) throw new Error('Prüfsumme');
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f + '.neu', b);
  fs.renameSync(f + '.neu', f);
  return b;
}

let win, order = null, ready = false, told = '';
const ears = { WORDS, hits: (w) => MODELS[w]?.[3] || 1, state: 'off', info: '', mic: '', level: 0, at: 0 };
ears.is = (wc) => !!win && wc === win.webContents;
ears.init = (heard, changed) => {
  protocol.handle('avatar-ear', async (q) => {
    const p = new URL(q.url).pathname.slice(1), m = /^model\/(\w+)$/.exec(p);
    try {
      if (m && Object.hasOwn(MODELS, m[1])) return new Response(await model(m[1]));
      if (!/^(index\.html|\w+\.js|ort\/[\w.-]+\.(mjs|wasm))$/.test(p)) return new Response('', { status: 404 });
      const r = await net.fetch(pathToFileURL(path.join(__dirname, 'ear', p)).href);
      return new Response(r.body, { headers: { 'content-type': TYPES[p.split('.').pop()] } });
    } catch (e) { console.error('Aktivierungswort:', p, e.message); return new Response(String(e.message), { status: 502 }); }
  });
  const from = (fn) => (e, ...a) => { if (ears.is(e.sender)) fn(...a); };
  ipcMain.on('ear:ready', from(() => { ready = true; win.webContents.send('ear:order', order); }));
  ipcMain.on('ear:state', from((s, x) => { ears.state = s; ears.info = x; changed(); }));
  ipcMain.on('ear:level', from((v, mic) => { if (mic != null) ears.mic = mic; else { ears.level = v; ears.at = Date.now(); } ears.onLevel?.(); }));
  ipcMain.on('ear:heard', from((score, loud) => { if (order) heard(score, loud); }));
};
// c: { word, mic, threshold } oder null
ears.set = (c) => {
  const s = JSON.stringify(c);
  if (s === told) return;
  told = s; order = c;
  if (win) { if (ready) win.webContents.send('ear:order', c); return; }
  if (!c) return;
  win = new BrowserWindow({ show: false, width: 200, height: 100, skipTaskbar: true, webPreferences: { preload: path.join(__dirname, 'ear-preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  if (process.env.AVATAR_TEST) win.webContents.on('console-message', (e) => fs.appendFileSync(path.join(process.env.AVATAR_TEST, 'page.log'), `ear ${e.level} ${e.message}\n`));
  win.webContents.on('render-process-gone', () => { const w = win, c2 = order; win = null; ready = false; told = ''; w.destroy(); setTimeout(() => ears.set(c2), 5000); });
  win.on('closed', () => { win = null; ready = false; });
  win.loadURL('avatar-ear://app/index.html').catch(() => {});
};
ears.again = () => { const c = order; if (!c) return; ears.set(null); ears.set(c); };
ears.close = () => { const w = win; win = null; w?.destroy(); };
module.exports = ears;
