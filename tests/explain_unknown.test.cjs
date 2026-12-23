const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { JSDOM } = require('jsdom');

// 5.4.6 (V3/V6/V7): an Integration entity without a value says why and what to
// do, in English and Polish, never a bare dash; household members read why the
// administrator controls are missing; a double tap on Refresh reads once.
const SOURCE = readFileSync(join(__dirname, '..', 'ha-storage-monitor.js'), 'utf8');
const IDS = {
  used: 'sensor.storage_monitor_config_used_percent', days: 'sensor.storage_monitor_config_full_in_days',
  db: 'sensor.storage_monitor_database_size', backup: 'sensor.storage_monitor_last_backup', problem: 'binary_sensor.storage_monitor_problem',
};
const KEYS = { used: 'used_percent', days: 'full_in_days', db: 'database_size', backup: 'last_backup', problem: 'problem' };

function setup({ language = 'en', states = {}, admin = false } = {}) {
  const dom = new JSDOM('', { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/' });
  dom.window.console.info = () => {}; dom.window.console.warn = () => {}; dom.window.console.debug = () => {};
  dom.window.eval(SOURCE);
  const calls = [];
  const all = {
    [IDS.used]: { state: '40', attributes: { friendly_name: 'Configuration used', unit_of_measurement: '%' } },
    [IDS.days]: { state: '120', attributes: { friendly_name: 'Configuration days until full' } },
    [IDS.db]: { state: '512', attributes: { friendly_name: 'Database size', unit_of_measurement: 'MiB', device_class: 'data_size', engine: 'sqlite', reason: null } },
    [IDS.backup]: { state: '2026-12-06T05:12:00+00:00', attributes: { friendly_name: 'Last automatic backup', device_class: 'timestamp', last_attempt_failed: false } },
    [IDS.problem]: { state: 'off', attributes: { friendly_name: 'Storage problem', reasons: [] } },
    ...states,
  };
  const hass = {
    language, locale: { language, time_zone: 'server' }, themes: { darkMode: false }, connection: { connected: true },
    config: { time_zone: 'UTC', components: [] },
    user: { id: admin ? 'qa-admin' : 'qa-household', is_admin: admin },
    states: all,
    entities: Object.fromEntries(Object.entries(IDS).map(([key, id]) => [id, { entity_id: id, platform: 'ha_storage_monitor', translation_key: KEYS[key] }])),
    callWS: async message => { calls.push(message); return {}; },
  };
  const card = dom.window.document.createElement('ha-storage-monitor');
  card.setConfig({ show_support: false });
  dom.window.document.body.append(card);
  card.hass = hass;
  const row = id => card.shadowRoot.querySelector(`#content [data-smon-entity="${id}"]`);
  const why = id => row(id)?.querySelector('[data-smon-why]')?.textContent || '';
  const value = id => row(id)?.querySelector('.smon-h-value')?.textContent || '';
  return { dom, card, hass, calls, row, why, value };
}

test('a household member reads why the used share and the forecast have no value yet', () => {
  const since = Math.floor(Date.now() / 1000) - 2 * 3600;
  const f = setup({ states: {
    [IDS.used]: { state: 'unavailable', attributes: { friendly_name: 'Configuration used' } },
    [IDS.days]: { state: 'unknown', attributes: { friendly_name: 'Configuration days until full', reason: 'insufficient_span', collecting_since: since } },
  } });
  try {
    assert.equal(f.value(IDS.used), 'Not measured yet');
    assert.match(f.why(IDS.used), /every 30 minutes/);
    assert.equal(f.value(IDS.days), 'Collecting data');
    assert.match(f.why(IDS.days), /collected since \S/);
    assert.match(f.why(IDS.days), /needs 24 hours of regular readings, about \S/);
    // The value and its explanation are never a bare dash (5.4.6 names use "/config — used").
    for (const id of [IDS.used, IDS.days]) assert.doesNotMatch(f.value(id) + f.why(id), /—/);
    assert.deepEqual(f.calls, [], 'household view makes no request');
  } finally { f.dom.window.close(); }
});

test('every forecast reason has its own plain explanation', () => {
  const explain = (reason, extra = {}) => {
    const f = setup({ states: { [IDS.days]: { state: 'unknown', attributes: { friendly_name: 'Days until full', reason, ...extra } } } });
    try { return { value: f.value(IDS.days), why: f.why(IDS.days) }; } finally { f.dom.window.close(); }
  };
  assert.equal(explain('nonpositive_growth').value, 'Not filling up');
  assert.match(explain('nonpositive_growth').why, /Nothing to do/);
  assert.match(explain('low_coverage').why, /Home Assistant was off/);
  assert.match(explain('stale').why, /more than an hour/);
  assert.match(explain('future_clock').why, /clock/);
  assert.match(explain('source_unavailable').why, /could not be read/);
  assert.match(explain('insufficient_samples', { collecting_since: Date.parse('2020-01-01T10:00:00Z') / 1000 }).why,
    /comes with the next regular readings/, 'past the 24 hours');
  assert.match(explain('awaiting_sample').why, /24 hours of regular readings/);
  assert.equal(explain('anything_else').value, 'Unknown');
});

for (const [reason, pattern, plPattern] of [
  ['recorder_not_loaded', /Recorder is not running/, /Recorder nie działa/],
  ['engine_unsupported', /SQLite, MariaDB\/MySQL and PostgreSQL/, /SQLite, MariaDB\/MySQL i PostgreSQL/],
  ['recorder_starting', /still starting/, /uruchamia/],
  ['query_failed', /ask an administrator to check it\./, /poproś administratora o sprawdzenie\./],
  ['engine_unsupported', /Ask an administrator to check it\./, /Poproś administratora o sprawdzenie\./],
  ['no_data', /every 30 minutes/, /co 30 minut/],
]) {
  test(`database size without a value explains ${reason} in English and Polish`, () => {
    for (const [language, expected] of [['en', pattern], ['pl', plPattern]]) {
      const f = setup({ language, states: { [IDS.db]: { state: 'unknown', attributes: { friendly_name: 'Database size', reason } } } });
      try {
        assert.match(f.why(IDS.db), expected, language);
        assert.equal(f.value(IDS.db), language === 'pl' ? 'Nie zmierzono' : 'Not measured');
      } finally { f.dom.window.close(); }
    }
  });
}

test('last backup without a value says whether backups are missing, not set up or still running', () => {
  let f = setup({ states: { [IDS.backup]: { state: 'unavailable', attributes: { friendly_name: 'Last automatic backup' } } } });
  try { assert.match(f.why(IDS.backup), /Backup integration is not loaded/); } finally { f.dom.window.close(); }
  f = setup({ language: 'pl', states: { [IDS.backup]: { state: 'unknown', attributes: { friendly_name: 'Last automatic backup', last_attempt_failed: false } } } });
  try {
    assert.equal(f.value(IDS.backup), 'Jeszcze brak');
    assert.match(f.why(IDS.backup), /Poproś administratora o ustawienie automatycznych kopii\./);
  } finally { f.dom.window.close(); }
  f = setup({ states: { [IDS.backup]: { state: 'unknown', attributes: { friendly_name: 'Last automatic backup', last_attempt_failed: false, last_attempted: '2026-12-16T04:00:00+00:00' } } } });
  try { assert.match(f.why(IDS.backup), /first automatic backup is running/); } finally { f.dom.window.close(); }
});

test('the problem row names its reasons in words and the machine codes stay unchanged', () => {
  const f = setup({ states: { [IDS.problem]: { state: 'on', attributes: { friendly_name: 'Storage problem', reasons: ['disk_critical', 'backup_failed'] } } } });
  try {
    assert.equal(f.value(IDS.problem), 'Problem');
    assert.equal(f.why(IDS.problem), 'A disk is almost full. The last automatic backup failed.');
    assert.deepEqual([...f.hass.states[IDS.problem].attributes.reasons], ['disk_critical', 'backup_failed']);
  } finally { f.dom.window.close(); }
});

test('values that exist get no explanation, and the household view says what is for administrators', () => {
  for (const language of ['en', 'pl']) {
    const f = setup({ language });
    try {
      for (const id of Object.values(IDS)) assert.equal(f.why(id), '', id);
      const note = f.card.shadowRoot.querySelector('[data-smon-admin-note]').textContent;
      assert.match(note, language === 'pl' ? /dla administratorów/ : /for administrators/);
      assert.match(note, language === 'pl' ? /co 30 minut/ : /every 30 minutes/);
      assert.equal(f.card.shadowRoot.querySelectorAll('button[disabled]').length, 0, 'no dead controls');
      // V7: the values come first; the note is the last element of the view.
      const content = f.card.shadowRoot.getElementById('content');
      assert.equal(content.querySelector('.smon-household').nextElementSibling.dataset.smonAdminNote, '');
    } finally { f.dom.window.close(); }
  }
});

test('an administrator sees why the Recorder database category is not measured', () => {
  const f = setup({ admin: true, states: { [IDS.db]: { state: 'unknown', attributes: { friendly_name: 'Database size', reason: 'recorder_not_loaded' } } } });
  try {
    const category = { name: 'Database (Recorder)', measured: false, size: 0 };
    assert.match(f.card._categoryWhy(category), /Recorder is not running/);
    assert.match(f.card._categorySource(category), /Recorder is not running/);
    assert.equal(f.card._categoryWhy({ ...category, measured: true }), null);
    assert.doesNotMatch(f.card._renderCategoryData({ categories: [category] }), /—/);
  } finally { f.dom.window.close(); }
});

test('a double tap on Refresh sends one read, the next tap after it finished reads again', async () => {
  const f = setup({ admin: true });
  try {
    const settle = async () => { for (let i = 0; i < 12; i++) await new Promise(r => setImmediate(r)); };
    await settle();
    let release;
    const hold = new Promise(r => { release = r; });
    const calls = [];
    f.card._hass.callWS = async message => { calls.push(message); if (message.endpoint === '/host/info') await hold; return {}; };
    const host = () => calls.filter(m => m.endpoint === '/host/info').length;
    const button = f.card.shadowRoot.getElementById('refreshBtn');
    button.click(); button.click();
    await settle();
    assert.equal(host(), 1, 'the second tap joins the running read');
    release(); await settle();
    button.click(); await settle();
    assert.equal(host(), 2, 'a later tap reads again');
  } finally { f.dom.window.close(); }
});

test('5.4.6: household entity names follow the user language, not the server, and keep names the user set', () => {
  const name = (f, id) => f.row(id).querySelector('.smon-h-name').firstChild.textContent;
  // Polish user, English server: friendly_name and the registry name are English.
  const f = setup({ language: 'pl', states: {
    [IDS.used]: { state: '40', attributes: { friendly_name: 'Storage Monitor /config used', unit_of_measurement: '%' } },
    [IDS.days]: { state: '120', attributes: { friendly_name: 'Storage Monitor /config days until full' } },
  } });
  try {
    f.hass.entities[IDS.db].name = 'Database size';
    f.hass.entities[IDS.problem].name = 'Storage problem';
    f.card.hass = { ...f.hass };
    assert.equal(name(f, IDS.used), '/config — zajęte');
    assert.equal(name(f, IDS.days), '/config — dni do zapełnienia');
    assert.equal(name(f, IDS.db), 'Rozmiar bazy danych');
    assert.equal(name(f, IDS.backup), 'Ostatnia automatyczna kopia');
    assert.equal(name(f, IDS.problem), 'Problem z miejscem');
    // A name the user set in the entity registry is kept as written.
    f.hass.entities[IDS.db].name = 'Baza Recordera';
    f.hass.entities[IDS.used].name = 'Dysk główny';
    f.card.hass = { ...f.hass, entities: { ...f.hass.entities } };
    assert.equal(name(f, IDS.db), 'Baza Recordera');
    assert.equal(name(f, IDS.used), 'Dysk główny');
  } finally { f.dom.window.close(); }
  // English user, Polish server.
  const g = setup({ language: 'en', states: {
    [IDS.used]: { state: '40', attributes: { friendly_name: '/config zajęte', unit_of_measurement: '%' } },
    [IDS.db]: { state: '512', attributes: { friendly_name: 'Rozmiar bazy danych', unit_of_measurement: 'MiB', device_class: 'data_size' } },
  } });
  try {
    assert.equal(name(g, IDS.used), '/config — used');
    assert.equal(name(g, IDS.db), 'Database size');
  } finally { g.dom.window.close(); }
});

test('5.4.6: the overview says why the system version is unknown instead of N/A', () => {
  const f = setup({ admin: true });
  try {
    const base = { diskTotal: 100, diskUsed: 50, diskFree: 50, usedPercent: 50, hostname: '/config', categories: [] };
    const system = html => { const doc = new JSDOM(html).window.document; const row = [...doc.querySelectorAll('.gi-row')].find(r => /^(OS|System)$/.test(r.firstElementChild.textContent));
      return { value: row.lastElementChild.textContent, why: doc.querySelector('[data-smon-os-why]')?.textContent || '' }; };
    for (const language of ['en', 'pl']) {
      f.card._lang = language;
      for (const [source, reason] of [['local_fs_samples', language === 'pl' ? /nie odczytuje systemu/ : /does not read the operating system/],
        ['ha_entities', language === 'pl' ? /encji czujników/ : /sensor entities/], ['supervisor', /\/os\/info/]]) {
        const shown = system(f.card._renderOverview({ ...base, source, osVersion: source === 'supervisor' ? null : 'N/A' }));
        assert.equal(shown.value, language === 'pl' ? 'Nie odczytano' : 'Not read', source);
        assert.match(shown.why, reason, source);
        assert.match(shown.why, language === 'pl' ? /Ustawienia → Informacje o systemie\./ : /Settings → About/);
      }
    }
    const known = system(f.card._renderOverview({ ...base, source: 'supervisor', osVersion: '17.0' }));
    assert.equal(known.value, '17.0'); assert.equal(known.why, '');
  } finally { f.dom.window.close(); }
});

test('Polish texts use the menu names of Polish Home Assistant', () => {
  assert.match(SOURCE, /Ustawienia → Urządzenia oraz usługi → Storage Monitor/);
  assert.match(SOURCE, /Ustawienia → System → Problemy/);
  assert.match(SOURCE, /Ustawienia → Informacje o systemie/);
  assert.doesNotMatch(SOURCE, /Urządzenia i usługi|→ Naprawy|→ Informacje[.']/);
});
