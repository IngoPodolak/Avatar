// Avatar für den PC: sitzt im Tray und blendet die Figur über allen Programmen ein.
const { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, screen, session, globalShortcut, powerMonitor, shell } = require('electron');
const fs = require('fs');
const path = require('path');

const TEST = process.env.AVATAR_TEST;
if (TEST) app.setPath('userData', path.join(TEST, 'profile'));
const LINUX = process.platform === 'linux';
const store = require('./store');
const auth = require('./auth');
const ears = require('./ears');
const panel = require('./panel');

const ORDERS = { '--talk': 'toggle', '--type': 'type', '--close': 'close' };
const order = (argv) => Object.entries(ORDERS).find(([k]) => argv.includes(k))?.[1];
// Unter Linux immer über X11 (auf Wayland-Schreibtischen über Xwayland): Nur dort darf ein Fenster über allen anderen liegen und einen
// Umriss haben. Chromium entscheidet das, bevor dieses Programm läuft, deshalb muss die Angabe schon beim Start dabeistehen
const X11 = '--ozone-platform=x11';
const again = (args) => app.relaunch({ args, ...(process.env.APPIMAGE ? { execPath: process.env.APPIMAGE } : {}) });
const wayland = LINUX && !process.argv.some((a) => a.startsWith('--ozone-platform=')) && (process.env.XDG_SESSION_TYPE === 'wayland' || (!!process.env.WAYLAND_DISPLAY && process.env.XDG_SESSION_TYPE !== 'x11'));
if (wayland) { again([...process.argv.slice(1), X11]); app.exit(0); }
if (!wayland && !app.requestSingleInstanceLock()) app.exit(0);

const boot = store.load();
// Im Heimnetz ohne https gibt Chromium das Mikrofon sonst nicht frei; gilt nur für die eigene Adresse
if (boot.url.startsWith('http://')) app.commandLine.appendSwitch('unsafely-treat-insecure-origin-as-secure', boot.url);
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (LINUX) app.commandLine.appendSwitch('enable-transparent-visuals');
// Kam über die Grafikkarte nichts auf den Bildschirm (siehe seen), wird auf dem Prozessor gezeichnet
const SOFT = LINUX && !!boot.cpu;
if (SOFT) { app.commandLine.appendSwitch('use-gl', 'angle'); app.commandLine.appendSwitch('use-angle', 'swiftshader'); app.commandLine.appendSwitch('enable-unsafe-swiftshader'); }
app.setAppUserModelId('io.github.ingopodolak.avatar');

let win, tray, prefs, hideT, loadT, busy = false, update = '', wait = 5, failed = '';
const now = { link: 'off', open: false, name: 'Avatar', layouts: [], avatars: [], mics: [], pipelines: [], face: '', keyError: '', ear: '', word: '' };
let de = true;
const L = (a, b) => (de ? a : b);
const icon = (n) => path.join(__dirname, 'icons', n);

