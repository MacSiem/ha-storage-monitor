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

// ---- 5.4.7, second round: a new, enabled, disabled or never added integration ----
const SIZES = ['full', 'button', 'tile', 'compact'];
const shown = f => (f.root().querySelector('#content') || f.root().querySelector('.hat-l')).textContent.replace(/\s+/g, ' ').trim();
const openLabel = f => f.root().getElementById('storage-open-full')?.getAttribute('aria-label') || '';
const statusReads = f => f.calls.filter(type => type === 'ha_storage_monitor/status').length;
const entryReads = f => f.calls.filter(type => type === 'config_entries/get').length;
// Home Assistant has none of the integration's entities.
function bare(options, entries) {
  const f = setup({ states: {}, ...options, ws: async message => {
    if (message.type === 'config_entries/get') { if (entries instanceof Error) throw entries; return entries; }
    throw Object.assign(new Error('Unknown command.'), { code: 'unknown_command' });
  } });
  f.registry = f.hass.entities; f.hass.entities = {};
  return f;
}

test('a newly added or enabled integration is read as soon as one entity is live', async () => {
  let loaded = false;
  const f = setup({ states: {}, ws: async message => { if (message.type === 'config_entries/get') return []; if (!loaded) throw notLoaded(); return status(); } });
  const registry = f.hass.entities; f.hass.entities = {};
  await f.mount();
  try {
    assert.ok(f.root().querySelector('[data-smon-not-loaded]'));
    loaded = true; f.hass.entities = registry;
    await f.set({ [KEYS.problem]: live()[KEYS.problem] });
    assert.equal(f.root().querySelector('[data-smon-not-loaded]'), null);
    assert.match(shown(f), /40/);
  } finally { f.close(); }
});

test('live entities with a lasting "not loaded" answer do not cause a flood of reads', async () => {
  const f = await setup({ ws: async () => { throw notLoaded(); } }).mount();
  const now = f.dom.window.Date.now, start = now();
  try {
    let at = start;
    f.dom.window.Date.now = () => at;
    const before = statusReads(f);
    for (let second = 0; second < 600; second++) { at = start + second * 1000; f.card.hass = { ...f.hass }; if (second % 5 === 0) await f.settle(); }
    const reads = statusReads(f) - before;
    assert.ok(reads >= 4 && reads <= 12, `${reads} reads in 10 minutes`);
  } finally { f.dom.window.Date.now = now; f.close(); }
});

test('the next try does not wait for a change in Home Assistant', async () => {
  let loaded = false;
  const f = setup({ ws: async () => { if (!loaded) throw notLoaded(); return status(); } });
  const timers = [];
  f.dom.window.setTimeout = (action, delay) => { timers.push([delay, action]); return timers.length; };
  await f.mount(); await f.set(live());
  try {
    assert.ok(f.root().querySelector('[data-smon-not-loaded]'));
    loaded = true;
    const real = f.dom.window.Date.now; f.dom.window.Date.now = () => real() + 6000;
    timers.filter(([delay]) => delay === 5050).at(-1)[1]();
    await f.settle(); f.card._doUpdateContent();
    assert.equal(f.root().querySelector('[data-smon-not-loaded]'), null);
  } finally { f.close(); }
});

for (const language of ['en', 'pl']) for (const admin of [true, false]) test(`while Home Assistant starts no size gives an alarm (${language}, ${admin ? 'administrator' : 'household'})`, async () => {
  const words = language === 'pl' ? 'Home Assistant się uruchamia' : 'Home Assistant is starting';
  for (const variant of SIZES) for (const states of [gone(), {}]) {
    let loaded = false;
    const f = setup({ language, admin, states, config: { variant }, ws: async () => { if (!loaded) throw notLoaded(); return status(); } });
    const registry = f.hass.entities;
    if (!Object.keys(states).length) f.hass.entities = {};
    f.hass.config = { ...f.hass.config, state: 'NOT_RUNNING' };
    await f.mount();
    try {
      assert.ok(shown(f).includes(words), `${variant}: ${shown(f)}`);
      assert.doesNotMatch(shown(f) + openLabel(f), /not loaded|nie jest załadowany|Unavailable|Niedostępna|Settings →|Ustawienia →|dministrator/);
      if (variant !== 'full') assert.equal(f.root().querySelector('.hat-l').dataset.state, 'idle');
      assert.equal(entryReads(f), 0);
      loaded = true; f.hass.entities = registry; f.hass.config = { ...f.hass.config, state: 'RUNNING' };
      await f.set(live());
      assert.ok(!shown(f).includes(words)); assert.match(shown(f), /40/, `${variant}: data by itself`);
    } finally { f.close(); }
  }
  const f = setup({ language, admin, states: gone(), ws: async () => { throw notLoaded(); } });
  f.hass.config = { ...f.hass.config, state: 'STARTING' }; await f.mount();
  try {
    f.hass.config = { ...f.hass.config, state: 'RUNNING' }; await f.set(gone());
    assert.equal(shown(f), TEXT[language][admin ? 'admin' : 'member'], 'started and still not loaded');
  } finally { f.close(); }
});

