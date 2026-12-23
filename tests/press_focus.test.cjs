'use strict';
// 5.4.7: one press is one decision (a held Enter, the second tap of a double tap), where the
// focus goes, one Tab stop for the chart, and the words for a missing value or a replaced disk.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { JSDOM } = require('jsdom');

const SOURCE = readFileSync(join(__dirname, '..', 'ha-storage-monitor.js'), 'utf8');
const clone = value => JSON.parse(JSON.stringify(value));
const flush = async () => { for (let i = 0; i < 14; i++) await new Promise(resolve => setImmediate(resolve)); };

async function setup(config = {}, { language = 'en' } = {}) {
  const dom = new JSDOM('', { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/' }), w = dom.window;
  for (const level of ['info', 'warn', 'debug']) w.console[level] = () => {};
  w.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  w.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); this.dispatchEvent(new w.Event('close')); };
  const clock = { at: 5000 }; w.performance.now = () => clock.at;
  w.eval(SOURCE);
  const ha = w.document.createElement('home-assistant'), f = { w, clock, saves: 0 };
  let stored = { views: [{ title: 'Home', type: 'sections', sections: [{ type: 'grid', cards: [] }] }] };
  const sample = value => ({ state: String(value), last_updated: '2026-10-20T12:00:00Z', attributes: { device_class: 'data_size', unit_of_measurement: 'GB' } });
  const hass = { language, locale: { language, time_zone: 'server' }, themes: { darkMode: false }, user: { id: 'admin', is_admin: true, is_active: true },
    connection: Object.assign(new w.EventTarget(), { connected: true }), connected: true, config: { version: '2026.10.1', instance_id: 'qa', components: ['history', 'recorder'], time_zone: 'UTC' },
    panels: { lovelace: { config: { mode: 'storage' } } }, entities: {}, states: { 'sensor.used': sample(94), 'sensor.total': sample(100) } };
  hass.callWS = async m => {
    if (m.type === 'lovelace/dashboards/list') return [];
    if (m.type === 'lovelace/config') return clone(stored);
    if (m.type === 'lovelace/config/save') { f.saves++; await f.hold; stored = clone(m.config); if (f.rebuild) mount(); return null; }
    return {};
  };
  ha.provideHass = element => { element.hass = hass; };
  ha.addEventListener('show-dialog', event => {
    f.owner = w.document.createElement(event.detail.dialogTag); f.owner.hass = hass;
    f.owner.showDialog(event.detail.dialogParams); ha.append(f.owner);
  });
  // What Home Assistant does after a save: the dashboard is built again with new cards.
  const mount = () => {
    f.card?.remove(); f.card = w.document.createElement('ha-storage-monitor');
    f.card.setConfig({ type: 'custom:ha-storage-monitor', title: 'Storage', show_support: false, measured_history: { used_entity: 'sensor.used', total_entity: 'sensor.total', scope: 'QA disk', same_filesystem: true }, ...clone(config) });
    ha.append(f.card); f.card.hass = hass;
  };
  w.document.body.append(ha); mount(); await flush();
  f.q = selector => f.owner?.querySelector(selector) || f.card.shadowRoot.querySelector(selector);
  // A tap has a place and event.detail; a key pressed on a button gives a click without them.
  f.tap = (target, ms = 0, x = 100, y = 100) => { clock.at += ms; target.dispatchEvent(new w.MouseEvent('click', { bubbles: true, composed: true, cancelable: true, detail: 1, clientX: x, clientY: y })); };
  // The browser clicks a button for every keydown of Enter that nobody prevented, repeats too.
  f.enter = (target, repeat = false) => {
    const event = new w.KeyboardEvent('keydown', { key: 'Enter', repeat, bubbles: true, composed: true, cancelable: true });
    if (target.dispatchEvent(event) && !target.disabled && target.isConnected) target.click();
  };
  f.focused = () => { let node = w.document.activeElement; while (node?.shadowRoot?.activeElement) node = node.shadowRoot.activeElement; return node; };
  f.open = async () => {
    const button = f.q('[data-storage-dashboard-add]'); button.focus(); button.click(); await flush();
    const select = f.q('[data-dashboard]'); select.value = '0'; select.dispatchEvent(new w.Event('change', { bubbles: true })); await flush();
    assert.equal(f.q('[data-add]').disabled, false);
  };
  f.close = () => { f.owner?.closeDialog?.(); w.close(); };
  return f;
}