// ---- Fenster über allen Programmen
function area() {
  const d = store.load().screen === 'main' ? screen.getPrimaryDisplay() : screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  return d.workArea;
}
function makeWindow() {
  if (win) return;
  win = new BrowserWindow({
    ...area(), show: false, frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false, resizable: false, movable: false,
    minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, title: 'Avatar', icon: icon('icon.png'),
    ...(LINUX ? { type: 'notification' } : {}),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  if (!LINUX) win.setIgnoreMouseEvents(true, { forward: true });
  const c = win.webContents;
  const stay = (e) => { if (!mine(e.url)) { e.preventDefault(); link('auth'); } };
  c.on('will-navigate', stay);
  c.on('will-redirect', stay);
  c.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  c.on('did-fail-load', (_e, code, _d, _u, main) => { if (main && code !== -3) retry('offline'); });
  c.on('did-navigate', (_e, _u, code) => { if (code >= 400) retry(code === 404 ? 'missing' : 'offline'); else wait = 5; });
  c.on('render-process-gone', () => retry('offline'));
  c.on('console-message', (e) => {
    const f = /^\[avatar\] probe \d+ fps (\d+)/.exec(e.message);
    if (f) fps.push(+f[1]);
    if (TEST) fs.appendFileSync(path.join(TEST, 'page.log'), `${e.level} ${e.message}\n`);
  });
  win.on('close', (e) => { if (!app.quitting) { e.preventDefault(); win.hide(); } });
}
const mine = (u) => { try { return !!store.load().url && new URL(u).origin === store.load().url; } catch { return false; } };
function retry(why) {
  link(why);
  clearTimeout(loadT);
  loadT = setTimeout(load, wait * 1000);
  wait = Math.min(60, wait * 2);
}
async function load() {
  clearTimeout(loadT);
  if (!store.login() && await auth.system() && !TEST && boot.url !== store.load().url && store.load().url.startsWith('http://')) {
    // Die Mikrofon-Freigabe für http wird nur beim Start gelesen
    again(process.argv.slice(1)); app.quitting = true; return app.quit();
  }
  if (!store.load().url || !auth.ready()) {
    if (panel.here && store.load().system) loadT = setTimeout(load, 20000); // vielleicht meldet sich gleich jemand am Laptop an
    return link('auth');
  }
  makeWindow();
  link('wait');
  win.loadURL(store.load().url + '/avatar/screen').catch(() => {});
}
function link(s) {
  if (now.link === s) return;
  now.link = s;
  if (s !== 'up') { talking = false; micLight(false); if (now.open) shown(false); }
  listen(); menu(); changed();
}
function shown(on, focus) {
  clearTimeout(hideT);
  now.open = on;
  if (!win) return;
  if (!on) { hideT = setTimeout(() => { win.hide(); if (!LINUX) win.setIgnoreMouseEvents(true, { forward: true }); }, 420); return; }
  if (!win.isVisible()) {
    win.setBounds(area());
    if (LINUX) win.setShape([{ x: 0, y: 0, width: 1, height: 1 }]);
    win.showInactive();
    win.setAlwaysOnTop(true, 'screen-saver');
    win.moveTop();
  }
  if (focus) win.focus();
}
const send = (c, x) => win?.webContents.executeJavaScript(`window.avatarCommand?.(${JSON.stringify(c)},${JSON.stringify(x ?? null)})`, true).catch(() => {});
function run(c) {
  if (now.link === 'auth' || now.link === 'off') return settings();
  if (now.link !== 'up') send('net');
  if (c === 'type') shown(true, true);
  send(c);
}

const page = (e) => win && e.sender === win.webContents && mine(e.senderFrame?.url || '');
const CFG = ['display', 'layout', 'zoom', 'volume', 'quiet', 'talk', 'voice', 'voice_view', 'pipeline', 'live_voice', 'barge_in', 'follow_up', 'look', 'mic', 'wake'];
// Eigener Assistent: der gewählte, sonst einer, der so heißt wie dieser Bildschirm (zum Beispiel „PC“)
const pipeline = () => store.load().pipeline || now.pipelines.find(([, n]) => n.trim().toLowerCase() === store.load().display.trim().toLowerCase())?.[0] || '';
const pageConfig = () => JSON.stringify({ device: 'desktop', ...Object.fromEntries(CFG.map((k) => [k, store.load()[k]])), pipeline: pipeline() });

// ---- Aktivierungswort: gilt, solange das Mikrofon nicht stumm ist
let talking = false, hears = false, preferred = '';
function listen() {
  const c = store.load(), known = (w) => ears.WORDS.some(([k]) => k === w);
  const own = now.pipelines.find(([i]) => i === (pipeline() || preferred))?.[2];
  now.word = known(c.wake_word) ? c.wake_word : known(own) ? own : 'hey_jarvis';
  // Den Namen merken: War das Mikrofon kurz abgesteckt, kehrt das Aktivierungswort später zu ihm zurück
  const label = c.mic ? now.mics.find(([i]) => i === c.mic)?.[1] || c.mic_label : '';
  if (label !== c.mic_label) store.save({ mic_label: label });
  // „Hoch“: ein Treffer reicht
  ears.set(c.wake && now.link === 'up' ? { word: now.word, mic: label, threshold: c.wake_level, hits: c.wake_level < 0.5 ? 1 : ears.hits(now.word) } : null);
}
const word = () => ears.WORDS.find(([k]) => k === now.word)?.[1] || '';
const earText = () => ({ on: L(`Hört auf „${word()}“`, `Listening for “${word()}”`), mute: L('Mikrofon ist stumm', 'Microphone is muted'), mic: L('Kein Mikrofon gefunden', 'No microphone found'), model: L('Aktivierungswort konnte nicht geladen werden', 'Wake word could not be loaded') }[ears.state] || L('Aktivierungswort startet …', 'Wake word is starting …'));
function heard(score, loud) {
  if (TEST) fs.appendFileSync(path.join(TEST, 'state.log'), JSON.stringify({ heard: now.word, score, loud, talking }) + '\n');
  // Während eines Gesprächs hört der Avatar ohnehin zu
  if (talking || now.link !== 'up' || (!hears && now.open)) return;
  woken = true;
  send(hears ? 'wake' : 'toggle', hears ? JSON.stringify({ level: loud }) : null);
}
ipcMain.handle('page:config', (e) => (page(e) ? pageConfig() : '{}'));
ipcMain.handle('page:token', (e) => (page(e) ? auth.token() : null));
ipcMain.handle('page:wake', (e) => { if (page(e)) shown(true); });
ipcMain.on('page:hit', (e, on) => { if (page(e) && !LINUX && now.open) win.setIgnoreMouseEvents(!on, { forward: true }); });
ipcMain.on('page:face', (e, url) => { if (page(e) && url.startsWith('data:image/png')) { now.face = url; changed(); } });
// ---- Mikrofon-Licht: QuadCastSync (falls installiert) leuchtet während eines Gesprächs in eigener Farbe
let micOn = false;
function micLight(on) {
  if ((process.platform !== 'win32' && process.platform !== 'linux') || on === micOn) return;
  micOn = on;
  const where = process.platform === 'linux'
    ? ['/usr/bin/quadcast-sync', '/usr/local/bin/quadcast-sync']
    : [process.env.LOCALAPPDATA, process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean)
      .flatMap((d) => [path.join(d, 'Programs', 'QuadCastSync', 'QuadCastSync.exe'), path.join(d, 'QuadCastSync', 'QuadCastSync.exe')]);
  const exe = where.find((f) => { try { return fs.existsSync(f); } catch { return false; } });
  if (!exe) return;
  try { require('child_process').spawn(exe, ['avatar', on ? 'on' : 'off'], { detached: true, stdio: 'ignore', windowsHide: true }).unref(); } catch {}
}
app.on('before-quit', () => micLight(false));

ipcMain.on('page:state', (e, text) => {
  if (!page(e)) return;
  const s = JSON.parse(text);
  if ('open' in s) micLight(!!s.open && ('talk' in s ? !!s.talk : !!s.keys && s.state !== 'idle'));
  if (s.link) {
    link(s.link);
    // Home Assistant antwortet, der Avatar darin noch nicht (Neustart): Seite später neu laden
    clearTimeout(loadT);
    if (s.link === 'missing' || s.link === 'error') loadT = setTimeout(load, 20000);
  }
  if (s.refused) tray?.displayBalloon?.({ title: 'Avatar', content: L('Home Assistant ist gerade nicht erreichbar.', 'Home Assistant cannot be reached right now.'), iconType: 'info' });
  if (s.preferred) { preferred = s.preferred; hears = true; }
  if ('open' in s) talking = !!s.talk && s.state !== 'idle';
  if ('open' in s) setImmediate(bar);
  const mine0 = pipeline();
  for (const k of ['layouts', 'avatars', 'mics', 'pipelines']) if (s[k]) { now[k] = s[k]; if (k === 'mics' || k === 'pipelines') listen(); menu(); changed(); }
  if (pipeline() !== mine0) send('config', pageConfig());
  if (s.avatar) { now.name = now.avatars.find(([i]) => i === s.avatar)?.[1] || 'Avatar'; menu(); changed(); }
  if ('open' in s) {
    if (s.open || now.open) shown(s.open);
    if (s.open) {
      if (LINUX) win.setShape(s.full ? [{ x: 0, y: 0, width: win.getBounds().width, height: win.getBounds().height }] : s.rects.map(([x, y, width, height]) => ({ x, y, width, height })));
      else if (s.full) win.setIgnoreMouseEvents(false);
    }
  }
  if (TEST) test(s);
});

// ---- Statusleiste von RAIDPool OS: gleicher Inhalt wie das Tray-Menü
function bar() {
  const c = store.load();
  panel.tell({ v: 1, name: now.name, link: now.link, status: status(), open: now.open, talking, quiet: c.quiet, wake: c.wake, ear: c.wake && now.link === 'up' ? earText() : '', keys: { toggle: c.hotkey, type: c.hotkey_type } });
}
const ORDER = {
  toggle: () => run('toggle'), type: () => run('type'), close: () => run('close'), settings: () => settings(),
  quiet: () => change({ quiet: !store.load().quiet }), wake: () => change({ wake: !store.load().wake }), quit: () => { app.quitting = true; app.quit(); },
};

// ---- Der Schreibtisch sagt, was von den Fenstern wirklich zu sehen ist. Einmal je Fassung und bei Störungen steht das im Protokoll
// des eigenen Home Assistant: nur technische Angaben, keine Inhalte
const trouble = [], fps = [];
let noted = '';
app.on('child-process-gone', (_e, d) => { if (d.reason !== 'clean-exit' && trouble.length < 5) trouble.push(`${d.type} ${d.reason}`); });
async function seen(list) {
  if (!panel.here || now.link !== 'up') return;
  const shows = (w) => w.mapped && w.visible && w.opacity > 200 && w.rect[2] > 1 && w.rect[3] > 1;
  if (!list.length && !now.open) return;
  const bad = !list.length || !list.every(shows) || trouble.length > 0;
  const mark = app.getVersion() + (bad ? '!' : '');
  if (noted === mark || store.load().noted === mark) return;
  noted = mark;
  const gpu = app.getGPUFeatureStatus(), info = await app.getGPUInfo('complete').catch(() => null);
  const message = `Avatar ${app.getVersion()}, Fenster ${bad ? 'gestört' : 'in Ordnung'}: ` + JSON.stringify({ fenster: list, offen: now.open, ton: store.load().volume, bilder: fps.slice(-4), karte: info?.auxAttributes?.glRenderer, prozessor: SOFT, webgl: gpu.webgl, zeichnen: gpu.gpu_compositing, schirme: screen.getAllDisplays().map((d) => [d.bounds.width, d.bounds.height, d.scaleFactor]), abbrueche: trouble });
  try {
    const t = await auth.token();
    const r = t && await fetch(store.load().url + '/api/services/system_log/write', { method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify({ message, level: 'warning', logger: 'avatar.desktop' }), signal: AbortSignal.timeout(15000) });
    if (r?.ok) store.save({ noted: mark }); else noted = '';
  } catch { noted = ''; }
  if (bad) soften();
}
/** Neu starten und fortan auf dem Prozessor zeichnen. */
function soften() {
  if (!LINUX || SOFT || app.quitting || (TEST && !process.env.AVATAR_TEST_STAY)) return;
  store.save({ cpu: true });
  again(process.argv.slice(1)); app.quitting = true; app.quit();
}

// ---- Tray
const status = () => ({ up: L('Verbunden', 'Connected'), wait: L('Verbindet …', 'Connecting …'), offline: L('Home Assistant nicht erreichbar', 'Home Assistant not reachable'), missing: L('Avatar-Integration ab 0.4.0 fehlt', 'Avatar integration 0.4.0 missing'), error: L('Fehler bei der Verbindung', 'Connection error') }[now.link] || L('Anmelden …', 'Sign in …'));
function menu() {
  bar();
  if (!tray) return;
  const c = store.load();
  const set = (p) => () => change(p);
  tray.setToolTip(`${now.name} · ${status()}${c.quiet ? L(' · Meldungen pausiert', ' · messages paused') : ''}`);
  tray.setImage(icon(now.link === 'up' && !c.quiet ? 'tray.png' : 'tray-off.png'));
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: L(`Mit ${now.name} sprechen`, `Talk to ${now.name}`), accelerator: (!LINUX && c.hotkey) || undefined, registerAccelerator: false, click: () => run('toggle') },
    { label: L('Schreiben', 'Type'), accelerator: (!LINUX && c.hotkey_type) || undefined, registerAccelerator: false, click: () => run('type') },
    { type: 'separator' },
    { label: L('Ansicht', 'Appearance'), submenu: [['auto', L('Home Assistant entscheidet', 'Home Assistant decides')], ...now.layouts].flatMap(([k, n], i) => [...(i === 1 ? [{ type: 'separator' }] : []), { label: n, type: 'radio', checked: c.layout === k, click: set({ layout: k }) }]) },
    { label: L('Meldungen pausieren', 'Pause messages'), type: 'checkbox', checked: c.quiet, click: set({ quiet: !c.quiet }) },
    { label: c.wake && now.link === 'up' ? earText() : L('Auf Aktivierungswort hören', 'Listen for wake word'), type: 'checkbox', checked: c.wake, click: set({ wake: !c.wake }) },
    { type: 'separator' },
    { label: status(), enabled: now.link !== 'up' && now.link !== 'wait', click: () => settings() },
    { label: L('Einstellungen …', 'Settings …'), click: () => settings() },
    ...(false ? [{ label: '', click: install }] : []),
    ...(canUpdate() ? [{ label: update ? L(`Update auf ${update} installieren`, `Install update ${update}`) : L(`Nach Updates suchen (Version ${app.getVersion()})`, `Check for updates (version ${app.getVersion()})`), click: () => look(true) },
      { label: L('Updates automatisch installieren', 'Install updates automatically'), type: 'checkbox', checked: !!c.auto_update, click: set({ auto_update: !c.auto_update }) }] : []),
    { label: L('Beenden', 'Quit'), click: () => { app.quitting = true; app.quit(); } },
  ]));
}

