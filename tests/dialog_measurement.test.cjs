// The full card a small card opens shows the measurement first: with the
// Integration the measured filesystem (as in the panel) on Overview, so the
// occupancy the small card shows is there at once; measured history waits for
// an explicit read. An explicit default_tab wins.
'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const SOURCE = readFileSync(path.join(__dirname, '..', 'ha-storage-monitor.js'), 'utf8');

function nativeStatus() {
  const now = Math.floor(Date.now() / 1000) - 1;
  const item = {source: {kind: 'local_fs_samples', source_uuid: 'disk-a', binding_revision: '1',
    label: '/config', scope: 'ha_process_filesystem', identity_quality: 'process_mount_namespace'},
    current: {used_bytes: 35e9, total_bytes: 100e9, free_bytes: 63e9, reserved_bytes: 2e9,
      measured_at: now, free_semantics: 'available_to_process', free_computed: false},
    forecast: {full_in_days: null, growth_bytes_per_day: null, method: 'ols_used_bytes_actual_elapsed_days',
      sample_count: 1, quality: 'unknown', reason: 'insufficient_samples', calculated_at: now, measured_at: now,
      source_uuid: 'disk-a', segment_id: 'boot-a', window: {maximum_seconds: 604800, start: now, end: now, observed_seconds: 0},
      coverage: {successful_slots: 1, expected_slots: 1, ratio: 1, longest_gap_seconds: 0, schedule_seconds: 1800},
      confirmed_intervals: [], physical_continuity: 'unknown'}, error: null};
  return {schema_version: 1, entry_id: 'entry-1', read_at: now, permissions: {admin_only: true}, sources: [item]};
}

// HA OS (hassio) by default, so the small card itself keeps the Supervisor read.
function setup({components = ['hassio', 'ha_storage_monitor'], states = {}} = {}) {
  const dom = new JSDOM('', {runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/lovelace/wiecej'});
  dom.window.console.debug = () => {}; dom.window.console.warn = () => {}; dom.window.console.info = () => {};
  dom.window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  dom.window.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  dom.window.eval(SOURCE);
  const calls = [];
  const hass = {language: 'pl', locale: {language: 'pl', time_format: '24'}, user: {id: 'qa-admin', is_admin: true, is_active: true},
    config: {time_zone: 'UTC', version: '2026.12.0', components}, connection: {connected: true}, themes: {darkMode: true}, states, entities: {},
    callWS: async m => { const key = m.endpoint || m.type; calls.push(key);
      if (key === 'ha_storage_monitor/status') return nativeStatus();
      return {'/host/info': {disk_total: 457.7, disk_used: 158, disk_free: 281.1, hostname: 'qa'}, '/os/info': {version: 'QA'},
        '/addons': {addons: []}, '/backups': {backups: []}, 'config_entries/get': []}[key] || {}; }};
  const card = dom.window.document.createElement('ha-storage-monitor');
  const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); };
  const open = async config => {
    card.setConfig(config); dom.window.document.body.append(card); card.hass = hass; await settle();
    card.shadowRoot.getElementById('storage-open-full').click(); await settle();
    return card._fullView._card;
  };
  return {dom, card, hass, calls, open, settle};
}
const SETUP_HINT = /W edytorze karty wybierz istniejące sensory rozmiaru/;

test('with the Integration the "Dyski" window opens on Overview with the measured filesystem and its occupancy', async () => {
  const f = setup();
  try {
    const full = await f.open({variant: 'button', name: 'Dyski'});
    assert.equal(f.card._usesNativeStorage(), false, 'The small card keeps the Supervisor read on HA OS');
    assert.equal(full._usesNativeStorage(), true);
    assert.equal(full._activeTab, 'overview');
    assert.match(full.shadowRoot.querySelector('#content').textContent, /35(,0)?\s?%/, 'The occupancy is shown at once');
    const surface = full.shadowRoot.querySelector('[data-storage-native-surface]');
    assert.ok(surface, 'The Integration measurement is shown');
    const picker = surface.querySelector('[data-storage-native-source]');
    assert.equal(picker.selectedOptions[0].textContent, '/config');
    assert.match(surface.textContent, /Prognoza zapełnienia/);
    assert.equal(full._storageData.diskUsed, 35);
    assert.doesNotMatch(full.shadowRoot.textContent, SETUP_HINT);
    assert.ok(f.calls.includes('ha_storage_monitor/status'));
  } finally { f.dom.window.close(); }
});

test('the window reads the Integration itself, so a refresh there reads it again and the small card keeps its own read', async () => {
  const f = setup();
  try {
    const full = await f.open({variant: 'button', name: 'Dyski'});
    const small = f.card._storageData;
    f.calls.length = 0;
    f.card.hass = {...f.hass}; await f.settle();
    assert.equal(full._storageData.diskUsed, 35, 'A new hass on the small card does not replace the window measurement');
    assert.equal(f.card._storageData, small);
    await full._refreshStorageData();
    assert.deepEqual(f.calls, ['ha_storage_monitor/status']);
  } finally { f.dom.window.close(); }
});

test('without the Integration the window opens on the first tab with data, not the measured-history setup hint', async () => {
  const f = setup({components: ['hassio']});
  try {
    const full = await f.open({variant: 'button', name: 'Dyski'});
    assert.equal(full._usesNativeStorage(), false);
    assert.equal(full._activeTab, 'overview');
    assert.equal(full._storageData, f.card._storageData, 'The window reuses the small card measurement');
  } finally { f.dom.window.close(); }
});

test('an explicit default_tab and data_source from YAML are kept', async () => {
  let f = setup();
  try {
    const full = await f.open({variant: 'button', default_tab: 'backups'});
    assert.equal(full._activeTab, 'backups');
  } finally { f.dom.window.close(); }
  f = setup();
  try {
    const full = await f.open({variant: 'button', default_tab: 'trend'});
    assert.equal(full._activeTab, 'trend', 'An explicit Measured history stays');
  } finally { f.dom.window.close(); }
  f = setup();
  try {
    const full = await f.open({variant: 'button', data_source: 'legacy'});
    assert.equal(full._usesNativeStorage(), false);
    assert.equal(full._activeTab, 'overview');
    assert.equal(f.calls.includes('ha_storage_monitor/status'), false);
  } finally { f.dom.window.close(); }
});

test('configured measured history also opens on Overview with its occupancy', async () => {
  const unit = {device_class: 'data_size', unit_of_measurement: 'GB'};
  const f = setup({components: ['hassio'], states: {'sensor.nas_used': {state: '10', attributes: unit}, 'sensor.nas_total': {state: '20', attributes: unit}}});
  try {
    const full = await f.open({variant: 'button', measured_history: {used_entity: 'sensor.nas_used', total_entity: 'sensor.nas_total', scope: 'NAS', same_filesystem: true}});
    assert.equal(full._usesNativeStorage(), false);
    assert.equal(full._activeTab, 'overview');
    assert.equal(full._storageData.diskUsed, 10);
  } finally { f.dom.window.close(); }
});

test('a small card that already reads the Integration shares its measurement with the window', async () => {
  const f = setup({components: ['ha_storage_monitor']});
  try {
    const full = await f.open({variant: 'button'});
    assert.equal(f.card._usesNativeStorage(), true);
    assert.equal(full._activeTab, 'overview');
    assert.equal(full._storageData, f.card._storageData);
    assert.equal(f.calls.filter(c => c === 'ha_storage_monitor/status').length, 1, 'One read for both');
  } finally { f.dom.window.close(); }
});