for (const ms of [70, 250, 600]) test(`Add and Undo: the second tap after ${ms} ms does nothing, a later one works`, async () => {
  const f = await setup();
  try {
    await f.open();
    f.tap(f.q('[data-add]')); await flush();
    assert.equal(f.saves, 1);
    // The window has moved under the finger: the second tap lands on Undo, then on the card behind.
    f.tap(f.q('[data-undo]'), ms); await flush();
    assert.equal(f.saves, 1, 'what was just added is not taken away');
    f.tap(f.q('[data-undo]'), 1500); await flush();
    assert.equal(f.saves, 2);
    f.tap(f.q('[data-cancel]'), 1500); await flush();
    assert.equal(f.owner.querySelector('dialog'), null);
    const opener = f.card.shadowRoot.querySelector('[data-storage-dashboard-add]');
    f.tap(opener, ms); await flush();
    assert.equal(f.owner.querySelector('dialog'), null, 'the closed window does not open again');
    f.tap(opener, 1500); await flush();
    assert.ok(f.owner.querySelector('dialog'));
  } finally { f.close(); }
});

test('a tap somewhere else soon after Add is not taken for a second tap', async () => {
  const f = await setup();
  try {
    await f.open(); f.tap(f.q('[data-add]')); await flush();
    f.tap(f.q('[data-cancel]'), 300, 300, 100); await flush();
    assert.equal(f.owner.querySelector('dialog'), null);
  } finally { f.close(); }
});

test('a held Enter opens the window, adds or removes once, never more', async () => {
  const f = await setup();
  try {
    const opener = f.q('[data-storage-dashboard-add]'); opener.focus(); f.enter(opener); await flush();
    for (let i = 0; i < 5; i++) f.enter(f.focused(), true);
    await flush();
    assert.ok(f.owner.querySelector('dialog'), 'the repeats do not press Cancel');
    const select = f.q('[data-dashboard]'); select.value = '0'; select.dispatchEvent(new f.w.Event('change', { bubbles: true })); await flush();
    f.q('[data-add]').focus(); f.enter(f.q('[data-add]'));
    for (let i = 0; i < 20; i++) { f.enter(f.focused(), true); await flush(); }
    assert.equal(f.saves, 1);
    f.q('[data-undo]').focus(); f.enter(f.q('[data-undo]')); await flush();
    for (let i = 0; i < 20; i++) { f.enter(f.focused(), true); await flush(); }
    assert.equal(f.saves, 2);
  } finally { f.close(); }
});

for (const rebuild of [false, true]) test(`focus: on the result while saving, then on the button that opened the window${rebuild ? ' of the new card' : ''}`, async () => {
  const f = await setup();
  try {
    await f.open(); f.rebuild = rebuild;
    let release; f.hold = new Promise(resolve => { release = resolve; });
    const first = f.card;
    f.q('[data-add]').focus(); f.enter(f.q('[data-add]')); await flush();
    assert.equal(f.focused().getAttribute('role'), 'status', 'not lost to the page behind the window');
    release(); await flush();
    assert.ok(f.owner.querySelector('dialog'));
    f.q('[data-cancel]').click(); await flush();
    assert.equal(f.card !== first, rebuild);
    assert.equal(f.focused(), f.card.shadowRoot.querySelector('[data-storage-dashboard-add]'));
  } finally { f.close(); }
});

for (const variant of ['button', 'tile', 'compact']) test(`the small card (${variant}): a held Enter opens the full card and leaves it open`, async () => {
  const f = await setup({ variant });
  try {
    const opener = f.card.shadowRoot.querySelector('[data-hat-open]') || f.card.shadowRoot.querySelector('button,[role=button]');
    opener.focus(); f.enter(opener); await flush();
    const view = f.card._fullView;
    assert.ok(view?.isConnected);
    const close = [...view.querySelectorAll('button'), ...(view.shadowRoot?.querySelectorAll('button') || [])][0];
    for (let i = 0; i < 6; i++) { f.enter(close, true); f.enter(opener, true); }
    assert.equal(f.card._fullView, view, 'the repeats do not close it');
    f.enter(close); await flush();
    assert.equal(f.card._fullView, null, 'a new press does');
    for (let i = 0; i < 6; i++) f.enter(opener, true);
    assert.equal(f.card._fullView, null, 'and the repeats of that press do not open it again');
  } finally { f.close(); }
});

