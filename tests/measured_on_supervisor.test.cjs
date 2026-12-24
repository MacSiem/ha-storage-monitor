// HA OS / Supervised in automatic mode: the tabs keep the Supervisor view, while
// measured history and the fill forecast come from the Integration.
'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {JSDOM} = require('jsdom');

const HAOS = ['hassio', 'ha_storage_monitor'];
function source(id, label, now) {
  return {source: {kind: 'local_fs_samples', source_uuid: id, binding_revision: '1', label,
    scope: 'ha_process_filesystem', identity_quality: 'process_mount_namespace'},
    current: {used_bytes: 94e9, total_bytes: 100e9, free_bytes: 4e9, reserved_bytes: 2e9,
      measured_at: now, free_semantics: 'available_to_process', free_computed: false},
    forecast: {full_in_days: null, growth_bytes_per_day: null, method: 'ols_used_bytes_actual_elapsed_days',
      sample_count: 1, quality: 'unknown', reason: 'insufficient_samples', calculated_at: now, measured_at: now,
      source_uuid: id, segment_id: 'boot-a', window: {maximum_seconds: 604800, start: now, end: now, observed_seconds: 0},
      coverage: {successful_slots: 1, expected_slots: 1, ratio: 1, longest_gap_seconds: 0, schedule_seconds: 1800},
      confirmed_intervals: [], physical_continuity: 'unknown'}, error: null};
}

