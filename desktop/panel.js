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
      for (const t of l) { try { act(String(JSON.parse(t).do)); } catch { /* keine gültige Nachricht */ } }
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

module.exports = { open, tell, close, here: /raidpool/i.test(process.env.XDG_CURRENT_DESKTOP || '') };
