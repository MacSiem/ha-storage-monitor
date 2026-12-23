'use strict';
// 5.4.7: the card says that the integration is not loaded and what to do, in
// every size, without buttons that cannot work; it names an entity of its own
// YAML that no longer exists; and no shown number is rounded up over a limit.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { JSDOM } = require('jsdom');

const ROOT = join(__dirname, '..');
const SOURCE = readFileSync(join(ROOT, 'ha-storage-monitor.js'), 'utf8');
const KEYS = { used_percent: 'sensor.storage_monitor_config_used_percent', full_in_days: 'sensor.storage_monitor_config_full_in_days',
  last_backup: 'sensor.storage_monitor_last_backup', problem: 'binary_sensor.storage_monitor_problem' };
const live = () => ({ [KEYS.used_percent]: { state: '40', attributes: {} }, [KEYS.full_in_days]: { state: '120', attributes: {} },
  [KEYS.last_backup]: { state: 'unknown', attributes: {} }, [KEYS.problem]: { state: 'off', attributes: { reasons: [] } } });
// What Home Assistant writes for the entities of an unloaded integration.
const gone = () => Object.fromEntries(Object.values(KEYS).map(id => [id, { state: 'unavailable', attributes: { restored: true } }]));
const notLoaded = () => Object.assign(new Error('Storage Monitor is not loaded'), { code: 'unavailable', translation_key: 'not_loaded' });

function status(used = 40e9, days = null) {
  const now = Math.floor(Date.now() / 1000) - 1;
  return { schema_version: 1, entry_id: 'entry-1', read_at: now, permissions: { admin_only: true }, sources: [{
    source: { kind: 'local_fs_samples', source_uuid: 'disk-a', binding_revision: '1', label: 'QA disk', scope: 'ha_process_filesystem', identity_quality: 'process_mount_namespace' },
    current: { used_bytes: used, total_bytes: 100e9, free_bytes: 100e9 - used, reserved_bytes: 0, measured_at: now, free_semantics: 'available_to_process', free_computed: false },
    forecast: { full_in_days: days, growth_bytes_per_day: days ? (100e9 - used) / days : null, method: 'ols_used_bytes_actual_elapsed_days', sample_count: days ? 49 : 1,
      quality: days ? 'limited_estimate' : 'unknown', reason: days ? null : 'insufficient_samples', calculated_at: now, measured_at: now, source_uuid: 'disk-a', segment_id: 'boot-a',
      window: { maximum_seconds: 604800, start: days ? now - 86400 : now, end: now, observed_seconds: days ? 86400 : 0 },
      coverage: { successful_slots: days ? 49 : 1, expected_slots: days ? 49 : 1, ratio: 1, longest_gap_seconds: days ? 1800 : 0, schedule_seconds: 1800 },
      confirmed_intervals: [], physical_continuity: 'unknown' }, error: null }] };
}

