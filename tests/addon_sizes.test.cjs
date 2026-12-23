'use strict';
// 5.4.7: the size of each add-on, from the measurement Home Assistant shows in
// Settings → System → Storage. The answers have the fields of home-assistant/supervisor
// (api/host.py disk_usage, hardware/disk.py get_dir_structure_sizes) and the errors of
// Home Assistant Core (components/hassio/websocket_api.py).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { JSDOM } = require('jsdom');

const SOURCE = readFileSync(join(__dirname, '..', 'ha-storage-monitor.js'), 'utf8');
const MiB = 2 ** 20, USAGE = '/host/disks/default/usage';
const ADDONS = [['core_mosquitto', 'Mosquitto broker'], ['a0d7b954_influxdb', 'InfluxDB'], ['core_ssh', 'Terminal & SSH']]
  .map(([slug, name]) => ({ slug, name, state: 'started', version: '1.0', icon: true }));
// Empty folders are left out; the folder of a removed add-on may stay. Inner folders are listed only at a greater depth.
const usage = (label = 'apps_data') => ({ id: 'root', label: 'Root', total_bytes: 100 * 2 ** 30, used_bytes: 40 * 2 ** 30, children: [
  { id: 'system', label: 'System', used_bytes: 30 * 2 ** 30 },
  { id: 'addons_data', label, used_bytes: 2090 * MiB, children: [
    { id: 'core_mosquitto', label: 'core_mosquitto', used_bytes: 42 * MiB }, { id: 'a0d7b954_influxdb', label: 'a0d7b954_influxdb', used_bytes: 2048 * MiB }] },
  { id: 'addons_config', label: 'apps_config', used_bytes: 0 }, { id: 'media', label: 'media', used_bytes: 0 }, { id: 'share', label: 'share', used_bytes: 0 },
  { id: 'backup', label: 'backup', used_bytes: 0 }, { id: 'ssl', label: 'ssl', used_bytes: 0 }, { id: 'homeassistant', label: 'homeassistant', used_bytes: 5 * MiB }] });
const without = (answer, id, change) => ({ ...answer, children: answer.children.map(item => item.id === id ? { ...item, ...change } : item) });
// Core before 2026.1 has no `params` in the command and refuses the unknown key.
const oldCore = () => Promise.reject({ code: 'invalid_format', message: "extra keys not allowed @ data['params']. Got {'max_depth': 2}" });