const ENTRY = { domain: 'ha_storage_monitor', source: 'user', state: 'not_loaded', disabled_by: null };
const WHY = [
  ['disabled', [{ ...ENTRY, disabled_by: 'user' }], { en: [/Storage Monitor is disabled\. In Settings → Devices & services, enable/, /Storage Monitor is disabled\. Ask an administrator to enable/, /Storage Monitor is disabled/],
    pl: [/Storage Monitor jest wyłączony\. W menu Ustawienia → Urządzenia oraz usługi włącz/, /Storage Monitor jest wyłączony\. Poproś administratora o włączenie/, /Storage Monitor jest wyłączony/] }],
  ['not loaded', [{ ...ENTRY, state: 'setup_error' }], { en: [/is not loaded\. In Settings/, /is not loaded\. Ask an administrator/, /is not loaded/],
    pl: [/nie jest załadowany\. W menu Ustawienia/, /nie jest załadowany\. Poproś administratora/, /nie jest załadowany/] }],
  ['not set up', [], { en: [/is not set up\. In Settings → Devices & services, add/, /not set up yet\. An administrator can add it/, /Integration not set up/],
    pl: [/nie jest skonfigurowany\. W menu Ustawienia → Urządzenia oraz usługi dodaj/, /jeszcze nie skonfigurowano\. Może ją dodać administrator/, /Integracja nieskonfigurowana/] }],
];
for (const [name, entries, words] of WHY) for (const language of ['en', 'pl']) for (const admin of [true, false]) {
  test(`without entities the card says that the integration is ${name} (${language}, ${admin ? 'administrator' : 'household'})`, async () => {
    for (const components of [['ha_storage_monitor'], ['hassio'], []]) for (const variant of SIZES) {
      const f = bare({ language, admin, config: { variant } }, entries);
      f.hass.config = { ...f.hass.config, components }; await f.mount(); await f.settle(); f.card._doUpdateContent();
      try {
        const text = shown(f);
        assert.match(text, words[language][variant === 'full' ? (admin ? 0 : 1) : 2], `${components} ${variant}`);
        assert.doesNotMatch(text + openLabel(f), /No access|Brak dostępu|Sign in with|Zaloguj się|Administrator only|Tylko dla administratora/);
        assert.equal(entryReads(f), 1, 'one question');
        for (let i = 0; i < 20; i++) await f.set({ 'sun.sun': { state: String(i), attributes: {} } });
        assert.equal(entryReads(f), 1, 'not repeated with every change');
      } finally { f.close(); }
    }
  });
}

test('the question about the entry: a failed answer keeps the card as it was and is repeated ever more rarely', async () => {
  const f = bare({ admin: false }, new Error('offline'));
  f.hass.config = { ...f.hass.config, components: ['hassio'] }; await f.mount(); await f.settle();
  const now = f.dom.window.Date.now, start = now();
  try {
    assert.match(shown(f), /Administrator access required/);
    let at = start; f.dom.window.Date.now = () => at;
    for (let second = 0; second < 600; second++) { at = start + second * 1000; f.card.hass = { ...f.hass }; if (second % 5 === 0) await f.settle(); }
    assert.ok(entryReads(f) >= 4 && entryReads(f) <= 12, `${entryReads(f)} questions in 10 minutes`);
  } finally { f.dom.window.Date.now = now; f.close(); }
});

test('disabling a running integration is said at once, and with the integration nobody asks about it', async () => {
  let disabled = false;
  const f = setup({ language: 'pl', ws: async message => { if (message.type === 'config_entries/get') return [{ ...ENTRY, disabled_by: 'user' }];
    if (disabled) throw notLoaded(); return status(); } });
  const registry = f.hass.entities; await f.mount();
  try {
    assert.equal(entryReads(f), 0);
    disabled = true; f.hass.entities = {}; await f.set({});
    assert.match(shown(f), /Storage Monitor jest wyłączony\. W menu/);
    disabled = false; f.hass.entities = registry; await f.set(live());
    assert.match(shown(f), /40/);
  } finally { f.close(); }
});

test('what was not ready while Home Assistant was starting is read again when it has started', async () => {
  let ready = false;
  const f = setup({ states: {}, config: { backend_entry_id: undefined, backend_source: undefined }, ws: async message => {
    if (!ready) throw Object.assign(new Error('Unknown command.'), { code: 'unknown_command' });
    return message.endpoint === '/host/info' ? { disk_total: 100, disk_used: 40, disk_free: 60 } : {}; } });
  f.hass.entities = {}; f.hass.config = { ...f.hass.config, components: ['lovelace'], state: 'STARTING' };
  await f.mount();
  try {
    assert.equal(shown(f), 'Home Assistant is starting');
    ready = true; f.hass.config = { ...f.hass.config, state: 'RUNNING' }; await f.set({});
    assert.match(shown(f), /40/);
  } finally { f.close(); }
});
