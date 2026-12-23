'use strict';
// 5.4.7: one "now" on Home Assistant's clock, what a household member reads
// without an answer, the narrow layout, and the real shape of Supervisor answers.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { JSDOM } = require('jsdom');

const SOURCE = readFileSync(join(__dirname, '..', 'ha-storage-monitor.js'), 'utf8');
const HOUR = 3600000;
const USED = 'sensor.storage_monitor_config_used_percent', BACKUP = 'sensor.storage_monitor_last_backup';
const DAYS = 'sensor.storage_monitor_config_full_in_days';

function status() {
  const now = Math.floor(Date.now() / 1000) - 1;
  return { schema_version: 1, entry_id: 'entry-1', read_at: now, permissions: { admin_only: true }, sources: [{
    source: { kind: 'local_fs_samples', source_uuid: 'disk-a', binding_revision: '1', label: 'QA disk', scope: 'ha_process_filesystem', identity_quality: 'process_mount_namespace' },
    current: { used_bytes: 40e9, total_bytes: 100e9, free_bytes: 60e9, reserved_bytes: 0, measured_at: now, free_semantics: 'available_to_process', free_computed: false },
    forecast: { full_in_days: null, growth_bytes_per_day: null, method: 'ols_used_bytes_actual_elapsed_days', sample_count: 1, quality: 'unknown', reason: 'insufficient_samples',
      calculated_at: now, measured_at: now, source_uuid: 'disk-a', segment_id: 'boot-a', window: { maximum_seconds: 604800, start: now, end: now, observed_seconds: 0 },
      coverage: { successful_slots: 1, expected_slots: 1, ratio: 1, longest_gap_seconds: 0, schedule_seconds: 1800 }, confirmed_intervals: [], physical_continuity: 'unknown' }, error: null }] };
}

