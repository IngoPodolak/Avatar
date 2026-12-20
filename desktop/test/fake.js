// Kleiner Ersatz für Home Assistant, damit die App beim Bauen einmal wirklich etwas zeigt.
const http = require('http'), fs = require('fs'), path = require('path'), { spawn } = require('child_process'), { WebSocketServer } = require('ws');
const root = path.join(__dirname, '../../custom_components/avatar'), V = JSON.parse(fs.readFileSync(root + '/manifest.json')).version;
const D = JSON.parse(fs.readFileSync(root + '/defaults.json')), out = path.resolve(process.argv[2]);
const avatars = Object.entries(D.avatars).map(([id, a]) => ({ id, ...a })), argus = avatars.find((a) => a.id === 'argus');
const type = { js: 'text/javascript', json: 'application/json', mp3: 'audio/mpeg', png: 'image/png', webp: 'image/webp' };
const srv = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x');
  if (u.pathname === '/auth/token') return r.end(JSON.stringify({ access_token: 'x', expires_in: 1800 }));
  if (u.pathname === '/avatar/screen') return r.setHeader('content-type', 'text/html'), r.end(`<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:transparent;overflow:hidden}#a{position:fixed;inset:0}</style><div id="a"></div><script type="module" src="/avatar_static/${V}/screen.js"></script>`);
  const f = path.join(root, 'frontend', u.pathname.replace(`/avatar_static/${V}/`, ''));
  if (u.pathname.startsWith('/avatar_static/') && fs.existsSync(f)) return r.setHeader('content-type', type[f.split('.').pop()] || 'application/octet-stream'), fs.createReadStream(f).pipe(r);
  r.statusCode = 404; r.end();
}).listen(18123, '127.0.0.1', () => {
  fs.mkdirSync(out + '/profile', { recursive: true });
  fs.writeFileSync(out + '/profile/config.json', JSON.stringify({ url: 'http://127.0.0.1:18123', login: { safe: false, value: 'x' }, screen: 'main' }));
  const p = spawn(process.argv[3], process.argv.slice(4), { stdio: 'inherit', env: { ...process.env, AVATAR_TEST: out } });
  const t = setTimeout(() => { console.error('Zeit abgelaufen'); p.kill(); }, 150000);
  p.on('exit', () => {
    clearTimeout(t);
    for (const f of ['page.log', 'state.log', 'result.json']) if (fs.existsSync(`${out}/${f}`)) console.log(f + '\n' + fs.readFileSync(`${out}/${f}`, 'utf8'));
    const r = fs.existsSync(out + '/result.json') && JSON.parse(fs.readFileSync(out + '/result.json'));
    process.exit(r && r.visible && r.link === 'up' && r.tray && (r.typed ?? 'ha') === 'ha' ? 0 : 1);
  });
});
new WebSocketServer({ server: srv, path: '/api/websocket' }).on('connection', (s) => {
  const send = (m) => s.send(JSON.stringify(m));
  send({ type: 'auth_required' });
  s.on('message', (b) => {
    const m = JSON.parse(b);
    if (m.type === 'auth') return send({ type: 'auth_ok' });
    send({ id: m.id, type: 'result', success: true, result: m.type === 'get_config' ? { language: 'de' } : m.type.endsWith('pipeline/list') ? { pipelines: [] } : {} });
    if (m.type !== 'avatar/subscribe') return;
    const ev = (event) => send({ id: m.id, type: 'event', event });
    ev({ type: 'config', version: V, rules: [], avatar: argus, avatars });
    setTimeout(() => ev({ type: 'show', id: 't', avatar: argus, props: [], speech: null, scene: { id: 'info', title: 'Test', layout: 'corner', lines: [{ text: 'Guten Tag. Ich bin jetzt auch auf dem PC für Sie da.', mood: 'f', pause: 0 }], buttons: [{ id: 'ok', label: 'Sehr gut' }] } }), 4000);
  });
});