// ---- Einstellungen
function settings() {
  if (prefs) { if (prefs.isMinimized()) prefs.restore(); prefs.show(); return prefs.focus(); }
  prefs = new BrowserWindow({ width: 720, height: 780, minWidth: 460, minHeight: 420, title: L('Avatar – Einstellungen', 'Avatar – Settings'), icon: icon('icon.png'), autoHideMenuBar: true, backgroundColor: '#15181d', webPreferences: { preload: path.join(__dirname, 'settings-preload.js'), sandbox: true, spellcheck: false } });
  prefs.webContents.on('will-navigate', (e) => e.preventDefault());
  prefs.loadFile('settings.html');
  prefs.on('closed', () => { prefs = null; keys(); });
}
const level = () => ({ mic: ears.mic, level: ears.level, ago: ears.at ? Math.round((Date.now() - ears.at) / 1000) : -1, need: store.load().wake_level });
ears.onLevel = () => prefs?.webContents.send('set:level', level());
const snapshot = () => { const { login, ...c } = store.load(); return { config: c, signedIn: !!login || auth.shared(), now: { ...now, ear: c.wake && now.link === 'up' ? earText() : '', words: ears.WORDS, level: level() }, de, version: app.getVersion(), update, failed, linux: LINUX, canUpdate: canUpdate() }; };
const changed = () => prefs?.webContents.send('set:change', snapshot());
const own = (e) => prefs && e.sender === prefs.webContents;
function change(patch) {
  if ('mic' in patch) patch = { ...patch, mic_label: '' };
  const clean = Object.fromEntries(Object.entries(patch).filter(([k]) => k in store.DEFAULTS && k !== 'url'));
  const old = store.load().display;
  store.save(clean);
  if ('autostart' in clean) autostart();
  if ('hotkey' in clean || 'hotkey_type' in clean) keys();
  if (clean.display && clean.display !== old) load(); else send('config', pageConfig());
  listen(); menu(); changed();
}
ipcMain.handle('set:get', (e) => (own(e) ? snapshot() : null));
ipcMain.handle('set:save', (e, p) => { if (own(e)) change(p); });
ipcMain.handle('set:keys', (e, on) => { if (own(e)) (on ? keys() : globalShortcut.unregisterAll()); });
ipcMain.handle('set:run', (e, c) => { if (own(e) && c === 'update') return look(true); if (own(e) && ['toggle', 'type', 'test', 'close'].includes(c)) { if (c === 'test') send('test'); else run(c); } });
ipcMain.handle('set:logout', async (e) => { if (!own(e)) return; await auth.logout(); win?.webContents.loadURL('about:blank').catch(() => {}); link('auth'); changed(); });
ipcMain.handle('set:login', async (e, url) => {
  if (!own(e) || busy) return;
  busy = true; failed = ''; changed();
  const before = store.load().url;
  try {
    const origin = await auth.probe(url);
    await auth.login(origin, prefs);
    // Die Mikrofon-Freigabe für http wird nur beim Start gelesen
    if (origin !== before && origin.startsWith('http://')) { again(process.argv.slice(1).filter((a) => a !== '--hidden').concat('--settings')); app.quitting = true; return app.quit(); }
    load();
  } catch (err) { failed = err.message; } finally { busy = false; changed(); }
});

