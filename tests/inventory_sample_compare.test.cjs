// 5.4.6 (P-HOME QA): the add-on and backup notes say why the list is missing
// and offer a retry only when one can help; the Integration status says how
// old the shown sample is; the overview explains why Settings → System →
// Storage shows other numbers for the same disk. The disk numbers below are
// the P-HOME readback of 2026-12-16 (Supervisor /host/info, /host/disks/default/usage
// and ha_storage_monitor/status of the same moment).
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { JSDOM } = require('jsdom');

const SOURCE = readFileSync(join(__dirname, '..', 'ha-storage-monitor.js'), 'utf8');
const TOTAL = 491464019968, USED = 142423265280, FREE = 329029259264, RESERVED = 20011495424;

function card(language, components = []) {
  const dom = new JSDOM('', { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/' });
  dom.window.console.info = () => {}; dom.window.console.warn = () => {}; dom.window.console.debug = () => {};
  dom.window.eval(SOURCE);
  const el = dom.window.document.createElement('ha-storage-monitor');
  el.setConfig({ show_support: false });
  el._hass = { language, user: { id: 'qa', is_admin: true }, config: { components, time_zone: 'UTC' }, locale: { language, time_format: '24' }, states: {} };
  el._lang = language;
  return { dom, el };
}
const native = { source: 'local_fs_samples', unit: 'GB', diskTotal: TOTAL / 1e9, diskUsed: USED / 1e9, diskFree: FREE / 1e9, diskReserved: RESERVED / 1e9 };
const supervisor = { source: 'supervisor', unit: 'GiB', diskTotal: 457.7, diskUsed: 132.6, diskFree: 306.4 };

for (const language of ['en', 'pl']) test(`list notes tell the real cause in ${language}`, () => {
  const pl = language === 'pl';
  for (const [components, kind, expected] of [
    [['hassio'], 'addons', pl ? /Ta karta odczytuje tylko dysk z .+; nie wylicza dodatków\. Znajdziesz je w menu Ustawienia → Aplikacje \(w starszych wersjach: Dodatki\)\./ : /This card reads only the disk from .+; it does not list add-ons\. They are in Settings → Apps \(Add-ons in older Home Assistant\)\./],
    [[], 'addons', pl ? /Ta instalacja nie ma Supervisora/ : /This installation has no Supervisor/],
    [['hassio'], 'backups', pl ? /; nie wylicza kopii zapasowych\. Kopie zapasowe znajdziesz w menu Ustawienia → System → Kopie zapasowe\./ : /; it does not list backups\. Your backups are in Settings → System → Backups\./],
    [[], 'backups', pl ? /tylko z Supervisora .* Ustawienia → System → Kopie zapasowe\./ : /only from the Supervisor .* Settings → System → Backups\./],
  ]) {
    const { dom, el } = card(language, components);
    try {
      for (const source of ['local_fs_samples', 'ha_entities']) {
        const html = el._inventoryNote(kind, { source });
        assert.match(dom.window.document.createRange().createContextualFragment(html).textContent, expected, `${source} ${kind} ${components}`);
        assert.doesNotMatch(html, /Refresh|Odśwież|data-smon-retry/, 'Refresh cannot load these lists');
      }
    } finally { dom.window.close(); }
  }
  const { dom, el } = card(language, ['hassio']);
  try {
    for (const kind of ['addons', 'backups']) assert.match(el._inventoryNote(kind, { source: 'supervisor' }), /data-smon-retry/, 'a failed Supervisor read can be retried');
  } finally { dom.window.close(); }
});

test('the retry button reads again', async () => {
  const dom = new JSDOM('', { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/' });
  try {
    dom.window.console.warn = () => {}; dom.window.console.info = () => {};
    dom.window.eval(SOURCE);
    const el = dom.window.document.createElement('ha-storage-monitor');
    el.setConfig({ show_support: false, default_tab: 'backups' });
    dom.window.document.body.append(el);
    el.hass = { language: 'en', user: { id: 'qa', is_admin: true }, config: { components: ['hassio'] }, connection: { connected: true }, states: {}, callWS: async () => { throw new Error('offline'); } };
    let reads = 0; el._refreshStorageData = () => { reads++; };
    el._storageData = { ...supervisor, addons: [], backups: [], backupsAvailable: false, addonsAvailable: false, categories: [] };
    el._activeTab = 'backups'; el._loading = false; el._doUpdateContent();
    const button = el.shadowRoot.querySelector('[data-smon-retry]');
    assert.ok(button);
    button.click();
    assert.equal(reads, 1);
  } finally { dom.window.close(); }
});

for (const language of ['en', 'pl']) test(`the Integration status says how old the sample is in ${language}`, () => {
  const { dom, el } = card(language);
  try {
    const now = Date.now(), measured = (now - 12 * 60000 - 5000) / 1000;
    const text = el._nativeSampleAge(measured);
    assert.match(text, language === 'pl' ? /Pomiar sprzed 12 min \(\d\d:\d\d\)\. Odśwież odczytuje ostatni pomiar; nowy powstaje co 30 minut, następny około \d\d:\d\d\./
      : /Measurement from 12 min ago \(.+\)\. Refresh reads the latest measurement; a new one is taken every 30 minutes, next around .+\./);
    const late = el._nativeSampleAge((now - 40 * 60000) / 1000);
    assert.match(late, language === 'pl' ? /następny przy najbliższym sprawdzeniu co 30 minut\./ : /the next one at the next 30-minute check\./);
    assert.equal(el._nativeSampleAge(null), '');
  } finally { dom.window.close(); }
});

for (const language of ['en', 'pl']) test(`the overview explains the numbers of Settings → System → Storage in ${language}`, () => {
  const { dom, el } = card(language);
  try {
    const text = html => dom.window.document.createRange().createContextualFragment(html).textContent;
    // HA: used = total - free = 162.4 GB of 491.5 GB, 33 %; free 306.4 GiB shown as "GB".
    // This card: used 142.4 GB, 29 %; free 329.0 GB; reserved 20.0 GB.
    const n = text(el._haStorageComparison(native));
    assert.match(n, language === 'pl'
      ? /^W menu Ustawienia → System → Pamięć masowa Home Assistant liczy 20,0 GB zarezerwowane dla systemu jako zajęte, więc pokazuje 33% zajętości\. Podaje też rozmiary w jednostkach binarnych: 329,0 GB wolne tutaj to tam 306,4 GB\.$/
      : /^Settings → System → Storage in Home Assistant counts the 20\.0 GB reserved for the system as used, so it shows 33% used\. It also gives sizes in binary units: 329\.0 GB free here is 306\.4 GB there\.$/);
    const s = text(el._haStorageComparison(supervisor));
    assert.match(s, language === 'pl' ? /liczy 18,7 GiB zarezerwowane .* 33% zajętości\.$/ : /counts the 18\.7 GiB reserved .* 33% used\.$/);
    // The numbers are from one reading; the note says which.
    const measuredAt = Date.UTC(2026, 11, 22, 14, 5);
    for (const d of [native, supervisor])
      assert.match(text(el._haStorageComparison({ ...d, measuredAt })), language === 'pl'
        ? / Liczby pochodzą z odczytu z godziny \d\d:05; Home Assistant może już pokazywać nowsze\.$/
        : / These numbers come from the reading taken at \d\d:05; Home Assistant may show newer ones\.$/);
    assert.doesNotMatch(s, /binary|binarnych/, 'the Supervisor read already uses GiB');
    assert.equal(el._haStorageComparison({ ...native, diskReserved: 0 }), '');
    assert.equal(el._haStorageComparison({ source: 'ha_entities', unit: 'GB', diskTotal: 100, diskUsed: 50, diskFree: 40 }), '');
    assert.match(el._renderOverview({ ...native, hostname: '/config', usedPercent: 29, categories: [], osVersion: 'N/A' }), /data-smon-ha-compare/);
  } finally { dom.window.close(); }
});

// Round 3: the Add-ons and Backups tabs in the three variants, and no N/A in Polish.
const text = (dom, html) => dom.window.document.createRange().createContextualFragment(html).textContent.replace(/\s+/g, ' ').trim();
const unread = { addons: [], backups: [], integrations: [], addonsAvailable: false, backupsAvailable: false, integrationsAvailable: false };
const supervisorData = { ...supervisor, addonsAvailable: true, backupsAvailable: true, integrationsAvailable: true,
  addons: [{ slug: 'core_ssh', name: 'SSH', state: 'started', version: '9.0', size: 0, measured: false }, { slug: 'x', name: 'X', state: '', version: '', size: 0, measured: false }],
  integrations: [{ domain: 'hue', title: 'Hue', source: 'user', state: 'loaded' }, { domain: 'met', title: 'Met', source: '', state: '' }],
  backups: [{ slug: 'b1', name: 'Nightly', size: 0, measured: false, date: '2026-12-16T03:00:00Z', type: '' }] };

for (const language of ['en', 'pl']) test(`Add-ons and Backups tabs show one explanation and no empty headings in ${language}`, () => {
  for (const [components, source] of [[['hassio'], 'local_fs_samples'], [[], 'local_fs_samples'], [['hassio'], 'ha_entities']]) {
    const { dom, el } = card(language, components);
    try {
      const d = { ...native, ...unread, source };
      const addons = el._renderAddonsAndIntegrations(d), backups = el._renderBackups(d);
      for (const html of [addons, backups]) {
        assert.equal((html.match(/class="note-box"/g) || []).length, 1, 'one note');
        assert.doesNotMatch(html, /<h3|N\/A|\(permissions or API\)|\(uprawnienia lub API\)|data-smon-retry/);
        assert.match(html, /style="padding:8px 12px;background:rgba\(59,130,246,0\.06\);border-radius:8px;margin:0 0 12px;/, 'spaced like the other notes');
      }
    } finally { dom.window.close(); }
  }
  // An integration list that was read is shown even when add-ons are not.
  const { dom, el } = card(language, ['hassio']);
  try {
    const html = el._renderAddonsAndIntegrations({ ...native, ...unread, integrationsAvailable: true, integrations: supervisorData.integrations });
    assert.match(html, /data-smon-inventory="addons"/);
    assert.match(text(dom, html), language === 'pl' ? /Integracje \(2\)/ : /Integrations \(2\)/);
  } finally { dom.window.close(); }
});

for (const language of ['en', 'pl']) test(`Supervisor mode shows real lists, and one retry note per failed list in ${language}`, () => {
  const { dom, el } = card(language, ['hassio']);
  try {
    const pl = language === 'pl';
    const shown = text(dom, el._renderAddonsAndIntegrations(supervisorData));
    assert.match(shown, pl ? /Dodatki \(2\)/ : /Add-ons \(2\)/);
    assert.match(shown, pl ? /Wpisy integracji: 2/ : /Config entries: 2/);
    assert.match(shown, pl ? /Szacowany rozmiar: nie mierzony \(Home Assistant go nie podaje\)/ : /Est\. storage: not measured \(Home Assistant does not report it\)/);
    assert.match(text(dom, el._renderBackups(supervisorData)), /Nightly/);
    const failed = el._renderAddonsAndIntegrations({ ...supervisor, ...unread });
    assert.equal((failed.match(/data-smon-retry/g) || []).length, 1);
    assert.match(failed, /data-smon-inventory="integrations"/);
    assert.doesNotMatch(failed, /<h3|N\/A/);
    assert.equal((el._renderBackups({ ...supervisor, ...unread }).match(/data-smon-retry/g) || []).length, 1);
  } finally { dom.window.close(); }
});

test('the Polish card shows no N/A or unknown in its tabs', () => {
  const { dom, el } = card('pl', ['hassio']);
  try {
    const empty = { source: 'supervisor', unit: 'GiB', diskTotal: null, diskUsed: null, diskFree: null, usedPercent: null, hostname: 'N/A', osVersion: 'N/A',
      categories: [{ name: 'Backups', size: 0, measured: false, items: [] }, { name: 'Add-ons', size: 0, measured: false, items: [] }], ...unread };
    for (const html of [el._renderOverview(empty), el._renderFiles(empty), el._renderAddonsAndIntegrations(supervisorData), el._renderBackups(supervisorData),
      el._renderAddonsAndIntegrations({ ...native, ...unread }), el._renderBackups({ ...native, ...unread })]) {
      const shown = text(dom, html);
      assert.doesNotMatch(shown, /N\/A|\bunknown\b/, shown.slice(0, 200));
    }
    assert.match(text(dom, el._renderAddonsAndIntegrations(supervisorData)), /Nie zmierzono .*nieznany/);
    assert.match(text(dom, el._renderOverview(empty)), /Łącznie\s*Nie odczytano/);
  } finally { dom.window.close(); }
});

// Round 4: Polish word order and no capital letter after a dash mid-sentence.
test('the Polish Files tab reads naturally', () => {
  const { dom, el } = card('pl', ['hassio']);
  try {
    const files = text(dom, el._renderFiles({ ...supervisor, usedPercent: 29, ...unread }));
    assert.match(files, /Dane ograniczone do dostępnego API — to lista ścieżek, nie pomiar katalogów\./);
    assert.match(files, /Nie udało się pobrać listy integracji\. Użyj Odśwież albo sprawdź ją w menu Ustawienia → Urządzenia oraz usługi/);
    assert.doesNotMatch(files, /integracji wykrytych|— [A-ZĄĆĘŁŃÓŚŹŻ]/);
    const counted = text(dom, el._renderFiles({ ...supervisorData, usedPercent: 29 }));
    assert.match(counted, /2 wykryte integracje/);
    assert.match(counted, /2 dodatki/);
  } finally { dom.window.close(); }
});

test('no Polish text puts a capital letter after a dash mid-sentence', () => {
  const offenders = [];
  const lines = SOURCE.split('\n');
  lines.forEach((line, n) => {
    for (const m of line.matchAll(/'((?:[^'\\\n]|\\.)*)'/g))
      if (/[ąćęłńóśźż]/.test(m[1]) && /\S\s*(—|&mdash;)\s*[A-ZĄĆĘŁŃÓŚŹŻ][a-ząćęłńóśźż]/.test(m[1])) offenders.push(`${n + 1}: ${m[1].slice(0, 80)}`);
    // A dash at the end of a template line continues the sentence on the next one.
    if (/(—|&mdash;)\s*$/.test(line) && /'[A-ZĄĆĘŁŃÓŚŹŻ][^']*[ąćęłńóśźż]/.test(lines[n + 1] || '')) offenders.push(`${n + 2}: ${lines[n + 1].trim().slice(0, 80)}`);
  });
  assert.deepEqual(offenders, []);
});

// Round 5: Polish counts take the noun form Intl.PluralRules('pl') selects.
const PL_COUNTS = {
  integrations: {1: '1 wykryta integracja', 2: '2 wykryte integracje', 5: '5 wykrytych integracji', 12: '12 wykrytych integracji', 22: '22 wykryte integracje', 25: '25 wykrytych integracji'},
  addons: {1: '1 dodatek', 2: '2 dodatki', 5: '5 dodatków', 12: '12 dodatków', 22: '22 dodatki', 25: '25 dodatków'},
  days: {1: '1 dzień', 2: '2 dni', 5: '5 dni', 12: '12 dni', 22: '22 dni', 25: '25 dni'},
};
test('Polish counts agree with the number (1, 2, 5, 12, 22, 25)', () => {
  const { dom, el } = card('pl', ['hassio']);
  try {
    for (const n of [1, 2, 5, 12, 22, 25]) {
      const list = count => Array.from({ length: count }, (_, i) => ({ domain: 'd' + i, title: 'T' + i, slug: 's' + i, name: 'N' + i, state: 'started', size: 0, measured: false }));
      const files = text(dom, el._renderFiles({ ...supervisor, usedPercent: 29, ...unread, integrationsAvailable: true, addonsAvailable: true, integrations: list(n), addons: list(n) }));
      assert.ok(files.includes(PL_COUNTS.integrations[n]), `${n}: ${files.slice(0, 300)}`);
      assert.ok(files.includes(PL_COUNTS.addons[n]), `${n} addons`);
      assert.equal(n + ' ' + el._days(n), PL_COUNTS.days[n]);
    }
    assert.equal('1,5 ' + el._days(1.5), '1,5 dnia');
    const unreadFiles = text(dom, el._renderFiles({ ...supervisor, usedPercent: 29, ...unread }));
    assert.match(unreadFiles, /Nie udało się pobrać listy integracji/);
    assert.match(unreadFiles, /Nie udało się pobrać listy dodatków/);
    // Range options and the comparison heading use the same forms.
    assert.equal(el._days(7), 'dni'); assert.equal(el._days(30), 'dni');
  } finally { dom.window.close(); }
  const en = card('en');
  try {
    assert.equal(en.el._days(1), 'day'); assert.equal(en.el._days(2), 'days'); assert.equal(en.el._days(1.5), 'days');
    assert.match(text(en.dom, en.el._renderFiles({ ...supervisor, usedPercent: 29, ...unread, integrationsAvailable: true, integrations: [{ domain: 'a', title: 'A' }] })), /1 integration detected/);
  } finally { en.dom.window.close(); }
});

test('the household view and the forecast use the day forms', () => {
  assert.match(SOURCE, /format\.number\(shown\) \+ ' ' \+ this\._days\(shown\)/);
  assert.match(SOURCE, /_esc\(value\) \+ ' ' \+ this\._days\(/);
  assert.doesNotMatch(SOURCE, /this\._label\('days', 'dni'\)|this\._label\(' days', ' dni'\)/, 'no fixed "dni" after a count');
});

for (const language of ['en', 'pl']) test(`the Files tab says why it has no integration list in ${language}`, () => {
  const { dom, el } = card(language);
  try {
    const pl = language === 'pl';
    for (const source of ['local_fs_samples', 'ha_entities']) {
      const shown = text(dom, el._renderFiles({ ...native, source, usedPercent: 29, ...unread }));
      assert.match(shown, pl ? /Karta nie pobiera tu listy integracji\. Znajdziesz ją w menu Ustawienia → Urządzenia oraz usługi/
        : /This card does not load the integration list here\. See Settings → Devices & services/);
      assert.doesNotMatch(shown, /wykrytych integracji|integrations detected|Użyj Odśwież|Use Refresh/);
    }
    assert.match(text(dom, el._renderFiles({ ...supervisor, usedPercent: 29, ...unread })), pl
      ? /Nie udało się pobrać listy integracji/ : /The integration list could not be loaded\. Use Refresh, or see Settings → Devices & services/);
  } finally { dom.window.close(); }
});

for (const language of ['en', 'pl']) test(`the custom_components folder is named for every Home Assistant in ${language}`, () => {
  const { dom, el } = card(language);
  try {
    el._lang = language;
    const shown = text(dom, el._renderFiles({ ...supervisor, usedPercent: 29, ...unread }));
    assert.match(shown, language === 'pl' ? /Niestandardowe integracje/ : /Custom integrations/);
    assert.doesNotMatch(shown, /HACS/);
  } finally { dom.window.close(); }
});

for (const language of ['en', 'pl']) test(`missing add-on and integration lists say what happened and what to do in ${language}`, () => {
  const pl = language === 'pl';
  for (const [components, source, addons] of [
    [['hassio'], 'supervisor', pl ? /Nie udało się pobrać listy dodatków\. Użyj Odśwież albo sprawdź ją w menu Ustawienia → Aplikacje/ : /The add-on list could not be loaded\. Use Refresh, or see Settings → Apps/],
    [['hassio'], 'local_fs_samples', pl ? /Karta nie pobiera tu listy dodatków\. Znajdziesz ją w menu Ustawienia → Aplikacje/ : /This card does not load the add-on list here\. See Settings → Apps/],
    [[], 'local_fs_samples', pl ? /Ta instalacja nie ma Supervisora, więc nie ma dodatków/ : /This installation has no Supervisor, so there are no add-ons/],
  ]) {
    const { dom, el } = card(language, components);
    try {
      el._lang = language;
      const d = { ...supervisor, source, usedPercent: 29, ...unread };
      const files = text(dom, el._renderFiles(d));
      assert.match(files, addons);
      assert.doesNotMatch(files, /Nie odczytano dodatków|N\/A addons/);
      const list = el._integrationsUnread(source) + '.';
      assert.match(list, source === 'supervisor' ? (pl ? /^Nie udało się pobrać listy integracji\./ : /^The integration list could not be loaded\./)
        : (pl ? /^Karta nie pobiera tu listy integracji\./ : /^This card does not load the integration list here\./));
    } finally { dom.window.close(); }
  }
});

test('panel messages that name HACS also name Marketplace', () => {
  const panel = readFileSync(join(__dirname, '../custom_components/ha_storage_monitor/www/storage-panel.js'), 'utf8');
  const messages = [...panel.matchAll(/'([^'\n]*HACS[^'\n]*)'/g)].map(match => match[1]);
  assert.equal(messages.length, 4, 'both languages of both messages');
  for (const message of messages) assert.match(message, /HACS \((?:od Home Assistant 2026\.11: Marketplace|Marketplace since Home Assistant 2026\.11)\)/);
});
