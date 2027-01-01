// Anmeldung mit dem normalen Home-Assistant-Login. Das Passwort sieht nur die Seite von Home Assistant.
const { BrowserWindow, session } = require('electron');
const crypto = require('crypto');
const store = require('./store');
const panel = require('./panel');

const CLIENT = 'http://127.0.0.1:8127/';
const BACK = CLIENT + 'auth';
let access = null, shared = false;

/** In RAIDPool OS gilt die Anmeldung des Laptops, solange hier keine eigene besteht und niemand sich abgemeldet hat. */
async function system() {
  if (!panel.here || store.login() || !store.load().system) return shared = false;
  const a = await panel.account().catch(() => undefined);
  if (a === undefined) return shared; // Dienst startet gerade neu
  access = a;
  if (a && store.load().url !== a.url) store.save({ url: a.url });
  return shared = !!a;
}
const ready = () => !!store.login() || shared;

const form = (o) => ({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o).toString(), signal: AbortSignal.timeout(15000) });
const get = (url, o) => session.defaultSession.fetch(url, { signal: AbortSignal.timeout(10000), ...o });

/** Findet die richtige Adresse und prüft, ob dort die Avatar-Integration läuft. */
async function probe(text) {
  let t = String(text || '').trim().replace(/\/+$/, '');
  if (!t) throw Error('empty');
  const tries = /^https?:\/\//i.test(t) ? [t] : /^[\d.]+(:\d+)?$|\.local(:\d+)?$/.test(t)
    ? ['http://' + t, ...(/:\d+$/.test(t) ? [] : [`http://${t}:8123`]), 'https://' + t] : ['https://' + t, 'http://' + t];
  let found = '';
  for (const u of tries) {
    const origin = new URL(u).origin;
    try {
      const r = await get(origin + '/avatar/screen');
      if (r.ok && (await r.text()).includes('/avatar_static/')) return origin;
      found = r.status < 500 ? 'missing' : found;
    } catch { /* nächste Adresse */ }
  }
  throw Error(found || 'unreachable');
}

function login(origin, parent) {
  return new Promise((ok, no) => {
    const state = crypto.randomBytes(16).toString('hex');
    const w = new BrowserWindow({ width: 520, height: 720, parent, title: 'Home Assistant', autoHideMenuBar: true, webPreferences: { sandbox: true, spellcheck: false } });
    let done = false;
    const check = (e, url) => {
      if (!url.startsWith(BACK)) return;
      e.preventDefault?.();
      if (done) return;
      done = true;
      const q = new URL(url).searchParams;
      setImmediate(() => w.destroy());
      if (q.get('state') !== state || !q.get('code')) return no(Error('cancelled'));
      get(origin + '/auth/token', form({ grant_type: 'authorization_code', code: q.get('code'), client_id: CLIENT }))
        .then((r) => (r.ok ? r.json() : Promise.reject(Error('rejected'))))
        .then((t) => { access = { token: t.access_token, until: Date.now() + t.expires_in * 1000 }; store.save({ url: origin }); store.setLogin(t.refresh_token); shared = false; ok(); })
        .catch(no);
    };
    w.webContents.on('will-redirect', (e) => check(e, e.url));
    w.webContents.on('will-navigate', (e) => check(e, e.url));
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.on('closed', () => { if (!done) { done = true; no(Error('cancelled')); } });
    w.loadURL(`${origin}/auth/authorize?response_type=code&client_id=${encodeURIComponent(CLIENT)}&redirect_uri=${encodeURIComponent(BACK)}&state=${state}`).catch(() => {});
  });
}

/** Gültiges Zugriffstoken; wird rechtzeitig erneuert. null = bitte neu anmelden. */
async function token() {
  if (access && access.until > Date.now() + 60000) return access.token;
  const refresh = store.login();
  if (!refresh) {
    if (!await system()) return null;
    if (access && access.until > Date.now()) return access.token;
    throw Error('offline');
  }
  const r = await get(store.load().url + '/auth/token', form({ grant_type: 'refresh_token', refresh_token: refresh, client_id: CLIENT }));
  if (r.status === 400 || r.status === 403) { store.setLogin(null); access = null; return null; }
  if (!r.ok) throw Error('offline');
  const t = await r.json();
  access = { token: t.access_token, until: Date.now() + t.expires_in * 1000 };
  return access.token;
}

async function logout() {
  const refresh = store.login();
  access = null; shared = false;
  store.setLogin(null);
  store.save({ system: false });
  if (refresh) await get(store.load().url + '/auth/revoke', form({ token: refresh })).catch(() => {});
}
module.exports = { system, ready, shared: () => shared, probe, login, token, logout };