function keys() {
  globalShortcut.unregisterAll();
  const c = store.load(), bad = [];
  for (const [k, what] of [[c.hotkey, 'toggle'], [c.hotkey_type, 'type']]) {
    if (!k) continue;
    let ok = false;
    try { ok = globalShortcut.register(k, () => run(what)); } catch { /* unbekannte Taste */ }
    if (!ok) bad.push(k);
  }
  now.keyError = bad.join(', ');
  changed();
}

function autostart() {
  if (!app.isPackaged) return;
  const on = store.load().autostart;
  if (!LINUX) return app.setLoginItemSettings({ openAtLogin: on, args: ['--hidden'] });
  const dir = path.join(app.getPath('appData'), 'autostart'), f = path.join(dir, 'avatar-desktop.desktop');
  fs.mkdirSync(dir, { recursive: true });
  // RAIDPool OS bringt einen eigenen Autostart mit, den nur ein Eintrag gleichen Namens abschaltet
  if (!on) return fs.writeFileSync(f, '[Desktop Entry]\nType=Application\nName=Avatar\nHidden=true\n');
  fs.writeFileSync(f, `[Desktop Entry]\nType=Application\nName=Avatar\nExec="${process.env.APPIMAGE || process.execPath}" ${X11} --hidden\nIcon=avatar-desktop\nX-GNOME-Autostart-enabled=true\n`);
}

