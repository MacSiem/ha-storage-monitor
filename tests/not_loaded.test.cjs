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
  pl: { admin: 'Storage Monitor nie jest załadowany. W menu Ustawienia → Urządzenia oraz usługi znajdź integrację „Storage Monitor” i dodaj ją, włącz albo wybierz „Wczytaj ponownie”.',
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
const shown = f => (f.root().querySelector('#content') || f.root().querySelector('.hat-l')).textContent.replace(/\s+/g, ' ').trim()
  .replace(/\d{1,2}:\d{2}/g, 'hh:mm'); // "7:40" is not the 40 % that some tests look for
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

// Home Assistant changes something every few milliseconds, also while an answer is on its way.
// Time is counted in rounds, not on the wall clock: a slow answer comes eight rounds after it was asked for.
const unanswered = [];
const slowly = () => new Promise(resolve => unanswered.push({ resolve, age: 0 }));
async function round() {
  for (const asked of [...unanswered]) if (++asked.age >= 8) { unanswered.splice(unanswered.indexOf(asked), 1); asked.resolve(); }
  await new Promise(resolve => setTimeout(resolve, 1));
}
const idle = async (rounds = 50) => { for (let i = 0; i < rounds; i++) await round(); };
// A new `hass` in every round, until `done` or the limit.
async function busy(f, rounds, look = () => {}, done = () => false) {
  for (let i = 0; i < rounds && !done(); i++) { f.card.hass = { ...f.hass }; look(shown(f)); await round(); }
}
const sleep = async ms => new Promise(resolve => setTimeout(resolve, ms));

for (const variant of SIZES) test(`a slow "not loaded" answer in a busy Home Assistant: no flood and the reason stays on screen (${variant})`, async () => {
  const f = await setup({ language: 'pl', config: { variant }, ws: async () => { await slowly(); throw notLoaded(); } }).mount();
  const now = f.dom.window.Date.now; let ahead = 0;
  try {
    f.dom.window.Date.now = () => now() + ahead;
    await busy(f, 1000, () => {}, () => statusReads(f) >= 2); await busy(f, 50); // the first answer and the read right after it
    const before = statusReads(f), texts = new Set();
    await busy(f, 100, text => texts.add(text));
    assert.ok(statusReads(f) - before <= 1, `${statusReads(f) - before} reads`);
    for (const step of [6000, 11000, 21000, 41000]) {
      const reads = statusReads(f); ahead += step;
      await busy(f, 1000, text => texts.add(text), () => statusReads(f) > reads); await busy(f, 50, text => texts.add(text));
      assert.equal(statusReads(f) - reads, 1, `one read after ${step} ms`);
      ahead += step / 4; await busy(f, 20, text => texts.add(text));
      assert.equal(statusReads(f) - reads, 1, 'and each pause is longer');
    }
    assert.equal(texts.size, 1, [...texts].join(' | '));
    assert.match([...texts][0], /nie jest załadowany/);
  } finally { f.dom.window.Date.now = now; f.close(); }
});

for (const variant of SIZES) for (const admin of [true, false]) test(`a slow answer about the entry in a busy Home Assistant is asked for once (${variant}, ${admin ? 'administrator' : 'household'})`, async () => {
  for (const fails of [true, false]) {
    const f = setup({ language: 'pl', admin, states: {}, config: { variant, backend_entry_id: undefined }, ws: async message => {
      await slowly();
      if (message.type !== 'config_entries/get') throw notLoaded();
      if (fails) throw new Error('offline'); return [{ ...ENTRY, disabled_by: 'user' }]; } });
    f.hass.entities = {}; await f.mount();
    try {
      await busy(f, 30);
      const texts = new Set(); await busy(f, 60, text => texts.add(text));
      assert.equal(entryReads(f), 1); assert.ok(statusReads(f) <= 1);
      assert.equal(texts.size, 1, [...texts].join(' | '));
      if (!fails) assert.match([...texts][0], /jest wyłączony/);
    } finally { f.close(); }
  }
});

test('another error between two "not loaded" answers does not start the pauses again', async () => {
  let error = notLoaded();
  const f = await setup({ ws: async () => { throw error; } }).mount();
  const now = f.dom.window.Date.now; let ahead = 0;
  f.dom.window.Date.now = () => now() + ahead;
  const change = async () => { f.card.hass = { ...f.hass }; await f.settle(); };
  try {
    for (const step of [0, 6000, 11000, 21000]) { ahead += step; await change(); }
    error = Object.assign(new Error('x'), { code: 'unavailable', translation_key: 'read_failed' });
    await f.card._loadStorageData({ background: true }); await change();
    error = notLoaded(); await f.card._loadStorageData({ background: true });
    const reads = statusReads(f); ahead += 10000; await change();
    assert.equal(statusReads(f), reads, 'the 40 s pause still counts');
  } finally { f.dom.window.Date.now = now; f.close(); }
});

for (const variant of SIZES) test(`the first read after the start is not announced as "not loaded" (${variant})`, async () => {
  let loaded = false;
  const f = setup({ config: { variant }, ws: async () => { await slowly(); if (!loaded) throw notLoaded(); return status(); } });
  f.hass.config = { ...f.hass.config, state: 'STARTING' }; await f.mount(); await busy(f, 60);
  try {
    assert.match(shown(f), /Home Assistant is starting/);
    loaded = true; f.hass.config = { ...f.hass.config, state: 'RUNNING' };
    await busy(f, 1000, text => assert.doesNotMatch(text, /not loaded/), () => /40/.test(shown(f)));
    assert.match(shown(f), /40/);
  } finally { f.close(); }
});

test('an answer slower than the pause between two tries does not end the trying', async () => {
  let loaded = false;
  const f = setup({ ws: async () => { await slowly(); if (!loaded) throw notLoaded(); return status(); } });
  const timers = [], real = f.dom.window.setTimeout, now = f.dom.window.Date.now; let ahead = 0;
  f.dom.window.setTimeout = (action, delay) => { timers.push([delay, action]); return delay > 1000 || delay === 50 ? timers.length : real(action, delay); };
  f.dom.window.Date.now = () => now() + ahead;
  await f.mount(); await idle();
  try {
    f.card.hass = { ...f.hass }; ahead += 6000; // the pause is over before the answer
    timers.filter(([delay]) => delay === 5050).at(-1)[1](); await idle();
    loaded = true; const wake = timers.filter(([delay]) => delay === 50).at(-1);
    assert.ok(wake, 'a new wake-up after the answer'); wake[1](); await idle();
    assert.match(shown(f), /40/);
  } finally { f.dom.window.Date.now = now; f.close(); }
});

// The integration was removed and added again: a new entry with new disk ids.
function readded({ disks = ['disk-new'], entries = [{ ...ENTRY, state: 'loaded', entry_id: 'entry-2' }], ...options } = {}) {
  const asked = [];
  const f = setup({ ...options, ws: async message => {
    asked.push(message);
    if (message.type === 'config_entries/get') { if (entries instanceof Error) throw entries; return entries; }
    if (message.entry_id !== 'entry-2') throw notLoaded();
    if (message.type.endsWith('/history')) throw Object.assign(new Error('x'), { code: 'unavailable', translation_key: 'read_failed' });
    const answer = status(), [one] = answer.sources; answer.entry_id = 'entry-2';
    answer.sources = disks.map(id => ({ ...one, source: { ...one.source, source_uuid: id, label: id }, forecast: { ...one.forecast, source_uuid: id } }));
    return answer; } });
  return Object.assign(f, { asked });
}

for (const variant of SIZES) test(`a card set to an entry that was removed and added again uses the new one (${variant})`, async () => {
  const f = await readded({ config: { variant } }).mount();
  try {
    assert.match(shown(f), /40/); assert.doesNotMatch(shown(f), /not loaded/);
    f.asked.length = 0; await f.card._loadStorageData({ background: true }); await f.settle();
    assert.deepEqual(f.asked.map(m => [m.type, m.entry_id]), [['ha_storage_monitor/status', 'entry-2']], 'remembered');
    for (let i = 0; i < 20; i++) await f.set(live());
    assert.equal(f.asked.length, 1, 'and stable');
  } finally { f.close(); }
});

test('an entry added again: its history, the window of a small card, the editor and a placed card use it too', async () => {
  const f = await readded({ config: { default_tab: 'trend' } }).mount();
  try {
    await f.card._loadStorageHistory(); await f.settle();
    assert.equal(f.asked.filter(m => m.type.endsWith('/history')).at(-1).entry_id, 'entry-2');
    assert.equal(f.asked.filter(m => m.type.endsWith('/history')).at(-1).source_uuid, 'disk-new');
    const placed = f.card._placementConfigV53();
    assert.deepEqual([placed.backend_entry_id, placed.backend_source], ['entry-2', 'auto']);
    const editor = f.dom.window.document.createElement('ha-storage-monitor-editor');
    editor.setConfig({ backend_entry_id: 'entry-1', backend_source: 'auto' });
    f.dom.window.document.body.append(editor); editor.hass = f.hass; await f.settle();
    await editor._loadNativeEditorSources(); await f.settle();
    assert.equal(editor._nativeEditorError, false); assert.equal(editor._nativeEditorStatus.entryId, 'entry-2');
  } finally { f.close(); }
  const small = await readded({ config: { variant: 'tile' } }).mount();
  small.dom.window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  try {
    small.root().getElementById('storage-open-full').click(); await small.settle();
    const view = small.card._fullView?._card; assert.ok(view, 'the window is open');
    assert.equal(view._nativeEntryId(), 'entry-2');
    assert.match(view.shadowRoot.querySelector('#content').textContent, /40/);
  } finally { small.close(); }
});

for (const language of ['en', 'pl']) test(`an entry that cannot be found gives a reason that says what to do (${language})`, async () => {
  const pl = language === 'pl', check = async (options, expected, live = true) => {
    const f = readded({ language, ...options }); if (!live) { f.hass.entities = {}; f.hass.states = {}; }
    await f.mount(); await f.settle(); f.card._doUpdateContent();
    try { assert.match(shown(f), expected); } finally { f.close(); }
  };
  await check({ disks: ['disk-new', 'disk-two'] }, pl ? /Wybierz system plików do wyświetlenia/ : /Choose the filesystem to display/);
  await check({ entries: [] }, pl ? /nie jest skonfigurowany\. W menu/ : /is not set up\. In Settings/, false);
  await check({ entries: [{ ...ENTRY, entry_id: 'entry-3', state: 'setup_error' }] }, pl ? /nie jest załadowany\. W menu/ : /is not loaded\. In Settings/);
  await check({ entries: new Error('offline') }, pl ? /nie jest załadowany\. W menu/ : /is not loaded\. In Settings/);
});

// Two disks: /config 40 %, /media 70 %; the entities name their disk by its id.
const DISKS = { 'disk-config': ['sensor.storage_monitor_config_used_percent', 40], 'disk-media': ['sensor.storage_monitor_media_used_percent', 70] };
function disks(config, { ids = Object.keys(DISKS), ...options } = {}) {
  // A good backup must not take the place of the reason.
  const states = { ...live(), [KEYS.last_backup]: { state: new Date(Date.now() - 3600000).toISOString(), attributes: {} } }, set = { ids };
  for (const id of ids) states[DISKS[id][0]] = { state: String(DISKS[id][1]), attributes: { source_uuid: id } };
  if (!ids.includes('disk-config')) delete states[DISKS['disk-config'][0]];
  const f = setup({ ...options, states, config, ws: async () => {
    if (options.fails) throw Object.assign(new Error('x'), { code: 'unavailable', translation_key: 'read_failed' });
    const answer = status(), [one] = answer.sources;
    answer.sources = set.ids.map(id => ({ ...one, source: { ...one.source, source_uuid: id, label: id }, forecast: { ...one.forecast, source_uuid: id },
      current: { ...one.current, used_bytes: DISKS[id][1] * 1e9, free_bytes: (100 - DISKS[id][1]) * 1e9 } }));
    return answer; } });
  f.hass.entities = { ...f.hass.entities };
  if (!ids.includes('disk-config')) delete f.hass.entities[DISKS['disk-config'][0]];
  if (ids.includes('disk-media')) f.hass.entities[DISKS['disk-media'][0]] = { entity_id: DISKS['disk-media'][0], platform: 'ha_storage_monitor', translation_key: 'used_percent' };
  return Object.assign(f, { set_: set });
}

for (const language of ['en', 'pl']) for (const variant of SIZES) test(`no size shows another disk than the chosen one (${variant}, ${language})`, async () => {
  const pl = language === 'pl', small = variant !== 'full', look = async (f, expected, never = /\d\s?%/) => {
    try { await f.mount(); assert.match(shown(f), expected); assert.doesNotMatch(shown(f), never); return shown(f); } finally { f.close(); }
  };
  const missing = pl ? /Wybrany system plików jest niedostępny\. Wybierz źródło ponownie/ : /selected filesystem is unavailable\. Choose a source/;
  const choose = pl ? /Wybierz system plików do wyświetlenia/ : /Choose the filesystem to display/;
  // An explicit choice that is gone, also after the integration was added again.
  await look(disks({ variant, backend_source: 'disk-old' }, { language, ids: ['disk-config'] }), missing);
  await look(readded({ language, config: { variant, backend_source: 'disk-old' } }), missing);
  await look(disks({ variant }, { language }), choose);
  await look(disks({ variant, backend_source: 'disk-config' }, { language }), /40\s?%/, /70/);
  if (!small) return;
  // A failed read keeps the entity of the chosen disk, never the fullest one.
  await look(disks({ variant, backend_source: 'disk-config' }, { language, fails: true }), /40\s?%/, /70/);
  await look(disks({ variant }, { language, fails: true }), /./);
  const member = { language, admin: false }, orders = /[Ww]ybierz|[Cc]hoose |Settings|Ustawienia/;
  const never = new RegExp(`${orders.source}|\\d\\s?%`);
  await look(disks({ variant, backend_source: 'disk-config' }, member), /40\s?%/, /70/);
  await look(disks({ variant, backend_source: 'disk-old' }, member), pl ? /Dysk wybrany dla tej karty jest niedostępny/ : /disk chosen for this card is not available/, never);
  await look(disks({ variant }, member), pl ? /Dla tej karty nie wybrano dysku/ : /No disk is chosen for this card/, never);
  await look(disks({ variant }, { ...member, ids: ['disk-config'] }), /40\s?%/, /70/);
  // A pair of sensors chosen instead of the integration.
  const pair = { variant, backend_entry_id: undefined, backend_source: undefined, measured_history: { used_entity: 'sensor.gone', total_entity: 'sensor.gone_too', scope: '/x' } };
  await look(disks(pair, { language }), /./);
  await look(disks(pair, member), pl ? /Tylko dla administratora/ : /Administrator only/);
});

test('before the first answer a small size shows only the entity of the chosen disk', async () => {
  for (const [backend_source, expected] of [['disk-config', /40%/], ['disk-old', /Waiting for data/], ['auto', /Waiting for data/]]) {
    const f = disks({ variant: 'tile', backend_source }); f.hass.callWS = () => new Promise(() => {}); await f.mount();
    try { assert.match(shown(f), expected); assert.doesNotMatch(shown(f), /70/); } finally { f.close(); }
  }
});

test('a tap of a household member opens the chosen disk', async () => {
  const f = await disks({ variant: 'tile', backend_source: 'disk-config' }, { admin: false }).mount(), opened = [];
  f.card.addEventListener('hass-more-info', event => opened.push(event.detail.entityId));
  try { f.root().getElementById('storage-open-full').click(); assert.deepEqual(opened, [DISKS['disk-config'][0]]); } finally { f.close(); }
});

test('a disk picked on the card and then removed from the options is not replaced by another', async () => {
  const f = await disks({}).mount();
  try {
    f.card._nativeSourceUuid = 'disk-media'; await f.card._loadStorageData(); await f.settle(); f.card._doUpdateContent();
    assert.match(shown(f), /70/);
    f.set_.ids = ['disk-config']; await f.card._loadStorageData({ background: true }); await f.settle(); f.card._doUpdateContent();
    assert.match(shown(f), /selected filesystem is unavailable/); assert.doesNotMatch(shown(f), /40/);
  } finally { f.close(); }
});

for (const variant of SIZES) test(`"not loaded" right after a reconnection is asked again in a quiet Home Assistant (${variant})`, async () => {
  let loaded = true; const f = setup({ config: { variant }, ws: async () => { if (!loaded) throw notLoaded(); return status(); } }), timers = [], real = f.dom.window.setTimeout;
  f.dom.window.setTimeout = (action, delay) => { if (delay < 5000) return real(action, delay); timers.push([delay, action]); return timers.length; };
  await f.mount();
  try {
    f.hass.connection.connected = false; await f.set(live());
    loaded = false; f.hass.connection.connected = true; timers.length = 0; await f.set(live());
    assert.match(shown(f), /not loaded/);
    loaded = true; const wake = timers.filter(([delay]) => delay === 5050).at(-1); assert.ok(wake, 'a wake-up');
    wake[1](); await f.settle(); f.card._doUpdateContent();
    assert.match(shown(f), /40/);
  } finally { f.close(); }
});

test('an entry that exists and is only not loaded is never replaced', async () => {
  const f = await readded({ entries: [{ ...ENTRY, entry_id: 'entry-1' }] }).mount();
  try { assert.match(shown(f), /not loaded/); assert.deepEqual(f.asked.map(m => m.entry_id), ['entry-1', undefined], 'nor read twice'); } finally { f.close(); }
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

test('the question about the entry: a failed answer is said and the question is repeated ever more rarely', async () => {
  const f = bare({ admin: false }, new Error('offline'));
  f.hass.config = { ...f.hass.config, components: ['hassio'] }; await f.mount(); await f.settle();
  const now = f.dom.window.Date.now, start = now();
  try {
    assert.match(shown(f), /Home Assistant did not answer whether Storage Monitor is running/);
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

const critical = sources => ({ state: 'on', attributes: { reasons: ['disk_critical'], ...(sources && { disk_critical_sources: sources }) } });
test('a disk that will soon be full is red for a household member on its own card only', async () => {
  const level = async (chosen, ids, problem) => {
    const f = disks({ variant: 'tile', backend_source: chosen }, { admin: false, ids }); f.hass.states[KEYS.problem] = problem;
    // The forecast is short, and its entity is switched off.
    delete f.hass.states[KEYS.full_in_days]; await f.mount();
    try { return f.root().querySelector('.hat-l').dataset.state; } finally { f.close(); }
  };
  assert.equal(await level('disk-config', ['disk-config'], critical()), 'error', 'the only disk');
  assert.equal(await level('disk-config', undefined, critical(['disk-config'])), 'error');
  assert.equal(await level('disk-config', undefined, critical(['disk-media'])), 'ok', 'the other disk');
  assert.equal(await level('disk-config', undefined, critical()), 'ok', 'unknown which');
  assert.equal(await level('disk-config', ['disk-config'], critical(['disk-media'])), 'ok', 'the other disk, whose entity is switched off');
});

for (const language of ['en', 'pl']) for (const variant of ['button', 'tile', 'compact']) test(`before the restart that ends an update the disk is not called unavailable (${variant}, ${language})`, async () => {
  const pl = language === 'pl', make = admin => { const f = disks({ variant, backend_source: 'disk-config' }, { language, admin, fails: true });
    for (const state of Object.values(f.hass.states)) delete state.attributes.source_uuid; return f; };
  const wrong = /niedostępn|not available|unavailable|\d\s?%/;
  for (const admin of [true, false]) {
    const f = await make(admin).mount();
    try {
      assert.match(shown(f), admin ? (pl ? /Uruchom ponownie Home Assistant, aby dokończyć aktualizację/ : /Restart Home Assistant to finish the update/)
        : (pl ? /Trwa aktualizacja Storage Monitora/ : /Storage Monitor is being updated/));
      assert.doesNotMatch(shown(f), admin ? /\d\s?%/ : wrong);
      if (!admin) { assert.doesNotMatch(shown(f), /Uruchom|Restart/); assert.equal(f.root().querySelector('.hat-l').dataset.state, 'idle', 'calm'); }
    } finally { f.close(); }
  }
  // A chosen disk that cannot be read has no attributes: that is not an update.
  const f = disks({ variant, backend_source: 'disk-config' }, { language, admin: false });
  f.hass.states[DISKS['disk-config'][0]] = { state: 'unavailable', attributes: {} }; await f.mount();
  try { assert.doesNotMatch(shown(f), /aktualizacj|updated/); } finally { f.close(); }
});

// Requests that wait until the test answers them.
function waiting(config = {}) {
  const asked = [], f = setup({ config, ws: () => new Promise((resolve, reject) => asked.push({ resolve, reject })) });
  return Object.assign(f, { asked });
}

test('a request that never ends: the next one is sent after the time limit, and Home Assistant is not flooded', async () => {
  const f = waiting(), now = f.dom.window.Date.now, start = now(); f.card._trendDeadlineMs = 1000; // longer than a slow machine needs to mount the card
  await f.mount();
  try {
    assert.equal(f.asked.length, 1);
    f.card._loadStorageData({ background: true }); await f.settle(); assert.equal(f.asked.length, 1, 'not twice before the limit');
    f.card._trendDeadlineMs = 20; await sleep(1100); f.card._doUpdateContent();
    assert.match(shown(f), /timed out/);
    let at = start; f.dom.window.Date.now = () => at;
    for (let second = 0; second < 600; second++) { at = start + second * 1000; f.card.hass = { ...f.hass }; if (second % 5 === 0) await sleep(25); }
    assert.ok(f.asked.length >= 4 && f.asked.length <= 7, `${f.asked.length} requests in 10 minutes`);
    f.dom.window.Date.now = now;
    f.card._loadStorageData(); await f.settle(); const last = f.asked.at(-1);
    f.asked[0].resolve(status(70e9)); await f.settle(); f.card._doUpdateContent();
    assert.doesNotMatch(shown(f), /70/, 'the late answer is ignored');
    last.resolve(status(55e9)); await f.settle(); f.card._doUpdateContent();
    assert.match(shown(f), /55/); assert.doesNotMatch(shown(f), /70/);
  } finally { f.dom.window.Date.now = now; f.close(); }
});

for (const same of [true, false]) test(`a request lost with its connection does not hold up the next one (${same ? 'the same' : 'a new'} connection)`, async () => {
  const f = await waiting().mount(), connection = f.hass.connection;
  try {
    assert.equal(f.asked.length, 1);
    if (same) { connection.connected = false; await f.set(live()); connection.connected = true; }
    else f.hass.connection = { ...connection };
    await f.set(live()); assert.equal(f.asked.length, 2, 'asked again at once');
    for (let i = 0; i < 20; i++) await f.set(live());
    assert.equal(f.asked.length, 2, 'once');
    f.asked[1].resolve(status(55e9)); await f.settle(); f.asked[0].resolve(status(70e9)); await f.settle(); f.card._doUpdateContent();
    assert.match(shown(f), /55/); assert.doesNotMatch(shown(f), /70/, 'the answer of the old connection');
  } finally { f.close(); }
});

// The card has no subscription that Home Assistant could lose: it reads again by itself.
for (const variant of SIZES) for (const dropped of [true, false]) test(`${dropped ? 'connected before the commands are registered' : 'reloaded without losing the connection'}: no old value stays (${variant})`, async () => {
  let ready = true, used = 40e9; const f = setup({ config: { variant }, ws: async () => { if (ready) return status(used);
    throw dropped ? Object.assign(new Error('Unknown command.'), { code: 'unknown_command' }) : notLoaded(); } });
  f.hass.connection.subscribeMessage = f.hass.connection.subscribeEvents = () => assert.fail('a subscription');
  await f.mount();
  try {
    assert.match(shown(f), /40/);
    if (dropped) { f.hass.connection.connected = false; await f.set(live()); f.hass.connection.connected = true; }
    ready = false; used = 55e9; await f.set(gone());
    assert.match(shown(f), /not loaded/); assert.doesNotMatch(shown(f), /40/);
    ready = true; const next = live(); next[KEYS.used_percent].state = '55'; await f.set(next);
    assert.match(shown(f), /55/); assert.doesNotMatch(shown(f), /40/);
  } finally { f.close(); }
});

test('a history request of the integration that never ends does not hold up the next one', async () => {
  const asked = [], f = setup({ config: { default_tab: 'trend' }, ws: message => message.type.endsWith('/history')
    ? new Promise(resolve => asked.push(resolve)) : Promise.resolve(status()) });
  f.card._trendDeadlineMs = 20;
  await f.mount();
  try {
    await f.settle(); // the history tab reads by itself, this request never ends
    assert.equal(asked.length, 1);
    await sleep(40); assert.equal(f.card._trendState, 'timeout'); await f.set(live()); assert.equal(asked.length, 1, 'nothing by itself');
    f.card._trendDeadlineMs = 5000; f.card._loadStorageHistory(); await f.settle(); assert.equal(asked.length, 2);
    asked[0]({}); await f.settle(); assert.equal(f.card._trendState, 'loading', 'the late answer is ignored');
  } finally { f.close(); }
});

test('sizes use the decimal separator of the language', async () => {
  for (const [language, total, wrong] of [['pl', '536,7 GB', '536.7'], ['en', '536.7 GB', '536,7']]) {
    const f = await setup({ language, ws: async () => { const s = status(); Object.assign(s.sources[0].current, { total_bytes: 536.7e9, used_bytes: 440.1e9, free_bytes: 96.6e9 }); return s; } }).mount();
    try {
      const text = f.root().querySelector('.disk-gauge').textContent;
      assert.ok(text.includes(total) && !text.includes(wrong), text);
      assert.match(text, language === 'pl' ? /System plików/ : /Filesystem/); assert.doesNotMatch(text, /Host/, 'a disk is not a host');
      assert.equal(f.card._fmtSize(1536), language === 'pl' ? '1,5 GiB' : '1.5 GiB');
      assert.match(f.card._renderFiles(f.card._storageData), language === 'pl' ? /440,1 \/ 536,7 GB \(82%\)|440,1 \/ 536,7 GB \(81,9%\)/ : /440\.1 \/ 536\.7 GB/);
    } finally { f.close(); }
  }
});

test('a very long disk name does not make the disk picker wider than the card', () => {
  const rule = SOURCE.match(/\[data-storage-native-surface\] \{[^}]*\}/)[0];
  assert.match(rule, /grid-template-columns:minmax\(0,1fr\)/, 'jsdom has no layout; measured in Chromium: 1189 px before, 314 px now');
});

test('without a chosen disk the full card asks for it and says nothing about a forecast', async () => {
  const two = () => { const s = status(), other = JSON.parse(JSON.stringify(s.sources[0])); other.source.source_uuid = other.forecast.source_uuid = 'disk-b'; other.source.label = 'Other'; s.sources.push(other); return s; };
  for (const [config, asks] of [[{}, true], [{ backend_source: 'disk-b' }, false]]) {
    const f = await setup({ language: 'pl', ws: async () => two(), config }).mount();
    try {
      const surface = f.root().querySelector('[data-storage-native-surface]');
      assert.equal(/Wybierz system plików do wyświetlenia/.test(surface.textContent), asks);
      assert.equal(/Prognoza zapełnienia/.test(surface.textContent), !asks, surface.textContent);
    } finally { f.close(); }
  }
});

// The frontend hands `hass` to a card before it is on the page, and a quiet
// Home Assistant may not change it again for long.
for (const language of ['en', 'pl']) for (const variant of SIZES) {
  test(`a household member's card opened while the integration is disabled never says "not set up" (${language}, ${variant})`, async () => {
    let answer;
    const f = bare({ language, admin: false, config: { variant } }, new Promise(resolve => { answer = resolve; }));
    f.hass.config = { ...f.hass.config, components: [] };
    // A card as the frontend builds it: never connected before it gets `hass`.
    f.card.remove(); f.calls.length = 0;
    const card = f.dom.window.document.createElement('ha-storage-monitor');
    card.setConfig({ show_support: false, backend_entry_id: 'entry-1', backend_source: 'auto', variant });
    card.hass = f.hass; f.dom.window.document.body.append(card); f.card = card;
    const root = () => card.shadowRoot;
    const text = () => (root().querySelector('#content') || root().querySelector('.hat-l')).textContent.replace(/\s+/g, ' ').trim();
    const label = () => root().getElementById('storage-open-full')?.getAttribute('aria-label') || '';
    const frame = () => new Promise(resolve => f.dom.window.requestAnimationFrame(() => resolve()));
    await f.settle(); await frame(); await frame();
    try {
      const notSetUp = /not set up|nie skonfigurowano|Integracja nieskonfigurowana/;
      assert.equal(entryReads(f), 1, 'asked as soon as the card is on the page');
      assert.doesNotMatch(text() + label(), notSetUp, 'nothing is claimed before the answer');
      answer([{ ...ENTRY, disabled_by: 'user' }]); await f.settle(); await frame();
      assert.match(text(), language === 'pl' ? /Storage Monitor jest wyłączony/ : /Storage Monitor is disabled/);
      if (variant === 'full') assert.match(text(), language === 'pl' ? /Poproś administratora/ : /Ask an administrator/);
    } finally { f.close(); }
  });
}
test('a household member without an answer about the integration is not told that it is not set up', async () => {
  const f = bare({ admin: false }, new Error('offline'));
  f.hass.config = { ...f.hass.config, components: [] }; await f.mount(); await f.settle(); f.card._doUpdateContent();
  try {
    assert.doesNotMatch(shown(f), /not set up/);
    assert.match(shown(f), /Ask an administrator to check the integration/);
  } finally { f.close(); }
});
