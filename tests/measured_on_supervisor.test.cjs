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

async function fixture({components = HAOS, config = {}, admin = true, labels = ['/config'], broken = false} = {}) {
  const dom = new JSDOM('', {runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/'});
  dom.window.eval(readFileSync(join(__dirname, '../ha-storage-monitor.js'), 'utf8'));
  const now = Math.floor(Date.now() / 1000) - 1, calls = [];
  const hass = {language: 'en', locale: {language: 'en'}, user: {id: 'u', is_admin: admin, is_active: true},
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
  const card = dom.window.document.createElement('ha-storage-monitor');
  card.setConfig({type: 'custom:ha-storage-monitor', default_tab: 'trend', ...config});
  dom.window.document.body.append(card);
  card.hass = hass;
  const settle = async () => { for (let i = 0; i < 5; i++) await new Promise(resolve => setTimeout(resolve, 20)); };
  await settle();
  return {card, calls, settle, text: () => card.shadowRoot.textContent,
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
    await f.loadHistory();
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
    await f.loadHistory();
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

test('a household member on HA OS asks for no measurement and reads no setup instruction', async () => {
  const f = await fixture({admin: false});
  try {
    assert.equal(f.asked('ha_storage_monitor/status'), 0);
    assert.doesNotMatch(f.text(), SETUP);
    assert.doesNotMatch(f.text(), /\/config|haos-host/);
  } finally { f.close(); }
});