// ---- Updates wie bei RAIDPool: beim Start und alle 6 Stunden prüfen, auf Wunsch still installieren
let upd = null, asked = false;
const canUpdate = () => app.isPackaged && !TEST && !(LINUX && !process.env.APPIMAGE); // unter Linux erneuert sich nur das AppImage
function install() {
  if (!update || !upd) return;
  app.quitting = true;
  upd.quitAndInstall(true, true);
}
function tell(title, body, click) {
  const { Notification } = require('electron');
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, icon: icon('icon.png'), silent: true });
  if (click) n.on('click', click);
  n.show();
}
function updates() {
  if (!canUpdate()) return;
  upd = require('electron-updater').autoUpdater;
  upd.autoInstallOnAppQuit = true;
  upd.on('checking-for-update', () => { now.upd = 'check'; changed(); });
  upd.on('update-not-available', () => {
    now.upd = 'none'; changed();
    if (asked) { asked = false; tell('Avatar ist aktuell', L(`Version ${app.getVersion()} ist die neueste.`, `Version ${app.getVersion()} is the latest.`)); }
  });
  upd.on('download-progress', (p) => { now.upd = 'load'; now.pct = Math.round(p.percent || 0); changed(); });
  upd.on('update-downloaded', (i) => {
    update = i.version; now.upd = 'ready'; asked = false; menu(); changed();
    // still installieren, wenn gerade kein Gespräch läuft und die Einstellungen zu sind
    if (store.load().auto_update && !now.open && !prefs) return install();
    tell(L('Update verfügbar', 'Update available'), L(`Avatar ${i.version} ist da – hier klicken zum Installieren.`, `Avatar ${i.version} is ready – click to install.`), install);
  });
  upd.on('error', (e) => { now.upd = asked ? 'error' : ''; if (asked) tell(L('Update fehlgeschlagen', 'Update failed'), String(e?.message || e).slice(0, 160)); asked = false; changed(); });
  setTimeout(look, 20000);
  setInterval(look, 6 * 3600 * 1000);
}
function look(byHand) {
  if (!upd) return;
  if (update) return byHand && install();
  asked = !!byHand;
  upd.checkForUpdates().catch(() => {});
}