function chart(f, count = 690) {
  const start = Date.parse('2026-10-24T00:00:00Z'), ids = ['sensor.used', 'sensor.total'];
  const row = (value, lu) => ({ s: String(value), lu, a: { device_class: 'data_size', unit_of_measurement: 'GiB' } });
  f.card.setActiveTab('trend');
  f.card._trendResult = f.card._trendProject({ [ids[0]]: Array.from({ length: count }, (_, i) => row(i + 1, start / 1000 + i * 60)) }, { start, end: start + 3 * 86400000, entityIds: ids });
  f.card._trendState = 'loaded'; f.card._doUpdateContent(); f.card._paintTrend();
  const root = f.card.shadowRoot;
  return { root, stops: () => [...root.querySelectorAll('[data-trend-row]')].filter(node => node.tabIndex >= 0),
    key: key => f.focused().dispatchEvent(new f.w.KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true })) };
}

for (const [language, group] of [['en', /^Chart, measurements: 690\. Arrow keys move between them; the Data view lists every value\.$/], ['pl', /^Wykres, pomiary: 690\. Strzałki przechodzą między nimi; widok Dane pokazuje wszystkie wartości\.$/]])
  test(`the history chart is one Tab stop with arrow keys, and every value can still be read (${language})`, async () => {
    const f = await setup({}, { language });
    try {
      const { root, stops, key } = chart(f);
      assert.equal(root.querySelectorAll('.trend-mark').length, 690);
      assert.equal(stops().length, 1);
      const plot = root.querySelector('.trend-plot');
      assert.equal(plot.getAttribute('role'), 'group'); assert.match(plot.getAttribute('aria-label'), group);
      stops()[0].focus(); key('ArrowRight'); key('ArrowRight');
      assert.equal(stops().length, 1);
      assert.equal(f.focused(), stops()[0], 'the focus goes with the measurement');
      assert.match(f.focused().getAttribute('aria-label'), / GiB, /);
      assert.equal(f.focused().getAttribute('aria-hidden'), null);
      const at = Number(f.focused().dataset.trendRow); key('ArrowLeft');
      assert.equal(Number(f.focused().dataset.trendRow), at - 1);
      root.querySelector('[data-trend-view="data"]').click();
      assert.equal(stops().length, 1);
      assert.equal(root.querySelectorAll('.trend-data tbody tr').length, 50);
      assert.equal(root.querySelectorAll('.trend-data [aria-hidden="true"]').length, 0, 'the table is read as a table');
      const from = Number(stops()[0].dataset.trendRow);
      stops()[0].focus(); key('ArrowDown');
      assert.equal(Number(f.focused().dataset.trendRow), from + 1); assert.equal(f.focused(), stops()[0]);
      root.querySelector('.trend-next-page').click();
      assert.equal(stops().length, 1, 'also on the next page');
    } finally { f.close(); }
  });

test('the arrows start from the measurement with the focus, also on another page and with nothing selected', async () => {
  const f = await setup();
  try {
    const { root, stops, key } = chart(f, 120);
    root.querySelector('[data-trend-view="data"]').click();
    root.querySelector('.trend-next-page').click();
    for (const [name, step] of [['ArrowDown', 1], ['ArrowRight', 1]]) {
      const from = Number(stops()[0].dataset.trendRow); assert.ok(from >= 50);
      stops()[0].focus(); key(name);
      assert.equal(Number(f.focused().dataset.trendRow), from + step);
    }
    root.querySelector('.trend-next-page').click();
    stops()[0].focus(); key('ArrowUp');
    assert.equal(Number(f.focused().dataset.trendRow), 99, 'the last row of the page before, not the first page');
  } finally { f.close(); }
});

test('another disk or no disk: one paragraph, no second one with other advice', async () => {
  const f = await setup({ backend_entry_id: 'entry-1', backend_source: 'auto', measured_history: undefined });
  try {
    f.card._usesNativeStorage = () => true;
    for (const [error, html] of [['source_replaced', false], ['source_unavailable', false], [null, true]]) {
      f.card._nativeItem = () => ({ error, current: null, forecast: { reason: error }, source: {} });
      assert.equal(f.card._nativeForecastHtml(true) !== '', html, String(error));
    }
  } finally { f.close(); }
});

