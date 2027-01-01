// Verbindung zur Statusleiste von RAIDPool OS. Sie zeigt den Avatar dort selbst an, ein Tray-Symbol gibt es in dieser Oberfläche nicht.
// Anschluss nur für den angemeldeten Benutzer ($XDG_RUNTIME_DIR), eine Zeile JSON je Nachricht: hinaus der Zustand, herein {"do": "toggle"}
const fs = require('fs');
const net = require('net');
const path = require('path');

const dir = process.platform === 'linux' && process.env.XDG_RUNTIME_DIR;
const file = dir && path.join(dir, 'avatar-desktop.sock');
const all = new Set();
let server, last = '';

function open(act) {
  if (!file || server) return;
  fs.rmSync(file, { force: true });
  server = net.createServer((s) => {
    let rest = '';
    all.add(s);
    s.setEncoding('utf8');
    s.on('error', () => {});
    s.on('close', () => all.delete(s));
    s.on('data', (d) => {
      const l = (rest + d).split('\n');
      rest = l.pop().slice(-4096);
      for (const t of l) { try { const m = JSON.parse(t); act(String(m.do), m); } catch { /* keine gültige Nachricht */ } }
    });
    if (last) s.write(last);
  });
  server.on('error', () => { server = null; });
  server.listen(file);
}
function tell(state) {
  const t = JSON.stringify(state) + '\n';
  if (t === last) return;
  last = t;
  for (const s of all) s.write(t);
}
function close() { server?.close(); for (const s of all) s.destroy(); server = null; }


/** Anmeldung des Laptops mitbenutzen: { url, token, until }. null = dort ist niemand angemeldet. */
async function account() {
  const base = process.env.XDG_DATA_HOME || path.join(require('os').homedir(), '.local/share');
  const key = fs.readFileSync(path.join(base, 'raidpool-os', 'key'), 'utf8').trim();
  const r = await fetch('http://localhost:8790/x/os/avatar', { headers: { 'X-RAIDPool-Key': key }, signal: AbortSignal.timeout(15000) });
  if (r.status === 401 || r.status === 404) return null; // 404: ältere Fassung von RAIDPool OS
  if (!r.ok) throw Error('offline');
  const d = await r.json();
  return { url: new URL(d.ha).origin, token: d.access_token, until: d.until * 1000 };
}

module.exports = { account, open, tell, close, here: /raidpool/i.test(process.env.XDG_CURRENT_DESKTOP || '') };