// Selbsttest beim Bauen: Meldung abwarten, Bild speichern, beenden
let tested = false, woken = false;
function test(s) {
  fs.appendFileSync(path.join(TEST, 'state.log'), JSON.stringify(s) + '\n');
  if (!s.open || tested) return;
  tested = true;
  setTimeout(async () => {
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(TEST, 'avatar.png'), img.toPNG());
    settings();
    setTimeout(async () => {
      // echte Tastendrücke: kommt im Adressfeld etwas an?
      const js = (c) => prefs.webContents.executeJavaScript(c);
      prefs.focus();
      await js("document.querySelector('#url').focus();document.querySelector('#url').select()");
      for (const keyCode of ['h', 'a']) for (const type of ['keyDown', 'char', 'keyUp']) prefs.webContents.sendInputEvent({ type, keyCode });
      await new Promise((r) => setTimeout(r, 800));
      const typed = await js("document.querySelector('#url').value");
      fs.writeFileSync(path.join(TEST, 'settings.png'), (await prefs.webContents.capturePage()).toPNG());
      // Der Prüfton sagt das Aktivierungswort: beginnt dann ein Gespräch?
      for (let i = 0; i < 80 && !woken; i++) await new Promise((r) => setTimeout(r, 500));
      await new Promise((r) => setTimeout(r, 1500));
      fs.writeFileSync(path.join(TEST, 'wake.png'), (await win.webContents.capturePage()).toPNG());
      fs.writeFileSync(path.join(TEST, 'result.json'), JSON.stringify({ woken, talking, ear: ears.state, earInfo: ears.info, pipeline: pipeline(), word: now.word, visible: win.isVisible(), bounds: win.getBounds(), top: win.isAlwaysOnTop(), link: now.link, tray: !!tray, layouts: now.layouts.length, keyError: now.keyError, typed, opaque: Math.max(...img.resize({ width: 8, height: 8 }).toBitmap().subarray(0, 4)) }));
      if (!process.env.AVATAR_TEST_STAY) { app.quitting = true; app.quit(); }
    }, 2500);
  }, 8000);
}