function setup({ language = 'en', admin = true, states = live(), ws = async () => status(), config = {} } = {}) {
  const dom = new JSDOM('', { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/' });
  for (const level of ['info', 'warn', 'debug']) dom.window.console[level] = () => {};
  dom.window.eval(SOURCE);
  const calls = [];
  const hass = { language, locale: { language, time_zone: 'server' }, themes: { darkMode: false },
    connection: { connected: true, addEventListener() {}, removeEventListener() {} },
    config: { version: '2026.10.0', time_zone: 'UTC', components: ['ha_storage_monitor'] },
    user: { id: admin ? 'qa-admin' : 'qa-member', is_admin: admin, is_active: true }, states,
    entities: Object.fromEntries(Object.entries(KEYS).map(([key, id]) => [id, { entity_id: id, platform: 'ha_storage_monitor', translation_key: key }])),
    callWS: async message => { calls.push(message.type); return ws(message); } };
  const card = dom.window.document.createElement('ha-storage-monitor');
  card.setConfig({ show_support: false, backend_entry_id: 'entry-1', backend_source: 'auto', ...config });
  dom.window.document.body.append(card);
  const settle = async () => { for (let i = 0; i < 12; i++) await new Promise(resolve => setImmediate(resolve)); };
  const root = () => card.shadowRoot;
  const visible = selector => [...root().querySelectorAll(selector)].filter(el => el.style.display !== 'none');
  return { dom, card, hass, calls, settle, root, visible, async mount() { card.hass = hass; await settle(); card._doUpdateContent(); return this; },
    async set(next) { hass.states = next; card.hass = { ...hass }; await settle(); card._doUpdateContent(); }, close: () => dom.window.close() };
}
const TEXT = {
  en: { admin: 'Storage Monitor is not loaded. In Settings → Devices & services, find “Storage Monitor” and add, enable or reload it.',
    member: 'Storage Monitor is not loaded. Ask an administrator to check the integration.', value: 'Unavailable', line: 'Storage Monitor is not loaded' },
  pl: { admin: 'Storage Monitor nie jest załadowany. W menu Ustawienia → Urządzenia oraz usługi znajdź integrację „Storage Monitor” i dodaj ją, włącz albo przeładuj.',
    member: 'Storage Monitor nie jest załadowany. Poproś administratora o sprawdzenie integracji.', value: 'Niedostępna', line: 'Storage Monitor nie jest załadowany' },
};

for (const language of ['en', 'pl']) for (const admin of [true, false]) {
  const who = admin ? 'an administrator' : 'a household member', words = TEXT[language], long = admin ? words.admin : words.member;
  test(`the full card tells ${who} that the integration is not loaded (${language})`, async () => {
    const f = await setup({ language, admin, states: gone(), ws: async () => { throw notLoaded(); } }).mount();
    try {
      assert.equal(f.root().querySelector('#content').textContent.trim(), long);
      assert.deepEqual(f.visible('#refreshBtn,#cleanupBtn,.tabs,#content button,#content select,[data-storage-native-source]'), [], 'nothing that cannot work');
    } finally { f.close(); }
  });
  for (const variant of ['button', 'tile', 'compact']) test(`${variant} tells ${who} that the integration is not loaded (${language})`, async () => {
    const f = await setup({ language, admin, states: gone(), ws: async () => { throw notLoaded(); }, config: { variant } }).mount();
    try {
      const l = f.root().querySelector('.hat-l');
      if (variant !== 'compact') assert.equal(l.querySelector('.hat-l-secondary').textContent, words.line);
      assert.ok(l.textContent.includes(words.value) && l.textContent.includes(words.line), l.textContent);
      assert.equal(l.dataset.state, 'error');
      assert.equal(l.querySelectorAll('[data-hat-action]').length, 0);
      assert.ok(f.root().getElementById('storage-open-full').getAttribute('aria-label').includes(long));
    } finally { f.close(); }
  });
}

test('the backend answer alone is enough, also when Home Assistant does not know the command', async () => {
  for (const error of [notLoaded(), Object.assign(new Error('Unknown command.'), { code: 'unknown_command' })]) {
    const f = await setup({ ws: async () => { throw error; } }).mount();
    try { assert.equal(f.root().querySelector('#content').textContent.trim(), TEXT.en.admin, error.code); } finally { f.close(); }
  }
});

test('the card returns by itself when the integration is loaded again', async () => {
  let loaded = false;
  const f = await setup({ states: gone(), ws: async () => { if (!loaded) throw notLoaded(); return status(); } }).mount();
  try {
    assert.ok(f.root().querySelector('[data-smon-not-loaded]'));
    loaded = true; await f.set(live());
    assert.equal(f.root().querySelector('[data-smon-not-loaded]'), null);
    assert.equal(f.visible('#refreshBtn').length, 1);
    assert.match(f.root().querySelector('#content').textContent, /40/);
    loaded = false; await f.set(gone());
    assert.ok(f.root().querySelector('[data-smon-not-loaded]'), 'and says at once that it is gone');
  } finally { f.close(); }
});

test('one disk that cannot be read is not a missing integration', async () => {
  const f = await setup({ admin: false, states: { ...live(), [KEYS.used_percent]: { state: 'unavailable', attributes: {} } } }).mount();
  try {
    assert.equal(f.root().querySelector('[data-smon-not-loaded]'), null);
    assert.ok(f.root().querySelector(`[data-smon-entity="${KEYS.used_percent}"]`));
  } finally { f.close(); }
});

test('every backend error has its own sentence in the card and in the editor, in English and Polish', async () => {
  const api = readFileSync(join(ROOT, 'custom_components/ha_storage_monitor/websocket_api.py'), 'utf8');
  const keys = [...api.slice(api.indexOf('ERRORS'), api.indexOf('}', api.indexOf('ERRORS'))).matchAll(/^\s+"([a-z_]+)":/gm)].map(m => m[1]);
  assert.ok(keys.includes('not_loaded') && keys.length >= 5, keys.join());
  const seen = new Set();
  for (const language of ['en', 'pl']) for (const key of keys) {
    const f = await setup({ language, ws: async () => { throw Object.assign(new Error('x'), { code: 'unavailable', translation_key: key }); } }).mount();
    try {
      const text = f.card._nativeReason();
      assert.ok(text && !seen.has(text), `${language} ${key}: ${text}`); seen.add(text);
      if (language === 'pl') assert.doesNotMatch(text, /\b(?:the|is not|Settings)\b/);
      const editor = f.dom.window.document.createElement('ha-storage-monitor-editor');
      editor.setConfig({ backend_entry_id: 'entry-1' });
      f.dom.window.document.body.append(editor); editor.hass = f.hass; await f.settle();
      if (editor._loadNativeEditorSources) { await editor._loadNativeEditorSources(); await f.settle(); }
      assert.equal(editor._nativeEditorError, key);
      assert.ok(editor.shadowRoot.textContent.includes(text), `editor ${language} ${key}`);
    } finally { f.close(); }
  }
});

test('the history tab says why the history could not be read', async () => {
  const f = await setup({ config: { default_tab: 'trend' }, ws: async message => {
    if (message.type.endsWith('/history')) throw Object.assign(new Error('x'), { code: 'unavailable', translation_key: 'changed_during_read' });
    return status(); } }).mount();
  try {
    await f.card._loadStorageHistory(); await f.settle();
    assert.equal(f.card._trendText('error'), 'Storage Monitor was reloaded during this read. Try again.');
  } finally { f.close(); }
});

const MISSING = { tap_action: undefined, tap_target: { action: 'more-info', entity: 'sensor.renamed_disk' } };
for (const language of ['en', 'pl']) test(`an entity named in the card's YAML that no longer exists is named (${language})`, async () => {
  const pl = language === 'pl';
  for (const variant of ['full', 'button', 'tile', 'compact']) {
    const f = await setup({ language, config: { ...MISSING, variant } }).mount();
    try {
      const long = variant === 'full' ? f.root().querySelector('[data-smon-missing-entity]')?.textContent
        : f.root().getElementById('storage-open-full').getAttribute('aria-label');
      assert.match(long || '', /sensor\.renamed_disk/, variant);
      assert.match(long, pl ? /Edytuj tę kartę/ : /Edit this card/, variant);
      if (variant === 'compact') assert.match(f.root().querySelector('.hat-l').textContent, /sensor\.renamed_disk/);
      if (['button', 'tile'].includes(variant)) {
        assert.equal(f.root().querySelector('.hat-l-secondary').textContent, pl ? 'Brak encji' : 'Missing entity');
        assert.equal(f.root().querySelector('.hat-l').dataset.state, 'warn');
        assert.ok(f.root().getElementById('storage-small-surface').hasAttribute('data-smon-missing'), 'narrow cards show the warning, not the value');
      }
      await f.set({ ...live(), 'sensor.renamed_disk': { state: '1', attributes: {} } });
      assert.doesNotMatch(f.root().textContent, /renamed_disk/, `${variant}: gone when the entity is back`);
    } finally { f.close(); }
  }
});

test('shown numbers are rounded down, so they never reach a limit the disk has not reached', async () => {
  const admin = await setup({ ws: async () => status(89.97e9, 29.97), config: { variant: 'tile' } }).mount();
  try {
    assert.equal(admin.root().querySelector('.hat-l-value').textContent, '89.9%');
    const label = admin.root().getElementById('storage-open-full').getAttribute('aria-label');
    assert.match(label, /29\.9 /); assert.doesNotMatch(label, /90%|30 days/);
  } finally { admin.close(); }
  const member = await setup({ admin: false, states: { ...live(), [KEYS.used_percent]: { state: '89.9', attributes: {} }, [KEYS.full_in_days]: { state: '29.9', attributes: {} } } }).mount();
  try {
    const value = id => member.root().querySelector(`[data-smon-entity="${id}"] .smon-h-value`).textContent;
    assert.equal(value(KEYS.used_percent), '89.9%');
    assert.match(value(KEYS.full_in_days), /29 days/);
  } finally { member.close(); }
  const supervisor = await setup({ config: { data_source: 'legacy' }, ws: async message => message.endpoint === '/host/info' ? { disk_total: 100, disk_used: 79.96, disk_free: 20.04 } : {} }).mount();
  try { assert.equal(supervisor.card._storageData.usedPercent, 79.9); } finally { supervisor.close(); }
});

test('household members get no administrator instructions; administrators do', async () => {
  const explain = (admin, language, key, state) => {
    const f = setup({ admin, language });
    try {
      f.hass.states[KEYS[key]] = state; f.hass.entities['sensor.db'] = { entity_id: 'sensor.db', platform: 'ha_storage_monitor', translation_key: 'database_size' };
      f.hass.states['sensor.db'] = state; f.card.hass = f.hass;
      if (admin) return f.card._categoryWhy({ measured: false, name: 'Database (Recorder)' });
      return key === 'database_size' ? f.root().querySelector('[data-smon-entity="sensor.db"] [data-smon-why]').textContent
        : f.root().querySelector(`[data-smon-entity="${KEYS[key]}"] [data-smon-why]`)?.textContent || '';
    } finally { f.close(); }
  };
  for (const [language, forbidden, ask] of [['en', /Settings →|Turn the Recorder on/, /administrator/], ['pl', /Ustawienia →|Włącz Recorder/, /administrator/]]) {
    for (const reason of ['recorder_not_loaded', 'engine_unsupported', 'query_failed']) {
      const text = explain(false, language, 'database_size', { state: 'unknown', attributes: { reason } });
      assert.doesNotMatch(text, forbidden); assert.match(text, ask);
      assert.match(explain(true, language, 'database_size', { state: 'unknown', attributes: { reason } }), forbidden, 'administrator');
    }
    for (const [key, state] of [['last_backup', { state: 'unknown', attributes: { last_attempt_failed: false } }], ['full_in_days', { state: 'unknown', attributes: { reason: 'future_clock' } }]]) {
      const text = explain(false, language, key, state);
      assert.doesNotMatch(text, forbidden); assert.match(text, ask);
    }
  }
});

test('the card adds no tint of its own over the shared card layout', () => {
  const css = SOURCE.slice(SOURCE.indexOf('const SMON_SMALL_CSS'), SOURCE.indexOf('`;', SOURCE.indexOf('const SMON_SMALL_CSS')));
  assert.ok(css.length > 50);
  assert.doesNotMatch(css, /data-state=(?:warn|error)/);
});