for (const [language, text] of [
  ['en', /^This disk or network share cannot be read now\. Connect or mount it again.*Configure, unselect it \(if it is the only place selected, select another one first\) and choose Submit; .*select it once more/], ['pl', /^Tego dysku albo udziału sieciowego nie da się teraz odczytać\. Podłącz go lub zamontuj ponownie.*Konfiguruj, odznacz go \(jeśli to jedyne zaznaczone miejsce, najpierw zaznacz inne\) i wybierz Zatwierdź; .*zaznacz je potem jeszcze raz/]])
  test(`a disk that is away: the card says both ways out (${language})`, async () => {
    const f = await setup({}, { language });
    try { f.card._nativeError = 'source_unavailable'; assert.match(f.card._nativeReason(), text); } finally { f.close(); }
  });

for (const language of ['en', 'pl']) test(`one wording for a value that was not read, on every tab (${language})`, async () => {
  const f = await setup({ tabs: ['overview', 'trend', 'files', 'addons', 'backups'] }, { language });
  try {
    for (const tab of [...f.card.shadowRoot.querySelectorAll('[data-tab]')].map(node => node.dataset.tab)) {
      f.card.setActiveTab(tab); f.card._doUpdateContent();
      assert.doesNotMatch(f.card.shadowRoot.getElementById('content').innerHTML, /N\/A|n\/d/, tab);
    }
    const d = { categories: [{ name: 'Backups', size: 0, measured: false }, { name: 'Add-ons', size: 0, measured: false, addonData: true }], source: 'supervisor',
      addons: [{ name: 'A', slug: 'a', measured: false }], backups: [{ name: 'B', slug: 'b', measured: false }], integrations: [{ title: 'C', domain: 'c' }], addonsAvailable: true, backupsAvailable: true, integrationsAvailable: true };
    for (const html of [f.card._renderOverview(d), f.card._renderFiles(d), f.card._renderAddonsAndIntegrations(d), f.card._renderBackups(d), f.card._renderCleanup(d)]) assert.doesNotMatch(html, />[^<]*N\/A/);
  } finally { f.close(); }
});

for (const [language, text] of [
  ['en', /^Another disk.*Settings → Devices & services → Storage Monitor → Configure.*Submit/], ['pl', /^W tym miejscu jest teraz inny dysk.*Ustawienia → Urządzenia oraz usługi → Storage Monitor → Konfiguruj.*Zatwierdź/]])
  test(`another disk for good: its own sentence says what to do in the options (${language})`, async () => {
    const f = await setup({}, { language });
    try {
      const says = code => { f.card._nativeError = code; return f.card._nativeReason(); };
      assert.match(says('source_replaced'), text);
      assert.notEqual(says('source_replaced'), says('source_unavailable'));
    } finally { f.close(); }
  });

test('the description of the categories does not touch the first frame', async () => {
  const f = await setup();
  try {
    const html = f.card._renderCategoryData({ categories: [{ name: 'Backups', size: 1, measured: true }] });
    f.w.document.body.insertAdjacentHTML('beforeend', html);
    assert.equal(f.w.document.querySelector('.category-data').style.marginTop, '12px');
  } finally { f.close(); }
});

test('a space bar released in the window it opened presses nothing there, and a later one does', async () => {
  const f = await setup({ variant: 'tile' });
  try {
    const key = (target, type, repeat = false) => target.dispatchEvent(new f.w.KeyboardEvent(type, { key: ' ', repeat, bubbles: true, composed: true, cancelable: true }));
    const open = f.q('[data-hat-open]'); open.focus();
    key(open, 'keydown'); const close = f.focused();
    assert.equal(close.hasAttribute('data-close'), true);
    assert.equal(key(close, 'keydown', true), false); assert.equal(key(close, 'keyup'), false, 'the browser would press Close');
    assert.equal(key(close, 'keydown'), true); assert.equal(key(close, 'keyup'), true, 'a new press');
    // A release that never came must not cost a button of Home Assistant its next press.
    key(close, 'keydown'); const other = f.w.document.createElement('button'); f.w.document.body.append(other);
    key(other, 'keydown'); assert.equal(key(other, 'keyup'), true);
  } finally { f.close(); }
});