async function fixture({components = HAOS, config = {}, admin = true, labels = ['/config'], broken = false, language = 'en'} = {}) {
  const dom = new JSDOM('', {runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/'});
  let ahead = 0; // the card's clock, moved by the test
  const date = dom.window.Date.now, clock = dom.window.performance.now.bind(dom.window.performance);
  dom.window.Date.now = () => date() + ahead; dom.window.performance.now = () => clock() + ahead;
  dom.window.eval(readFileSync(join(__dirname, '../ha-storage-monitor.js'), 'utf8'));
  const now = Math.floor(Date.now() / 1000) - 1, calls = [];
  const hass = {language, locale: {language}, user: {id: 'u', is_admin: admin, is_active: true},
    connection: {connected: true, addEventListener() {}, removeEventListener() {}},
    config: {version: '2026.9.4', components: [...components, 'history', 'recorder'], config_dir: '/config', time_zone: 'Europe/Warsaw'},
    states: {},
    callWS: async msg => {
      calls.push(msg);
      if (msg.type === 'supervisor/api') {
        return msg.endpoint === '/host/info' ? {disk_total: 500, disk_used: 100, disk_free: 400, hostname: 'haos-host'} :
          msg.endpoint === '/addons' ? {addons: []} : {};
      }
      if (msg.type === 'ha_storage_monitor/status') {
        if (broken) throw Object.assign(new Error('not loaded'), {code: 'service_validation_error', translation_key: 'not_loaded'});
        return {schema_version: 1, entry_id: 'entry-1', read_at: now, permissions: {admin_only: true},
          sources: labels.map((label, i) => source('disk-' + i, label, now))};
      }
      if (msg.type === 'ha_storage_monitor/history') {
        const rows = [0, 1].map(i => ({source_uuid: msg.source_uuid, binding_revision: '1', segment_id: 'boot-a',
          sample_id: 's' + i, measured_at: now - (1 - i) * 1800, used_bytes: 94e9, total_bytes: 100e9,
          free_bytes: 4e9, reserved_bytes: 2e9, identity_quality: 'strong'}));
        return {entry_id: 'entry-1', binding_revision: '1', source_uuid: msg.source_uuid,
          requested_window: {start: now - 7 * 86400, end: now, seconds: 7 * 86400},
          observed_window: {start: rows[0].measured_at, end: now, seconds: 1800},
          rows, total_rows: 2, page_offset: 0, next_offset: null,
          coverage: {successful_slots: 2, expected_slots: 2, ratio: 1, longest_gap_seconds: 1800, schedule_seconds: 1800},
          segments: [{segment_id: 'boot-a', binding_revision: '1', start: rows[0].measured_at, end: now, sample_count: 2}],
          gaps: [], last_success: now, capped: false, confirmed_intervals: [], physical_continuity: 'unknown'};
      }
      throw Object.assign(new Error('unexpected'), {code: 'unknown_command'});
    }};
  dom.window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  dom.window.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  const card = dom.window.document.createElement('ha-storage-monitor');
  card.setConfig({type: 'custom:ha-storage-monitor', default_tab: 'trend', ...config});
  dom.window.document.body.append(card);
  card.hass = hass;
  const settle = async () => { for (let i = 0; i < 5; i++) await new Promise(resolve => setTimeout(resolve, 20)); };
  await settle();
  return {card, calls, settle, advance: ms => { ahead += ms; }, text: () => card.shadowRoot.textContent,
    asked: type => calls.filter(msg => msg.type === type).length,
    tab: async name => { card.shadowRoot.querySelector(`.tab-button[data-tab="${name}"]`).click(); await settle(); },
    loadHistory: async () => { card.shadowRoot.querySelector('.trend-load').click(); await settle(); },
    close() { card.remove(); dom.window.close(); }};
}
const SETUP = /select existing used\/capacity/;

test('HA OS with the integration: history and forecast from it, the other tabs stay on Supervisor', async () => {
  const f = await fixture();
  try {
    assert.doesNotMatch(f.text(), SETUP);
    const surface = () => f.card.shadowRoot.querySelector('[data-storage-native-surface]');
    assert.match(surface().querySelector('select').selectedOptions[0].textContent, /^\/config$/);
    assert.match(surface().textContent, /Fill forecast: unknown/);
    assert.equal(f.asked('ha_storage_monitor/history'), 1);
    assert.equal(f.asked('history/history_during_period'), 0);
    assert.match(f.text(), /\/config · Storage Monitor atomic samples/);
    await f.tab('overview');
    assert.equal(surface(), null);
    assert.equal(f.card._storageData.hostname, 'haos-host');
    assert.equal(f.card._storageData.diskTotal, 500);
    assert.doesNotMatch(f.text(), /\/config|Fill forecast/);
    await f.tab('trend');
    assert.ok(surface());
    assert.match(f.text(), /\/config · Storage Monitor atomic samples/); // the loaded history is kept
  } finally { f.close(); }
});

test('opening the card asks the integration once; a small card never asks', async () => {
  const full = await fixture();
  try { assert.equal(full.asked('ha_storage_monitor/status'), 1); } finally { full.close(); }
  for (const variant of ['compact', 'tile', 'button']) {
    const f = await fixture({config: {variant}});
    try {
      f.card.hass = {...f.card._hass};
      await f.settle();
      assert.equal(f.asked('ha_storage_monitor/status'), 0, variant);
    } finally { f.close(); }
  }
});

test('HA OS with several disks: the one holding the configuration is preselected', async () => {
  const f = await fixture({labels: ['/media/usb', '/config']});
  try {
    assert.equal(f.card.shadowRoot.querySelector('[data-storage-native-source]').value, 'disk-1');
    assert.equal(f.calls.find(msg => msg.type === 'ha_storage_monitor/history').source_uuid, 'disk-1');
    const picker = f.card.shadowRoot.querySelector('[data-storage-native-source]');
    picker.value = 'disk-0'; picker.dispatchEvent(new f.card.ownerDocument.defaultView.Event('change'));
    await f.settle();
    assert.equal(f.card.shadowRoot.querySelector('[data-storage-native-source]').value, 'disk-0');
    assert.equal(f.card._storageData.diskTotal, 500);
  } finally { f.close(); }
});

test('unchanged without the integration, when it is not loaded, with legacy and with chosen sensors', async () => {
  for (const [name, options, asked] of [
    ['without the integration', {components: ['hassio']}, false],
    ['integration not loaded', {broken: true}, null],
    ['legacy', {config: {data_source: 'legacy'}}, false],
    ['chosen sensors', {config: {measured_history: {used_entity: 'sensor.u', total_entity: 'sensor.t', scope: 'x', same_filesystem: true}}}, false],
  ]) {
    const f = await fixture(options);
    try {
      assert.match(f.text(), SETUP, name);
      assert.equal(f.card.shadowRoot.querySelector('[data-storage-native-surface]'), null, name);
      if (asked !== null) assert.equal(f.asked('ha_storage_monitor/status') > 0, asked, name);
    } finally { f.close(); }
  }
});

test('switching an automatic card to legacy drops the integration history', async () => {
  const f = await fixture();
  try {
    f.card.setConfig({type: 'custom:ha-storage-monitor', default_tab: 'trend', data_source: 'legacy'});
    await f.settle();
    assert.match(f.text(), SETUP);
    assert.equal(f.card.shadowRoot.querySelector('[data-storage-native-surface]'), null);
  } finally { f.close(); }
});

test('Core and an explicit integration source read the integration for every tab, as before', async () => {
  for (const options of [{components: ['ha_storage_monitor']}, {config: {data_source: 'native'}}]) {
    const f = await fixture(options);
    try {
      assert.ok(f.card.shadowRoot.querySelector('[data-storage-native-surface]'));
      await f.tab('overview');
      assert.ok(f.card.shadowRoot.querySelector('[data-storage-native-surface]'));
      assert.equal(f.asked('supervisor/api'), 0);
    } finally { f.close(); }
  }
});

test('the first visit to Measured history reads it once, without another status read', async () => {
  for (const components of [HAOS, ['ha_storage_monitor']]) {
    const f = await fixture({components, config: {default_tab: 'overview'}});
    try {
      assert.equal(f.asked('ha_storage_monitor/history'), 0, 'nothing is read before the tab is opened');
      const status = f.asked('ha_storage_monitor/status');
      const click = name => f.card.shadowRoot.querySelector(`.tab-button[data-tab="${name}"]`).click();
      for (const name of ['trend', 'trend', 'overview', 'trend']) click(name);
      await f.settle();
      await f.tab('overview'); await f.tab('trend');
      assert.equal(f.asked('ha_storage_monitor/history'), 1);
      assert.equal(f.asked('ha_storage_monitor/status') - status, components === HAOS ? 1 : 0, 'no status read of its own for the history');
      assert.match(f.text(), /Records|Storage Monitor atomic samples/);
      assert.doesNotMatch(f.text(), /Refresh the measured Storage Monitor history/);
      const range = f.card.shadowRoot.querySelector('.trend-range');
      range.value = '30'; range.dispatchEvent(new f.card.ownerDocument.defaultView.Event('change'));
      await f.settle();
      assert.equal(f.asked('ha_storage_monitor/history'), 2, 'a new range is read by itself');
    } finally { f.close(); }
  }
});

test('automatic mode keeps the tab bar in place: the block is under it, on the history tab', async () => {
  const f = await fixture();
  try {
    const q = selector => f.card.shadowRoot.querySelector(selector);
    assert.equal(q('[data-storage-native-surface]').previousElementSibling.className, 'tabs');
    assert.notEqual(q('.card-header').nextElementSibling, q('[data-storage-native-surface]'));
    assert.equal(q('[data-storage-native-surface]').nextElementSibling.id, 'content');
  } finally { f.close(); }
  const native = await fixture({components: ['ha_storage_monitor']});
  try {
    const q = selector => native.card.shadowRoot.querySelector(selector);
    assert.equal(q('[data-storage-native-surface]').previousElementSibling.className, 'card-header');
  } finally { native.close(); }
});

test('automatic mode says which tab reads what, in English and Polish; the integration source is unchanged', async () => {
  for (const [language, said, sample, unsaid] of [
    ['en', /History and forecast come from Storage Monitor measurements\. The other tabs use the Supervisor\./, /Measurement from /, /Category sizes|Refresh reads/],
    ['pl', /Historia i prognoza pochodzą z pomiarów Storage Monitor\. Pozostałe zakładki korzystają z Supervisora\./, /Pomiar /, /Rozmiary kategorii|Odśwież odczytuje/],
  ]) {
    const f = await fixture({language});
    try {
      const text = f.card.shadowRoot.querySelector('[data-storage-native-surface] > p').textContent;
      assert.match(text, said); assert.match(text, sample); assert.doesNotMatch(text, unsaid);
    } finally { f.close(); }
  }
  const native = await fixture({config: {data_source: 'native'}});
  try {
    assert.match(native.text(), /Category sizes are not measured\..*Refresh reads the latest measurement/);
  } finally { native.close(); }
});

test('the window of a small card follows the same rule as the full card', async () => {
  const f = await fixture({config: {variant: 'button', default_tab: undefined}});
  try {
    f.card.shadowRoot.getElementById('storage-open-full').click(); await f.settle();
    const full = f.card._fullView._card, q = selector => full.shadowRoot.querySelector(selector);
    const tab = async name => { q(`.tab-button[data-tab="${name}"]`).click(); await f.settle(); };
    assert.equal(full._usesNativeStorage(), false);
    assert.equal(full._storageData.hostname, 'haos-host');
    assert.equal(q('[data-storage-native-surface]'), null);
    assert.equal(f.asked('ha_storage_monitor/history'), 0);
    await tab('trend');
    assert.equal(f.asked('ha_storage_monitor/history'), 1);
    assert.match(q('[data-storage-native-surface]').textContent, /Fill forecast/);
    f.card.hass = {...f.card._hass}; await f.settle();
    assert.ok(q('[data-storage-native-surface]'), 'a new hass of the small card keeps the history view');
    await full._refreshStorageData(); await f.settle();
    assert.ok(q('[data-storage-native-surface]'));
    assert.equal(f.asked('ha_storage_monitor/history'), 1, 'the header Refresh does not read the history again');
    await tab('overview');
    assert.equal(q('[data-storage-native-surface]'), null);
    assert.equal(full._storageData.hostname, 'haos-host');
  } finally { f.close(); }
});

test('the window of a small card that reads the integration (Core) reads the history by itself too', async () => {
  const f = await fixture({components: ['ha_storage_monitor'], config: {variant: 'button', default_tab: undefined}});
  try {
    f.card.shadowRoot.getElementById('storage-open-full').click(); await f.settle();
    const full = f.card._fullView._card;
    assert.equal(f.asked('ha_storage_monitor/history'), 0);
    full.shadowRoot.querySelector('.tab-button[data-tab="trend"]').click(); await f.settle();
    assert.equal(f.asked('ha_storage_monitor/history'), 1);
    assert.doesNotMatch(full.shadowRoot.textContent, /Refresh the measured Storage Monitor history/);
  } finally { f.close(); }
});

// The window shares the small card's measurement. A hass update must neither
// drop the loaded history nor read it again.
for (const [name, components, config] of [['HA OS, data_source native', HAOS, {data_source: 'native'}],
  ['HA OS, backend_source', HAOS, {backend_source: 'auto'}], ['Core without Supervisor', ['ha_storage_monitor'], {}], ['HA OS, automatic', HAOS, {}]]) {
  test('window of a small card: one history read for each opening, the chart stays: ' + name, async () => {
    const f = await fixture({components, config: {variant: 'button', default_tab: undefined, ...config}});
    try {
      for (let opening = 1; opening <= 2; opening++) {
        f.card.shadowRoot.getElementById('storage-open-full').click(); await f.settle();
        const view = f.card._fullView, full = view._card;
        full.shadowRoot.querySelector('.tab-button[data-tab="trend"]').click(); await f.settle();
        const charts = () => full.shadowRoot.querySelectorAll('svg').length, drawn = charts();
        assert.ok(drawn, 'the chart is drawn');
        for (let i = 0; i < 20; i++) { // 30 s of the card's clock
          f.advance(1500);
          f.card.hass = {...f.card._hass, states: {}};
          assert.equal(charts(), drawn, 'the chart stays during update ' + i);
          await new Promise(resolve => setTimeout(resolve, 5));
        }
        f.advance(30000); await f.settle(); // 30 s with no action
        assert.equal(charts(), drawn);
        assert.equal(f.asked('ha_storage_monitor/history'), opening);
        assert.ok(f.asked('ha_storage_monitor/status') <= opening);
        f.card._closeFullView(); await f.settle();
      }
    } finally { f.close(); }
  });
}

// A wrapper card may rebuild hass with a new callWS function every time.
const MODES = [['HA OS, data_source native', HAOS, {data_source: 'native'}], ['Core without Supervisor', ['ha_storage_monitor'], {}],
  ['HA OS, automatic', HAOS, {}]];
async function openTrend(components, config, inWindow) {
  const f = await fixture({components, config: inWindow ? {variant: 'button', default_tab: undefined, ...config} : config});
  if (inWindow) { f.card.shadowRoot.getElementById('storage-open-full').click(); await f.settle(); }
  const card = inWindow ? f.card._fullView._card : f.card;
  const tab = async name => { card.shadowRoot.querySelector(`.tab-button[data-tab="${name}"]`).click(); await f.settle(); };
  if (inWindow) await tab('trend');
  return {f, card, tab, reads: () => f.asked('ha_storage_monitor/history'), charts: () => card.shadowRoot.querySelectorAll('svg').length};
}
for (const [name, components, config] of MODES) for (const inWindow of [false, true]) {
  const where = (inWindow ? 'window' : 'full card') + ', ' + name;
  test('a new callWS with every hass reads no more history and keeps the chart: ' + where, async () => {
    const {f, card, reads, charts} = await openTrend(components, config, inWindow);
    try {
      const drawn = charts(), call = f.card._hass.callWS;
      assert.ok(drawn);
      for (let i = 0; i < 20; i++) {
        f.advance(1500);
        f.card.hass = {...f.card._hass, states: {}, callWS: message => call(message)};
        assert.equal(charts(), drawn, 'the chart stays during update ' + i);
        await new Promise(resolve => setTimeout(resolve, 5));
      }
      await f.settle();
      assert.equal(reads(), 1);
      assert.ok(f.asked('ha_storage_monitor/status') <= 1);
      assert.equal(card._trendState, 'loaded');
    } finally { f.close(); }
  });
  test('the history reads itself once for each visit, range or connection, whatever cancels it: ' + where, async () => {
    const {f, card, tab, reads} = await openTrend(components, config, inWindow);
    try {
      const cancel = async () => { for (let i = 0; i < 5; i++) { card._cancelStorageHistory(); card._paintTrend(); await f.settle(); } };
      await cancel();
      assert.equal(reads(), 1, 'a cancelled result is not read again by itself');
      await tab('overview'); await tab('trend');
      assert.equal(reads(), 2, 'another visit reads it');
      await tab('overview'); await tab('trend');
      assert.equal(reads(), 2, 'a loaded result is kept');
      for (const [days, count] of [['30', 3], ['7', 4]]) {
        const select = card.shadowRoot.querySelector('.trend-range');
        select.value = days; select.dispatchEvent(new select.ownerDocument.defaultView.Event('change')); await f.settle();
        assert.equal(reads(), count);
      }
      card._trendReadyHandler(); await f.settle();
      assert.equal(reads(), 5, 'a reconnection reads it again');
    } finally { f.close(); }
  });
}

test('a household member on HA OS asks for no measurement and reads no setup instruction', async () => {
  const f = await fixture({admin: false});
  try {
    assert.equal(f.asked('ha_storage_monitor/status'), 0);
    assert.doesNotMatch(f.text(), SETUP);
    assert.doesNotMatch(f.text(), /\/config|haos-host/);
  } finally { f.close(); }
});
