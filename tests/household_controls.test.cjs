const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { JSDOM } = require('jsdom');

// 5.4.1: household members (not administrators) get no administrator-only
// control in the full card: no Refresh that does nothing, no disabled cleanup
// review, no administrator views. What they see comes from the Integration's
// entities and makes no request.
const SOURCE = readFileSync(join(__dirname, '..', 'ha-storage-monitor.js'), 'utf8');
const ENTITIES = {
  'sensor.storage_monitor_config_used_percent': { platform: 'ha_storage_monitor', translation_key: 'used_percent', device_id: 'smon' },
  'sensor.storage_monitor_database_size': { platform: 'ha_storage_monitor', translation_key: 'database_size', device_id: 'smon' },
  'sensor.storage_monitor_last_backup': { platform: 'ha_storage_monitor', translation_key: 'last_backup', device_id: 'smon' },
  'binary_sensor.storage_monitor_problem': { platform: 'ha_storage_monitor', translation_key: 'problem', device_id: 'smon' },
  'button.storage_monitor_refresh': { platform: 'ha_storage_monitor', translation_key: 'refresh', device_id: 'smon' },
};
const STATES = {
  'sensor.storage_monitor_config_used_percent': { state: '84.4', attributes: { friendly_name: 'Storage Monitor Configuration used', unit_of_measurement: '%' } },
  'sensor.storage_monitor_database_size': { state: '512', attributes: { friendly_name: 'Storage Monitor Database size', unit_of_measurement: 'MiB', device_class: 'data_size', engine: 'sqlite' } },
  'sensor.storage_monitor_last_backup': { state: '2026-12-06T05:12:00+00:00', attributes: { friendly_name: 'Storage Monitor Last automatic backup', device_class: 'timestamp', last_attempt_failed: false } },
  'binary_sensor.storage_monitor_problem': { state: 'off', attributes: { friendly_name: 'Storage Monitor Storage problem', reasons: [] } },
  'button.storage_monitor_refresh': { state: 'unknown', attributes: { friendly_name: 'Storage Monitor Refresh now' } },
};