app.on('second-instance', (_e, argv) => { const c = order(argv); if (c) run(c); else settings(); });
app.on('window-all-closed', () => {});
app.on('before-quit', () => { app.quitting = true; ears.close(); panel.close(); });
app.on('will-quit', () => globalShortcut.unregisterAll());
app.whenReady().then(() => {
  de = app.getLocale().startsWith('de');
  Menu.setApplicationMenu(null);
  // Nur die Avatar-Seite darf das Mikrofon benutzen, sonst niemand irgendetwas
  // … und das unsichtbare Fenster für das Aktivierungswort
  const may = (wc, perm, origin) => (ears.is(wc) && perm === 'media') || (!!win && wc === win.webContents && mine(origin || '') && ['media', 'speaker-selection'].includes(perm));
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb, d) => cb(may(wc, perm, d.requestingUrl) && !(d.mediaTypes || []).includes('video')));
  session.defaultSession.setPermissionCheckHandler((wc, perm, origin) => may(wc, perm, origin));
  // Ohne 3D über die Grafikkarte gäbe es keine Figur. Erst nach gpu-info-update stimmt die Auskunft, vorher heißt es immer „aus“
  if (LINUX && !SOFT) { let t; app.on('gpu-info-update', () => { clearTimeout(t); t = setTimeout(() => { if (/^(disabled|unavailable)/.test(app.getGPUFeatureStatus().webgl || '')) soften(); }, 2500); }); }
  tray = new Tray(icon('tray-off.png'));
  tray.on('click', () => run('toggle'));
  ears.init(heard, () => { menu(); changed(); });
  panel.open((what, m) => (what === 'seen' ? Array.isArray(m.list) && seen(m.list.slice(0, 6)) : ORDER[what]?.()));
  menu(); keys(); autostart(); updates(); load();
  powerMonitor.on('resume', () => setTimeout(() => { ears.again(); if (now.link === 'up') send('net'); else load(); }, 3000));
  // In RAIDPool OS startet er still mit, das Symbol in der Statusleiste führt zur Anmeldung
  if ((!store.login() && !(panel.here && process.argv.includes('--hidden'))) || process.argv.includes('--settings')) settings();
  const c = order(process.argv);
  if (c) setTimeout(() => run(c), 4000);
});
