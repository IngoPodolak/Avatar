// Einstellungen der App. Die Anmeldung wird mit dem Schlüsselspeicher des Betriebssystems verschlüsselt.
const { app, safeStorage } = require('electron');
const fs = require('fs');
const path = require('path');

const DEFAULTS = {
  url: '', display: 'pc', layout: 'auto', zoom: 100, volume: 100, screen: 'mouse', quiet: false,
  talk: 'normal', voice: 'avatar', voice_view: 'avatar', pipeline: '', live_voice: '', barge_in: true,
  follow_up: true, look: 'dark', mic: '', mic_label: '', wake: true, wake_word: '', wake_level: 0.5, hotkey: 'CommandOrControl+Alt+A', hotkey_type: '', autostart: true, auto_update: true, system: true, soft: false, noted: '',
};
const file = () => path.join(app.getPath('userData'), 'config.json');
let data;

function load() {
  if (data) return data;
  try { data = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(file(), 'utf8')) }; } catch { data = { ...DEFAULTS }; }
  return data;
}
function save(patch) {
  Object.assign(load(), patch);
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  fs.writeFileSync(file() + '.neu', JSON.stringify(data, null, 1), { mode: 0o600 });
  fs.renameSync(file() + '.neu', file());
  return data;
}
function login() {
  const s = load().login;
  if (!s) return null;
  try { return s.safe ? safeStorage.decryptString(Buffer.from(s.value, 'base64')) : s.value; } catch { return null; }
}
function setLogin(token) {
  if (!token) return save({ login: null });
  const safe = safeStorage.isEncryptionAvailable();
  return save({ login: { safe, value: safe ? safeStorage.encryptString(token).toString('base64') : token } });
}
module.exports = { load, save, login, setLogin, DEFAULTS };