function setup({ admin = false, language = 'en', config = {}, entities = true } = {}) {
  const dom = new JSDOM('', { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/' });
  dom.window.console.info = () => {}; dom.window.console.warn = () => {}; dom.window.console.debug = () => {};
  dom.window.eval(SOURCE);
  const calls = [];
  const hass = {
    language, locale: { language }, themes: { darkMode: false }, connection: { connected: true },
    user: { id: admin ? 'qa-admin' : 'qa-household', is_admin: admin, is_owner: false },
    states: entities ? JSON.parse(JSON.stringify(STATES)) : {},
    entities: entities ? Object.fromEntries(Object.entries(ENTITIES).map(([id, item]) => [id, { entity_id: id, ...item }])) : {},
    devices: entities ? { smon: { id: 'smon', name: 'Storage Monitor' } } : {},
    callWS: async message => { calls.push(['ws', message.type, message.endpoint]); return {}; },
    callApi: async (...args) => { calls.push(['api', ...args]); return {}; },
    callService: async (...args) => { calls.push(['service', ...args]); return {}; },
  };
  const card = dom.window.document.createElement('ha-storage-monitor');
  card.setConfig({ show_support: true, ...config });
  dom.window.document.body.append(card);
  card.hass = hass;
  const root = card.shadowRoot;
  const settle = async () => { for (let i = 0; i < 8; i++) await new Promise(r => setImmediate(r)); };
  return { dom, card, hass, root, calls, settle };
}

const adminControls = root => ({
  refresh: root.getElementById('refreshBtn'), cleanup: root.getElementById('cleanupBtn'), tabs: root.querySelector('.tabs'),
  picker: root.getElementById('ha-tools-tab-picker'), disabled: root.querySelectorAll('button[disabled]').length,
  support: root.querySelector('.donate-section'), placement: root.querySelector('[data-storage-dashboard-footer]'),
});

for (const [language, refresh] of [['en', 'Refresh'], ['pl', 'Odśwież']]) {
  test(`a household member's full card has no administrator controls and no Refresh in ${language}`, async () => {
    const f = setup({ language });
    try {
      await f.settle();
      const c = adminControls(f.root);
      assert.equal(c.refresh, null, 'no Refresh that does nothing');
      assert.equal(c.cleanup, null, 'no disabled cleanup review');
      assert.equal(c.tabs, null, 'the five tabs are administrator views');
      assert.equal(c.picker, null);
      assert.equal(c.disabled, 0, 'nothing is shown disabled');
      assert.equal(c.support, null);
      assert.equal(c.placement, null);
      assert.ok(!f.root.textContent.includes(refresh), 'no Refresh label anywhere');
      assert.equal(f.root.querySelector('.card-header h2').textContent.trim(), 'Storage Monitor');
      assert.deepEqual(f.calls, [], 'no request at all');
    } finally { f.dom.window.close(); }
  });
}

test('a household member sees the Integration entities, each opening its details without a request', async () => {
  const f = setup();
  try {
    await f.settle();
    const rows = [...f.root.querySelectorAll('#content [data-smon-entity]')];
    assert.deepEqual(rows.map(row => row.dataset.smonEntity), ['sensor.storage_monitor_config_used_percent',
      'sensor.storage_monitor_database_size', 'sensor.storage_monitor_last_backup', 'binary_sensor.storage_monitor_problem']);
    assert.equal(rows[0].querySelector('.smon-h-name').textContent, 'Configuration — used', 'device name prefix left out, card label');
    assert.equal(rows[0].querySelector('.smon-h-value').textContent, '84.4%');
    assert.equal(rows[0].dataset.level, 'warn');
    assert.match(rows[1].querySelector('.smon-h-value').textContent, /512/);
    assert.equal(rows[3].querySelector('.smon-h-value').textContent, 'OK');
    let opened = null; f.card.addEventListener('hass-more-info', event => { opened = event.detail.entityId; });
    rows[0].click();
    assert.equal(opened, 'sensor.storage_monitor_config_used_percent');
    f.hass.states['sensor.storage_monitor_config_used_percent'] = { ...f.hass.states['sensor.storage_monitor_config_used_percent'], state: '93' };
    f.card.hass = { ...f.hass };
    const first = f.root.querySelector('#content [data-smon-entity]');
    assert.equal(first.querySelector('.smon-h-value').textContent, '93%', 'follows the entity state');
    assert.equal(first.dataset.level, 'error');
    await f.settle();
    assert.deepEqual(f.calls, []);
  } finally { f.dom.window.close(); }
});

test('without an answer about the Integration a household member is told so, still with no controls', async () => {
  const f = setup({ entities: false, language: 'pl' });
  try {
    await f.settle();
    assert.match(f.root.getElementById('content').textContent, /Home Assistant nie odpowiedział, czy Storage Monitor działa/);
    assert.equal(f.root.querySelector('#content [data-smon-entity]'), null);
    assert.equal(f.root.querySelectorAll('button').length, 0);
    // Its answer is unusable here, so the note stays as it was.
    assert.deepEqual(f.calls, [['ws', 'config_entries/get', undefined]]);
  } finally { f.dom.window.close(); }
});

test('a household card set to open on measured history paints no history and reads none', async () => {
  const f = setup({ config: { default_tab: 'trend', measured_history: { used_entity: 'sensor.storage_monitor_config_used_percent',
    total_entity: 'sensor.storage_monitor_database_size', scope: 'disk', same_filesystem: true } } });
  try {
    await f.settle();
    f.card._paintTrend();
    assert.equal(f.root.querySelector('.trend-load'), null);
    assert.ok(f.root.querySelector('#content [data-smon-entity]'));
    assert.deepEqual(f.calls, []);
  } finally { f.dom.window.close(); }
});

test('an administrator keeps an enabled Refresh that reads, the cleanup review and all five tabs', async () => {
  const f = setup({ admin: true });
  try {
    await f.settle();
    const c = adminControls(f.root);
    assert.ok(c.refresh); assert.equal(c.refresh.disabled, false);
    assert.ok(c.cleanup); assert.equal(c.cleanup.disabled, false);
    assert.deepEqual([...f.root.querySelectorAll('.tabs .tab-button')].map(b => b.dataset.tab), ['overview', 'addons', 'backups', 'files', 'trend']);
    assert.ok(c.support, 'the optional support link stays an administrator item');
    assert.equal(f.root.querySelector('#content [data-smon-entity]'), null);
    const before = f.calls.length;
    c.refresh.click(); await f.settle();
    assert.ok(f.calls.length > before, 'Refresh reads for an administrator');
  } finally { f.dom.window.close(); }
});

test('losing or gaining administrator rights while the card is open hides or restores the controls at once', async () => {
  const f = setup({ admin: true });
  try {
    await f.settle();
    f.card.hass = { ...f.hass, user: { ...f.hass.user, is_admin: false } };
    let c = adminControls(f.root);
    assert.equal(c.refresh, null); assert.equal(c.cleanup, null); assert.equal(c.tabs, null); assert.equal(c.disabled, 0);
    const count = f.calls.length; f.card._refreshStorageData(); f.card._openCleanup(); await f.settle();
    assert.equal(f.calls.length, count, 'the old handlers stay inert');
    f.card.hass = { ...f.hass, user: { ...f.hass.user, is_admin: true, is_active: false } };
    assert.equal(f.root.getElementById('refreshBtn'), null, 'an inactive administrator is not an administrator');
    f.card.hass = { ...f.hass };
    c = adminControls(f.root);
    assert.ok(c.refresh); assert.ok(c.cleanup); assert.ok(c.tabs);
  } finally { f.dom.window.close(); }
});

test('small sizes give a household member no Refresh action and a tap opens the entity details', async () => {
  for (const variant of ['button', 'tile', 'compact']) {
    const f = setup({ config: { variant } });
    try {
      await f.settle();
      assert.equal(f.root.querySelector('[data-hat-action]'), null, variant);
      assert.equal(f.root.querySelectorAll('button[disabled]').length, 0, variant);
      let opened = null; f.card.addEventListener('hass-more-info', event => { opened = event.detail.entityId; });
      f.root.getElementById('storage-open-full').click();
      assert.equal(opened, 'sensor.storage_monitor_config_used_percent', variant);
      assert.equal(f.card._fullView || null, null, 'administrators get the full card');
      assert.deepEqual(f.calls, [], variant);
    } finally { f.dom.window.close(); }
  }
});

test('a household member whose small card opens the full card (no Integration) gets no controls there either', async () => {
  const f = setup({ entities: false, config: { variant: 'tile' } });
  try {
    f.dom.window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
    f.dom.window.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
    f.card._openFullView();
    const full = f.card._fullView._card;
    assert.ok(full);
    const c = adminControls(full.shadowRoot);
    assert.equal(c.refresh, null); assert.equal(c.cleanup, null); assert.equal(c.tabs, null); assert.equal(c.disabled, 0);
    await f.settle();
    assert.deepEqual(f.calls, [['ws', 'config_entries/get', undefined]], 'the small card asks, not both');
  } finally { f.dom.window.close(); }
});