function setup({ language = 'en', answer = async () => usage(), admin = true, addons = ADDONS, config = {}, cards = 1, components = ['hassio'] } = {}) {
  const dom = new JSDOM('', { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/' });
  for (const level of ['info', 'warn', 'debug']) dom.window.console[level] = () => {};
  dom.window.eval(SOURCE);
  const messages = [], f = { dom, answer, messages, asked: () => messages.filter(message => message.endpoint === USAGE) };
  const fixed = { '/host/info': { disk_total: 100, disk_used: 40, disk_free: 60, hostname: 'qa' }, '/os/info': { version: '16.3' }, '/addons': { addons },
    '/backups': { backups: [] }, 'config_entries/get': [], 'recorder/info': {} };
  const connection = { connected: true, addEventListener() {}, removeEventListener() {} };
  f.hass = { language, locale: { language, time_zone: 'server' }, themes: { darkMode: false }, connection, states: {}, entities: {},
    config: { version: '2026.10.0', time_zone: 'UTC', components }, user: { id: 'qa', is_admin: admin, is_active: true },
    callWS: message => { messages.push(message); return message.endpoint === USAGE ? f.answer(message) : Promise.resolve(fixed[message.endpoint || message.type] ?? {}); } };
  f.cards = Array.from({ length: cards }, () => {
    const card = dom.window.document.createElement('ha-storage-monitor');
    card.setConfig({ show_support: false, ...config });
    dom.window.document.body.append(card);
    return card;
  });
  f.settle = async () => { for (let i = 0; i < 12; i++) await new Promise(resolve => setImmediate(resolve)); for (const card of f.cards) card._doUpdateContent(); };
  f.start = async () => { for (const card of f.cards) card.hass = f.hass; await f.settle(); return f; };
  f.open = async (tab, card = f.cards[0]) => { card.shadowRoot.querySelector(`[data-tab="${tab}"]`).click(); await f.settle(); return f; };
  f.note = (card = f.cards[0]) => card.shadowRoot.querySelector('[data-smon-sizes-note]');
  f.rows = (card = f.cards[0]) => [...card.shadowRoot.querySelector('.entity-table tbody').rows].map(row => [row.cells[0].textContent, row.cells[1].textContent]);
  f.close = () => dom.window.close();
  return f;
}

for (const label of ['apps_data', 'addons_data']) test(`opening the list measures the add-ons and sorts them by size (${label})`, async () => {
  const f = await setup({ answer: async () => usage(label) }).start();
  try {
    assert.equal(f.asked().length, 0, 'only on request');
    await f.open('addons');
    assert.equal(f.asked().length, 1);
    const [message] = JSON.parse(JSON.stringify(f.asked()));
    assert.deepEqual({ ...message, timeout: undefined }, { type: 'supervisor/api', endpoint: USAGE, method: 'get', params: { max_depth: 2 }, timeout: undefined });
    assert.ok(message.timeout >= 300, 'more than the 10 seconds Home Assistant would wait');
    assert.deepEqual(f.rows(), [['InfluxDB', '2.0 GiB'], ['Mosquitto broker', '42.0 MiB'], ['Terminal & SSH', '0 B']]);
    assert.equal(f.note().dataset.smonSizesNote, 'done');
    assert.match(f.note().textContent, /without their programs\. Measured at \d/);
    await f.open('overview');
    const addons = [...f.cards[0].shadowRoot.querySelectorAll('.category-data-row,.cat-item')].map(row => row.textContent.replace(/\s+/g, ' ')).find(text => /Add-ons/.test(text));
    assert.match(addons, /2\.0 GiB/);
    await f.open('addons');
    assert.equal(f.asked().length, 1, 'kept');
  } finally { f.close(); }
});

for (const [language, reading, name, again] of [['en', /Measuring add-on data\..*several minutes/, 'Measure sizes', 'Try again'], ['pl', /Trwa liczenie danych dodatków\..*kilka minut/, 'Zmierz rozmiary', 'Spróbuj ponownie']])
  test(`a slow measurement: its state, one request for all cards, an error and another try (${language})`, async () => {
    let settle;
    const f = await setup({ language, cards: 2, answer: () => new Promise((resolve, reject) => { settle = { resolve, reject }; }) }).start();
    try {
      await f.open('addons'); await f.open('addons', f.cards[1]); await f.open('overview'); await f.open('addons');
      assert.equal(f.asked().length, 1);
      for (const card of f.cards) { assert.match(f.note(card).textContent, reading); assert.equal(f.note(card).querySelector('button'), null); assert.equal(f.note(card).getAttribute('role'), 'status'); }
      assert.match(f.rows()[0][1], language === 'pl' ? /Nie zmierzono/ : /Not measured/);
      settle.reject({ code: 'unknown_error', message: '' }); await f.settle(); // what Core sends for its own time limit
      assert.match(f.note(f.cards[1]).textContent, language === 'pl' ? /nie skończył liczenia na czas.*Ustawienia → System → Pamięć masowa/ : /did not finish measuring in time.*Settings → System → Storage/);
      assert.equal(f.asked().length, 1, 'not again by itself');
      const button = f.note().querySelector('button');
      assert.equal(button.textContent, again);
      button.click(); button.click(); await f.settle();
      assert.equal(f.asked().length, 2);
      settle.resolve(usage()); await f.settle();
      for (const card of f.cards) assert.equal(f.note(card).dataset.smonSizesNote, 'done');
      // A card that starts on this tab was not opened by anybody: it offers the button.
      const g = await setup({ language, config: { default_tab: 'addons' } }).start();
      try {
        assert.equal(g.asked().length, 0); assert.equal(g.note().querySelector('button').textContent, name);
        g.note().querySelector('button').click(); await g.settle();
        assert.deepEqual([g.asked().length, g.note().dataset.smonSizesNote], [1, 'done']);
      } finally { g.close(); }
    } finally { f.close(); }
  });

for (const language of ['en', 'pl']) for (const [name, answer, state, text, retry] of [
  ['Home Assistant before 2026.1', oldCore, 'core', { en: /needs Home Assistant 2026\.1 or newer/, pl: /potrzebuje Home Assistant 2026\.1 lub nowszego/ }, false],
  ['a Supervisor without the address', () => Promise.reject({ code: 'unknown_error', message: '404: Not Found' }), 'missing', { en: /Supervisor does not give add-on sizes/, pl: /Supervisor nie podaje rozmiarów dodatków/ }, true],
  ['a failed read', () => Promise.reject({ code: 'unknown_error', message: 'Unknown error, see supervisor' }), 'failed', { en: /could not be read/, pl: /Nie udało się odczytać/ }, true],
  ['a lost connection', () => Promise.reject(3), 'failed', { en: /could not be read/, pl: /Nie udało się odczytać/ }, true],
  ['an answer without the folder of each add-on', async () => without(usage(), 'addons_data', { children: undefined }), 'failed', { en: /could not be read/, pl: /Nie udało się odczytać/ }, true],
  ['another shape', async () => ({ children: [{ id: 'addons_data', used_bytes: 5, children: [{ id: 'core_ssh', used_bytes: '5' }] }] }), 'failed', { en: /could not be read/, pl: /Nie udało się odczytać/ }, true],
]) test(`${name}: a true sentence, no invented size, and where to look (${language})`, async () => {
  const f = await setup({ language, answer }).start();
  try {
    const result = f.cards[0]._storageResult;
    await f.open('addons');
    assert.equal(f.note().dataset.smonSizesNote, state);
    assert.match(f.note().textContent, text[language]);
    assert.match(f.note().textContent, language === 'pl' ? /Ustawienia → System → Pamięć masowa/ : /Settings → System → Storage/);
    assert.equal(!!f.note().querySelector('button'), retry);
    assert.ok(f.rows().every(([, size]) => size === (language === 'pl' ? 'Nie zmierzono' : 'Not measured')));
    assert.equal(f.cards[0]._storageResult, result, 'the disk was read completely all the same');
    assert.equal(f.asked().length, 1);
  } finally { f.close(); }
});

test('a failed Refresh keeps the earlier sizes and says so', async () => {
  const f = await (await setup().start()).open('addons');
  try {
    f.answer = () => Promise.reject({ code: 'unknown_error', message: 'x' });
    await f.cards[0]._refreshStorageData(); await f.settle();
    assert.match(f.note().textContent, /could not be read\. The earlier sizes are still shown\./);
    assert.equal(f.rows()[0][1], '2.0 GiB');
  } finally { f.close(); }
});

test('an add-on installed after the measurement is not measured, not empty', async () => {
  const addons = [...ADDONS], f = await (await setup({ addons }).start()).open('addons');
  try {
    addons.push({ slug: 'new_one', name: 'New add-on', state: 'started', version: '1.0' });
    f.cards[0]._loadStorageData({ background: true }); await f.settle();
    const rows = Object.fromEntries(f.rows());
    assert.deepEqual([rows['New add-on'], rows['Terminal & SSH'], rows.InfluxDB], ['Not measured', '0 B', '2.0 GiB']);
    assert.equal(f.cards[0]._withAddonSizes(f.cards[0]._storageData).categories.find(item => item.name === 'Add-ons').partial, true);
    await f.cards[0]._refreshStorageData(); await f.settle();
    assert.equal(Object.fromEntries(f.rows())['New add-on'], '0 B', 'Refresh measures it');
  } finally { f.close(); }
});

for (const [name, error] of [['timeout', { code: 'unknown_error', message: '' }], ['no address', { code: 'unknown_error', message: '404: Not Found' }], ['error', { code: 'unknown_error', message: 'x' }]])
  test(`after Refresh a failed measurement (${name}) starts again only with a button, not with every visit`, async () => {
    const f = await (await setup().start()).open('addons');
    try {
      f.answer = () => Promise.reject(error);
      await f.open('overview'); await f.cards[0]._refreshStorageData(); await f.settle();
      await f.open('addons');
      assert.equal(f.asked().length, 2, 'Refresh allows one new measurement');
      for (let i = 0; i < 3; i++) { await f.open('overview'); await f.open('addons'); }
      assert.equal(f.asked().length, 2);
      f.note().querySelector('button').click(); await f.settle();
      assert.equal(f.asked().length, 3, 'Try again');
      await f.open('overview'); await f.open('addons');
      assert.equal(f.asked().length, 3);
      await f.cards[0]._refreshStorageData(); await f.settle();
      assert.equal(f.asked().length, 4, 'Refresh');
    } finally { f.close(); }
  });

test('nobody else starts the measurement: a household member, an empty list, the Integration view', async () => {
  for (const options of [{ admin: false }, { addons: [] }]) {
    const f = await setup(options).start();
    try {
      if (options.admin !== false) await f.open('addons');
      assert.equal(f.asked().length, 0); assert.equal(f.note(), null);
    } finally { f.close(); }
  }
});

test('no text says any more that Home Assistant does not report add-on sizes', () => {
  assert.doesNotMatch(SOURCE, /not report (?:how much space add-ons|add-on sizes)|nie podaje(?: rozmiaru dodatków|, ile miejsca zajmują)/);
  assert.doesNotMatch(SOURCE, /'N\/A'(?! ?[?:)}]| \}|,\n|\n)[^=]*<|N\/A (?:\(|because|addons)/);
});
