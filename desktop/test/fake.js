// Kleiner Ersatz für Home Assistant, damit die App beim Bauen einmal wirklich etwas zeigt.
const http = require('http'), fs = require('fs'), path = require('path'), { spawn } = require('child_process'), { WebSocketServer } = require('ws');
const root = path.join(__dirname, '../../custom_components/avatar'), V = JSON.parse(fs.readFileSync(root + '/manifest.json')).version;
const D = JSON.parse(fs.readFileSync(root + '/defaults.json')), out = path.resolve(process.argv[2]);
const avatars = Object.entries(D.avatars).map(([id, a]) => ({ id, ...a })), argus = avatars.find((a) => a.id === 'argus');
const type = { js: 'text/javascript', json: 'application/json', mp3: 'audio/mpeg', png: 'image/png', webp: 'image/webp' };
const srv = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x');
  if (u.pathname === '/auth/token') return r.setHeader('content-type', 'application/json'), r.end(JSON.stringify({ access_token: 'x', expires_in: 1800 }));
  if (u.pathname === '/api/services/system_log/write') { let b = ''; q.on('data', (d) => { b += d; }); return q.on('end', () => { fs.appendFileSync(out + '/bericht.log', b + '\n'); r.end('[]'); }); }
  if (u.pathname === '/avatar/screen') return r.setHeader('content-type', 'text/html'), r.end(`<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:transparent;overflow:hidden}#a{position:fixed;inset:0}</style><div id="a"></div><script type="module" src="/avatar_static/${V}/screen.js"></script>`);
  const f = path.join(root, 'frontend', u.pathname.replace(`/avatar_static/${V}/`, ''));
  if (u.pathname.startsWith('/avatar_static/') && fs.existsSync(f)) return r.setHeader('content-type', type[f.split('.').pop()] || 'application/octet-stream'), fs.createReadStream(f).pipe(r);
  r.statusCode = 404; r.end();
}).listen(18123, '127.0.0.1', () => {
  fs.mkdirSync(out + '/profile', { recursive: true });
  fs.writeFileSync(out + '/profile/config.json', JSON.stringify({ ...(process.env.AVATAR_TEST_FRESH ? {} : { url: 'http://127.0.0.1:18123', login: { safe: false, value: 'x' } }), screen: 'main' }));
  // Das falsche Mikrofon: 24 s Stille mit leisem Rauschen, dann „Hey Argus“
  const wav = fs.readFileSync(path.join(__dirname, 'hey_argus.wav')), voice = wav.subarray(44), quiet = (sec) => { const b = Buffer.alloc(sec * 32000); for (let i = 0; i < b.length; i += 2) b.writeInt16LE(Math.round(Math.random() * 6 - 3), i); return b; };
  const sound = Buffer.concat([quiet(24), voice, quiet(8)]), head = Buffer.from(wav.subarray(0, 44));
  head.writeUInt32LE(sound.length + 36, 4); head.writeUInt32LE(sound.length, 40);
  fs.writeFileSync(out + '/mic.wav', Buffer.concat([head, sound]));
  const p = spawn(process.argv[3], [...process.argv.slice(4), '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + path.join(out, 'mic.wav')], { stdio: 'inherit', env: { ...process.env, AVATAR_TEST: out } });
  const t = setTimeout(() => { console.error('Zeit abgelaufen'); p.kill(); }, 150000);
  p.on('exit', () => {
    if (process.env.AVATAR_TEST_STAY) return setTimeout(() => process.exit(0), 150000); // hat sich neu gestartet, der Ersatz für Home Assistant bleibt
    clearTimeout(t);
    for (const f of ['page.log', 'state.log', 'result.json']) if (fs.existsSync(`${out}/${f}`)) console.log(f + '\n' + fs.readFileSync(`${out}/${f}`, 'utf8'));
    const r = fs.existsSync(out + '/result.json') && JSON.parse(fs.readFileSync(out + '/result.json'));
    process.exit(r && r.visible && r.link === 'up' && r.tray && r.woken && r.word === 'hey_argus' && r.talking && r.pipeline === 'b' && (r.typed ?? 'ha') === 'ha' ? 0 : 1);
  });
});
let early = false;
new WebSocketServer({ server: srv, path: '/api/websocket' }).on('connection', (s) => {
  const send = (m) => s.send(JSON.stringify(m));
  send({ type: 'auth_required' });
  let loud = 0, parts = 0;
  s.on('message', (b, binary) => {
    if (binary) { // Ton vom Mikrofon: kommt er an, und ist er mehr als Stille?
      for (let i = 1; i + 1 < b.length; i += 2) loud = Math.max(loud, Math.abs(b.readInt16LE(i)));
      if (++parts % 20 === 0) fs.writeFileSync(out + '/ton.json', JSON.stringify({ parts, loud }));
      return;
    }
    const m = JSON.parse(b);
    if (m.type === 'auth') return send({ type: 'auth_ok' });
    // Wie nach einem Neustart: Der Avatar ist beim ersten Fragen noch nicht geladen
    if (m.type === 'avatar/subscribe' && !early) { early = true; return send({ id: m.id, type: 'result', success: false, error: { code: 'unknown_command', message: 'Unknown command.' } }); }
    send({ id: m.id, type: 'result', success: true, result: m.type === 'get_config' ? { language: 'de' } : m.type.endsWith('pipeline/list') ? { preferred_pipeline: 'a', pipelines: [{ id: 'a', name: 'Haus', wake_word_id: 'hey_mycroft' }, { id: 'b', name: 'PC', wake_word_id: 'hey_argus' }] } : {} });
    if (m.type === 'assist_pipeline/run') return send({ id: m.id, type: 'event', event: { type: 'run-start', data: { runner_data: { stt_binary_handler_id: 1 } } } });
    if (m.type !== 'avatar/subscribe') return;
    const ev = (event) => send({ id: m.id, type: 'event', event });
    ev({ type: 'config', version: V, rules: [], avatar: argus, avatars });
    setTimeout(() => ev({ type: 'show', id: 't', avatar: argus, props: [], speech: null, scene: { id: 'info', title: 'Test', layout: 'corner', lines: [{ text: 'Guten Tag. Ich bin jetzt auch auf dem PC für Sie da.', mood: 'f', pause: 0 }], buttons: [{ id: 'ok', label: 'Sehr gut' }] } }), 4000);
  });
});
