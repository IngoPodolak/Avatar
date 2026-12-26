/* global app */
let S, recording, draft, waiting = false;
const $ = (s) => document.querySelector(s);
const L = (a, b) => (S.de ? a : b);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter((k) => k != null && k !== false)); return e; };
const row = (title, hint, input) => el('label', {}, el('span', {}, title, hint ? el('small', {}, hint) : null), input);
const save = (k, v) => app.save({ [k]: v });
const pick = (k, list, hint, title) => {
  const s = el('select', { onchange: () => save(k, typeof S.config[k] === 'number' ? Number(s.value) : s.value) }, ...list.map(([v, n]) => el('option', { value: v, selected: String(v) === String(S.config[k]) }, n)));
  return row(title, hint, s);
};
const check = (k, title, hint) => { const i = el('input', { type: 'checkbox', checked: !!S.config[k], onchange: () => save(k, i.checked) }); return row(title, hint, i); };
const range = (k, title, min, max, step) => {
  const v = el('small', {}, S.config[k] + ' %');
  const i = el('input', { type: 'range', min, max, step, value: S.config[k], oninput: () => { v.textContent = i.value + ' %'; }, onchange: () => save(k, Number(i.value)) });
  return el('label', {}, el('span', {}, title, v), i);
};
const NAMES = { CommandOrControl: ['Strg', 'Ctrl'], Alt: ['Alt', 'Alt'], Shift: ['Umschalt', 'Shift'], Super: ['Win', 'Win'], Space: ['Leertaste', 'Space'] };
const nice = (k) => (k ? k.split('+').map((p) => NAMES[p]?.[S.de ? 0 : 1] || p).join(' + ') : L('Keine', 'None'));
function keyField(k, title) {
  const b = el('button', { className: 'k', textContent: nice(S.config[k]) });
  const end = () => { recording = null; b.classList.remove('on'); removeEventListener('keydown', down, true); app.keys(true); };
  const down = (e) => {
    e.preventDefault(); e.stopPropagation();
    if (e.key === 'Escape') { end(); b.textContent = nice(S.config[k]); return; }
    if (e.key === 'Backspace' || e.key === 'Delete') { end(); return save(k, ''); }
    const mods = [e.ctrlKey && 'CommandOrControl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super'].filter(Boolean);
    const m = /^Key([A-Z])$|^Digit(\d)$|^(F\d{1,2})$/.exec(e.code), key = m ? m[1] || m[2] || m[3] : e.code === 'Space' ? 'Space' : '';
    b.textContent = nice([...mods, key].filter(Boolean).join('+')) + (key ? '' : ' + …');
    if (key && (mods.length || m?.[3])) { end(); save(k, [...mods, key].join('+')); }
  };
  b.onclick = (e) => { e.preventDefault(); if (recording) return; recording = k; b.classList.add('on'); b.textContent = L('Tasten drücken … (Entf = keine)', 'Press keys … (Del = none)'); app.keys(false); addEventListener('keydown', down, true); };
  return row(title, null, b);
}
const ERR = () => ({
  empty: L('Bitte die Adresse eintragen.', 'Please enter the address.'),
  unreachable: L('Unter dieser Adresse antwortet Home Assistant nicht.', 'Home Assistant does not answer at this address.'),
  missing: L('Home Assistant antwortet, aber die Integration „Avatar“ fehlt oder ist älter als 0.4.0.', 'Home Assistant answers, but the “Avatar” integration is missing or older than 0.4.0.'),
  cancelled: L('Die Anmeldung wurde abgebrochen.', 'Sign-in was cancelled.'),
});
// Was das Aktivierungswort gerade hört: Mikrofon und wie gut es zuletzt gepasst hat
const lvl = (x) => {
  if (!x?.mic) return '';
  const p = (v) => Math.round(v * 100) + ' %';
  return L('Lauscht über: ', 'Listening on: ') + x.mic + ' · ' + (x.ago < 0 ? L('noch nichts Ähnliches gehört', 'nothing similar heard yet') : L(`zuletzt ${p(x.level)} Übereinstimmung, nötig sind ${p(x.need)}`, `last match ${p(x.level)}, needs ${p(x.need)}`));
};
function draw() {
  const c = S.config, n = S.now, up = n.link === 'up', active = document.activeElement?.id === 'url', caret = active ? $('#url').selectionStart : 0;
  const state = { up: L('Verbunden mit ', 'Connected to ') + c.url.replace(/^https?:\/\//, ''), wait: L('Verbindet …', 'Connecting …'), offline: L('Home Assistant ist nicht erreichbar, neuer Versuch läuft', 'Home Assistant is not reachable, retrying'), missing: ERR().missing }[n.link] || L('Noch nicht angemeldet', 'Not signed in yet');
  const url = el('input', { id: 'url', value: draft ?? c.url, placeholder: 'homeassistant.local', spellcheck: false, oninput: () => { draft = url.value; }, onkeydown: (e) => { if (e.key === 'Enter') go(); } });
  const go = () => { if (waiting) return; waiting = true; S.failed = ''; draft = url.value; draw(); app.login(draft).finally(() => { waiting = false; if (S.signedIn) draft = undefined; draw(); }); };
  $('#m').replaceChildren(
    el('header', {}, n.face ? el('img', { src: n.face, alt: '' }) : el('i'), el('div', {}, el('h1', {}, n.name), el('p', { className: up ? 'ok' : 'bad' }, state))),
    el('section', {}, el('h2', {}, 'Home Assistant'),
      el('div', { className: 'url' }, url, el('button', { id: 'go', className: S.signedIn ? '' : 'p', disabled: waiting, onclick: go }, waiting ? L('Einen Moment …', 'One moment …') : S.signedIn ? L('Neu anmelden', 'Sign in again') : L('Anmelden', 'Sign in'))),
      S.failed ? el('p', { className: 'err', role: 'alert' }, ERR()[S.failed] || S.failed) : null,
      S.signedIn ? null : el('p', { className: 'h' }, L('Es öffnet sich die normale Anmeldeseite von Home Assistant. Danach bleibt die App verbunden.', 'The normal Home Assistant sign-in page opens. The app stays connected afterwards.')),
      S.signedIn ? el('div', { className: 'r' }, el('button', { onclick: () => app.logout() }, L('Abmelden', 'Sign out')), el('button', { disabled: !up, onclick: () => app.run('test') }, L('Testmeldung zeigen', 'Show test message')), el('button', { className: 'p', disabled: !up, onclick: () => app.run('toggle') }, L('Sprechen', 'Talk'))) : null),
    S.signedIn && el('section', {}, el('h2', {}, L('Anzeige', 'Display')),
      (() => { const i = el('input', { value: c.display, spellcheck: false, onchange: () => i.value.trim() && save('display', i.value.trim()) }); return row(L('Name des Bildschirms', 'Display name'), L('Damit sprechen Automationen diesen PC an', 'Automations address this PC with it'), i); })(),
      pick('layout', [['auto', L('Home Assistant entscheidet', 'Home Assistant decides')], ...n.layouts], L('Dynamisch nach den Regeln im Avatar Studio oder fest', 'Dynamic by the rules in Avatar Studio, or fixed'), L('Ansicht', 'Appearance')),
      pick('voice_view', [['avatar', L('Nur den Avatar', 'Only the avatar')], ['text', L('Avatar mit Text und Reglern', 'Avatar with text and controls')]], null, L('Beim Sprechen und bei Meldungen', 'While talking and for messages')),
      pick('look', [['dark', L('Dunkel', 'Dark')], ['light', L('Hell', 'Light')]], null, L('Aussehen', 'Look')),
      pick('screen', [['mouse', L('Wo gerade die Maus ist', 'Where the mouse is')], ['main', L('Hauptbildschirm', 'Main monitor')]], null, L('Monitor', 'Monitor')),
      range('zoom', L('Größe', 'Size'), 60, 160, 10), range('volume', L('Lautstärke', 'Volume'), 0, 100, 5),
      check('quiet', L('Meldungen pausieren', 'Pause messages'), L('Gespräche gehen weiterhin', 'Conversations still work'))),
    S.signedIn && el('section', {}, el('h2', {}, L('Gespräch', 'Conversation')),
      pick('talk', [['normal', L('Normal (Frage, dann Antwort)', 'Normal (question, then answer)')], ['live', L('Gemini Live (freies Gespräch)', 'Gemini Live (free conversation)')]], null, L('Gesprächsart', 'Conversation type')),
      pick('pipeline', [['', L('Bevorzugter Assistent', 'Preferred assistant')], ...n.pipelines], L(`Ohne Auswahl gilt ein Assistent mit dem Namen „${c.display}“, falls es ihn gibt`, `Without a choice, an assistant named “${c.display}” is used if there is one`), L('Assistent', 'Assistant')),
      c.talk === 'live' ? check('barge_in', L('Dazwischenreden erlauben', 'Allow interrupting'), L('Ausschalten, falls er sich selbst hört', 'Turn off if it hears itself')) : pick('voice', [['avatar', L('Stimme des Avatars', 'Avatar voice')], ['assistant', L('Stimme des Assistenten', 'Assistant voice')], ['none', L('Stumm', 'Silent')]], null, L('Stimme', 'Voice')),
      pick('mic', [['', L('Standard', 'Default')], ...n.mics], null, L('Mikrofon', 'Microphone'))),
    S.signedIn && el('section', {}, el('h2', {}, L('Aktivierungswort', 'Wake word')),
      check('wake', L('Auf das Aktivierungswort hören', 'Listen for the wake word'), L('Immer, solange das Mikrofon nicht stumm ist. Erkannt wird auf diesem PC; bis dahin verlässt kein Ton das Gerät.', 'Always, unless the microphone is muted. Detected on this PC; no sound leaves it before that.')),
      c.wake ? pick('wake_word', [['', L('Wie beim Assistenten eingestellt', 'As set for the assistant')], ...(n.words || [])], null, L('Wort', 'Word')) : null,
      c.wake ? pick('wake_level', [[0.35, L('Hoch (hört leichter, eher Fehlalarme)', 'High (hears easily, more false alarms)')], [0.5, 'Normal'], [0.75, L('Niedrig', 'Low')]], null, L('Empfindlichkeit', 'Sensitivity')) : null,
      n.ear ? el('p', { className: 'h' }, n.ear) : null,
      n.ear ? el('p', { className: 'h', id: 'lvl' }, lvl(n.level)) : null),
    el('section', {}, el('h2', {}, 'PC'),
      keyField('hotkey', L('Taste zum Sprechen', 'Key to talk')), keyField('hotkey_type', L('Taste zum Schreiben', 'Key to type')),
      n.keyError ? el('p', { className: 'err' }, L('Schon von einem anderen Programm belegt: ', 'Already used by another program: ') + nice(n.keyError)) : null,
      S.linux ? el('p', { className: 'h' }, L('Unter Wayland lege die Taste in den Systemeinstellungen an, Befehl: avatar-desktop --talk', 'On Wayland, set the key in your system settings, command: avatar-desktop --talk')) : null,
      check('autostart', L('Mit dem PC starten', 'Start with the PC')),
      el('p', { className: 'h' }, 'Version ' + S.version)),
    S.canUpdate && el('section', {}, el('h2', {}, 'Updates'),
      check('auto_update', L('Updates automatisch installieren', 'Install updates automatically'), L('Beim Start und alle 6 Stunden prüfen, installieren wenn gerade nichts offen ist', 'Checked at start and every 6 hours, installed when nothing is open')),
      el('div', { className: 'r' }, el('button', { className: S.update ? 'p' : '', disabled: ['check', 'load'].includes(n.upd), onclick: () => app.run('update') }, S.update ? L(`Update auf ${S.update} installieren`, `Install update ${S.update}`) : L('Nach Updates suchen', 'Check for updates'))),
      el('p', { className: 'h' }, { check: L('Suche nach Updates …', 'Checking for updates …'), load: L(`Lade Update … ${n.pct || 0} %`, `Downloading update … ${n.pct || 0} %`), none: L(`Version ${S.version} ist die neueste.`, `Version ${S.version} is the latest.`), ready: L('Das Update ist geladen. Die App startet nach der Installation neu.', 'The update is ready. The app restarts after installing.'), error: L('Die Suche nach Updates hat nicht geklappt.', 'Checking for updates failed.') }[n.upd] || '')),
  );
  for (const x of [...$('#m').childNodes]) if (x.nodeType === 3) x.remove();
  if (active) { url.focus(); url.setSelectionRange(caret, caret); }
}
app.get().then((s) => { S = s; document.documentElement.lang = s.de ? 'de' : 'en'; draw(); });
app.onLevel((x) => { if (S) S.now.level = x; const e = $('#lvl'); if (e) e.textContent = lvl(x); });
app.onChange((s) => { S = s; if (!recording) draw(); });