function setup({ language = 'en', admin = true, components = ['ha_storage_monitor'], entities = true, ws = async () => status(), config = {}, offset = 0 } = {}) {
  const dom = new JSDOM('', { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/' });
  for (const level of ['info', 'warn', 'debug']) dom.window.console[level] = () => {};
  // The phone's clock; performance.now() goes on whatever is done to it.
  const phone = { offset }, real = dom.window.Date.now;
  dom.window.Date.now = () => real() + phone.offset;
  dom.window.eval(SOURCE);
  const calls = [], keys = { used_percent: USED, last_backup: BACKUP, full_in_days: DAYS };
  let tick = 0;
  // Home Assistant's own time in every state.
  const states = () => ({ [USED]: { state: '40', attributes: {}, last_updated: new Date(Date.now() + ++tick).toISOString() },
    [DAYS]: { state: 'unknown', attributes: { reason: 'insufficient_samples', collecting_since: (Date.now() - HOUR) / 1000 }, last_updated: '2026-01-01T00:00:00+00:00' },
    [BACKUP]: { state: new Date(Date.now() - HOUR).toISOString(), attributes: {}, last_updated: '2026-01-01T00:00:00+00:00' } });
  const hass = { language, locale: { language, time_zone: 'server' }, themes: { darkMode: false },
    connection: { connected: true, addEventListener() {}, removeEventListener() {} },
    config: { version: '2026.10.0', time_zone: 'UTC', components }, states: entities ? states() : {},
    user: { id: admin ? 'qa-admin' : 'qa-member', is_admin: admin, is_active: true },
    entities: entities ? Object.fromEntries(Object.entries(keys).map(([key, id]) => [id, { entity_id: id, platform: 'ha_storage_monitor', translation_key: key }])) : {},
    callWS: async message => { calls.push(message.endpoint || message.type); return ws(message); } };
  const card = dom.window.document.createElement('ha-storage-monitor');
  card.setConfig({ show_support: false, backend_entry_id: 'entry-1', backend_source: 'auto', ...config });
  dom.window.document.body.append(card);
  const settle = async () => { for (let i = 0; i < 12; i++) await new Promise(resolve => setImmediate(resolve)); };
  const f = { dom, card, hass, calls, phone, settle, reads: () => calls.filter(type => type === 'ha_storage_monitor/status').length,
    async push() { if (entities) hass.states = states(); card.hass = { ...hass }; await settle(); card._doUpdateContent(); return f; },
    text: () => (card.shadowRoot.getElementById('content') || card.shadowRoot.querySelector('.hat-l')).textContent.replace(/\s+/g, ' ').trim(),
    close: () => dom.window.close() };
  return f;
}

for (const [name, before, after] of [['a phone that was 2 h ahead', 2 * HOUR, 0], ['a phone that was 2 h behind', -2 * HOUR, 0], ['a clock set wrong', 0, -3 * HOUR]])
  for (const variant of ['full', 'compact']) test(`${name}: its clock is corrected while the card is open (${variant})`, async () => {
    const f = await setup({ offset: before, config: { variant } }).push();
    try {
      assert.equal(f.reads(), 1);
      f.phone.offset = after;
      await f.push();
      assert.equal(f.reads(), 2, 'read at once, not after the pause counted on the old clock');
      assert.match(f.text(), /40/); assert.doesNotMatch(f.text(), /too old|more than an hour|unavailable/);
      for (let i = 0; i < 5; i++) await f.push();
      assert.equal(f.reads(), 2, 'once');
    } finally { f.close(); }
  });

for (const offset of [-30 * HOUR, 0]) test(`a household member's backup line does not depend on the phone's clock (${offset / HOUR} h)`, async () => {
  const f = await setup({ admin: false, offset, config: { variant: 'compact' } }).push();
  try { await f.push(); assert.match(f.text(), /Backups OK, last/); } finally { f.close(); }
});

test('a phone far ahead is noticed from the first live change', async () => {
  const f = await setup({ admin: false, offset: 30 * HOUR, config: { variant: 'compact' } }).push();
  try { await f.push(); assert.match(f.text(), /Backups OK, last/); } finally { f.close(); }
});

test('the first forecast of a household member is announced on the clock of Home Assistant', async () => {
  const f = await setup({ admin: false, offset: 30 * HOUR }).push(), g = await setup({ admin: false }).push();
  try {
    await f.push(); await g.push();
    const why = x => x.card.shadowRoot.querySelector(`[data-smon-entity="${DAYS}"]`).textContent.replace(/\d+:\d+/g, '');
    assert.equal(why(f), why(g));
  } finally { f.close(); g.close(); }
});

for (const variant of ['full', 'compact']) test(`the phone slept for 3 hours: the age of the data is not shortened (${variant})`, async () => {
  let answer = async () => status();
  const f = await setup({ config: { variant }, ws: message => answer(message) }).push();
  try {
    await f.push();
    const before = f.card._now(), reads = f.reads();
    answer = () => new Promise(() => {}); // no answer yet after waking up
    f.phone.offset = 3 * HOUR; // Date.now() went on, performance.now() did not
    f.card.hass = { ...f.hass }; await f.settle(); f.card._doUpdateContent();
    assert.ok(f.card._now() - before >= 3 * HOUR, 'the time passed');
    assert.equal(f.reads(), reads + 1, 'and the card asks at once');
    // The first change that arrives is one from before the sleep.
    const old = f.hass.states[USED];
    f.hass.states = { ...f.hass.states, [USED]: { ...old, last_updated: new Date(Date.parse(old.last_updated) + 1000).toISOString() } };
    f.card.hass = { ...f.hass };
    assert.ok(f.card._now() - before >= 3 * HOUR);
  } finally { f.close(); }
});

// A house where something changes every 90 seconds; the phone was 2 h behind and gets the right time.
test('a household member: after the slow clock of the phone is corrected, the age is right again although changes are rare', async () => {
  const f = await setup({ admin: false, offset: -2 * HOUR, config: { variant: 'compact' } }).push();
  try {
    const w = f.dom.window, start = w.performance.now(), real = Date.now(); let passed = 0;
    w.performance.now = () => start + passed; w.Date.now = () => real + passed + f.phone.offset;
    const change = seconds => { passed += seconds * 1000;
      f.hass.states = { ...f.hass.states, [USED]: { ...f.hass.states[USED], last_updated: new Date(real + passed).toISOString() } }; f.card.hass = { ...f.hass }; };
    const wrong = () => Math.round((f.card._now() - real - passed) / 60000) + 0;
    for (let i = 0; i < 3; i++) change(10);
    assert.equal(wrong(), 0);
    f.phone.offset = 0;
    change(90); assert.ok(wrong() >= 0, 'not shortened from the first change, which may be old');
    change(90); change(90);
    assert.equal(wrong(), 0);
    for (let i = 0; i < 10; i++) change(90);
    assert.equal(wrong(), 0);
  } finally { f.close(); }
});

test('there is one clock: no age is counted with Date.now()', () => {
  const allowed = /_smonClocks|smonNow = hass|base = Date\.now\(\) - at|Date\.parse\(newest\)|_lastDataFetch|entry\.next|_backAt|const now = Date\.now\(\)(, skew = readAt|;)/;
  const lines = SOURCE.slice(SOURCE.indexOf('const SMON_CLOCK_SKEW_MS')).split('\n').filter(line => line.includes('Date.now()') && !line.trim().startsWith('//'));
  assert.deepEqual(lines.filter(line => !allowed.test(line)), []);
});

for (const [language, offline, unanswered] of [['en', /No connection to Home Assistant/, /did not answer/], ['pl', /Brak połączenia/, /nie odpowiedział/]]) {
  test(`a household member without a connection reads that, not "Loading" (${language})`, async () => {
    for (const variant of ['full', 'compact', 'tile']) {
      const f = setup({ language, admin: false, entities: false, components: ['hassio'], ws: () => new Promise(() => {}), config: { variant, backend_entry_id: undefined } });
      f.hass.connection.connected = false;
      try {
        await f.push();
        assert.match(f.text(), variant === 'full' ? offline : language === 'pl' ? /Brak połączenia/ : /Offline/);
        assert.doesNotMatch(f.text(), /Loading|Wczytywanie|dministrator/);
      } finally { f.close(); }
    }
  });
  test(`a household member on Home Assistant OS without an answer is not told "administrator only" (${language})`, async () => {
    for (const variant of ['full', 'compact', 'tile']) {
      const f = setup({ language, admin: false, entities: false, components: ['hassio'], ws: async () => { throw new Error('no answer'); }, config: { variant, backend_entry_id: undefined } });
      try {
        await f.push();
        assert.match(f.text(), unanswered); assert.doesNotMatch(f.text(), /dministrator/);
      } finally { f.close(); }
    }
  });
}

test('Polish texts say "pulpit", English ones "Add-ons"', () => {
  assert.doesNotMatch(SOURCE, /dashboard(?:u|em|zie|ów)\b|text\('Dashboard', 'Dashboard'\)|(?:istniejący|Domyślny|Otwórz|sprawdź) dashboard/);
  assert.doesNotMatch(SOURCE, /Addons (?:and|&) Integrations|addon: 'Addon'/);
});

// The fields of home-assistant/supervisor (supervisor/api: apps.py list_apps_v1 and info_data_v1,
// os.py info, host.py info_v1, backups.py list_backups_v1), without what the card does not read.
const ADDONS = ['core_mosquitto', 'core_ssh', 'a0d7b954_vscode'].map((slug, i) => ({ name: `Add-on ${i}`, slug, description: '', advanced: false, stage: 'stable', version: '1.0', version_latest: '1.0',
  update_available: false, available: true, detached: false, homeassistant: null, state: ['started', 'stopped', 'unknown'][i], repository: 'core', build: false, url: null, icon: true, logo: true, system_managed: false }));
const backup = (slug, location, sizes) => ({ slug, name: slug, date: '2026-12-20T04:00:00.000000+00:00', type: 'partial', size: 1024, size_bytes: 2 ** 30, location, locations: Object.keys(sizes).map(key => key === '.local' ? null : key),
  protected: true, location_attributes: Object.fromEntries(Object.entries(sizes).map(([key, size_bytes]) => [key, { protected: true, size_bytes }])), compressed: true, content: { homeassistant: true, addons: [], folders: [] } });
const supervisor = ({ os = '16.3' } = {}) => ({
  '/host/info': { chassis: 'embedded', disk_free: 60, disk_total: 100, disk_used: 40, disk_life_time: null, features: [], hostname: 'qa', operating_system: 'Debian GNU/Linux 12 (bookworm)' },
  '/os/info': { version: os, version_latest: '16.3', version_pending: null, update_available: false, board: os ? 'green' : null, boot: null, data_disk: null, boot_slots: {} },
  '/addons': { addons: ADDONS }, '/backups': { backups: [backup('local', null, { '.local': 2 ** 30 }), backup('nas', 'nas', { nas: 2 ** 30 })] }, 'config_entries/get': [], 'recorder/info': {} });
async function fromSupervisor(answers, language = 'en') {
  const f = setup({ language, entities: false, components: ['hassio'], ws: async message => answers[message.endpoint || message.type] ?? Promise.reject(new Error('unknown_error')),
    config: { backend_entry_id: undefined, backend_source: undefined, data_source: 'supervisor' } });
  await f.push(); f.card._doUpdateContent(); return f;
}

for (const os of ['16.3', null]) test(`a full answer of the real Supervisor is a complete result (${os ? 'Home Assistant OS' : 'Supervised, version null'})`, async () => {
  const f = await fromSupervisor(supervisor({ os }));
  try {
    const d = f.card._storageData;
    assert.equal(f.card._storageResult, 'success');
    assert.equal(d.osVersion, os || 'Debian GNU/Linux 12 (bookworm)');
    assert.equal(d.totalBackupsMB, 1024, 'only the local copy');
    const addons = d.categories.find(category => category.name === 'Add-ons');
    assert.deepEqual([addons.measured, addons.partial, d.addonCount], [false, false, 3]);
    assert.match(f.card._categorySource(addons), /Measured on request in the “Add-ons & integrations” tab/);
    assert.equal(f.calls.filter(call => /^\/addons\/|\/usage$/.test(call)).length, 0, 'nothing more is asked before the list is opened');
  } finally { f.close(); }
});

test('a narrow cell of the size map has no cut-off icon, only its title', async () => {
  const f = await fromSupervisor(supervisor());
  try {
    const d = { ...f.card._storageData, categories: [{ name: 'Backups', size: 95, icon: 'B', color: '#000' }, { name: 'Media', size: 5, icon: 'M', color: '#000' }] };
    const page = new JSDOM(f.card._renderOverview(d)).window.document;
    assert.deepEqual([...page.querySelectorAll('.treemap-cell')].map(cell => [cell.textContent.trim(), cell.title.length > 0]), [['B Backups', true], ['', true]]);
  } finally { f.close(); }
});

test('narrow layout: the rules behind two-line tile names, full-width explanations and even labels', () => {
  assert.match(SOURCE, /\.hat-l\[data-variant=tile\] \.hat-l-name\{[^}]*-webkit-line-clamp:2;[^}]*white-space:normal/);
  assert.match(SOURCE, /@container \(max-width: 400px\)\{\.smon-household button\[data-explained\]\{display:grid/);
  assert.match(SOURCE, /\.gi-row span:first-child \{ min-width: 50px; text-align: start; \}/);
});
