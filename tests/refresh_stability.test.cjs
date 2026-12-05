const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { JSDOM } = require('jsdom');

const SOURCE = readFileSync(join(__dirname, '..', 'ha-storage-monitor.js'), 'utf8');

function setup({ diskUsed = 40, addonVersion = '1' } = {}) {
  const dom = new JSDOM('', { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/' });
  dom.window.console.debug = () => {}; dom.window.console.warn = () => {}; dom.window.console.info = () => {};
  dom.window.eval(SOURCE);
  const card = dom.window.document.createElement('ha-storage-monitor');
  card.setConfig({ show_support: false });
  dom.window.document.body.append(card);
  const calls = [];
  const state = { diskUsed, addonVersion, hold: null };
  const respond = m => {
    if (m.endpoint === '/host/info') return { disk_total: 100, disk_used: state.diskUsed, disk_free: 100 - state.diskUsed, hostname: 'qa-host' };
    if (m.endpoint === '/os/info') return { version: 'QA_OS' };
    if (m.endpoint === '/addons') return { addons: [{ slug: 'qa', name: 'QA add-on', state: 'started', version: state.addonVersion }] };
    if (m.endpoint === '/addons/qa/info') return { disk_usage: 1048576 };
    if (m.endpoint === '/backups') return { backups: [{ name: 'QA backup', slug: 'b1', size_bytes: 2097152, date: '2026-12-01', type: 'full' }] };
    if (m.type === 'config_entries/get') return [];
    return {};
  };
  const connection = { connected: true };
  const themes = { darkMode: false };
  const hass = {
    language: 'en', user: { id: 'qa-admin', is_admin: true }, connection, themes, states: {}, config: {},
    callWS: async m => {
      calls.push(m);
      if (state.hold && m.endpoint === '/host/info') { const hold = state.hold; state.hold = null; await hold; }
      return respond(m);
    },
  };
  const settle = async () => { for (let i = 0; i < 12; i++) await new Promise(r => setImmediate(r)); card._doUpdateContent(); };
  const content = () => card.shadowRoot.getElementById('content');
  const infoCalls = () => calls.filter(m => m.endpoint === '/addons/qa/info').length;
  return { dom, card, hass, calls, state, settle, content, infoCalls };
}

test('background refresh keeps the current view, shows progress only on the Refresh button and skips unchanged markup', async () => {
  const f = setup();
  try {
    f.card.hass = f.hass; await f.settle();
    const body = f.content().querySelector('[data-storage-part="body"]');
    const bodyChild = body.firstElementChild;
    assert.ok(bodyChild, 'Overview rendered');
    assert.match(f.content().textContent, /40.0 GiB/);
    const lastResult = f.content().querySelector('[data-storage-result]').dataset.storageResult;
    assert.ok(['success', 'partial'].includes(lastResult), 'First read finished');
    let release; f.state.hold = new Promise(r => { release = r; });
    f.card._lastDataFetch = Date.now() - 121000;
    f.card.hass = { ...f.hass };
    f.card._doUpdateContent();
    const button = f.card.shadowRoot.getElementById('refreshBtn');
    assert.equal(f.content().querySelector('.spinner'), null, 'No spinner while data exists');
    assert.equal(button.getAttribute('aria-busy'), 'true');
    assert.ok(button.classList.contains('is-refreshing'));
    assert.equal(f.content().querySelector('[data-storage-result]').dataset.storageResult, lastResult, 'Background refresh keeps the last result');
    assert.equal(body.firstElementChild, bodyChild, 'Body is not rewritten while pending');
    release(); await f.settle();
    assert.equal(button.hasAttribute('aria-busy'), false);
    assert.equal(button.classList.contains('is-refreshing'), false);
    assert.equal(f.content().querySelector('[data-storage-part="body"]'), body);
    assert.equal(body.firstElementChild, bodyChild, 'Unchanged result leaves the rendered body untouched');
  } finally { f.dom.window.close(); }
});

test('changed background result replaces only the body and keeps focus on the same control', async () => {
  const f = setup();
  try {
    f.card.hass = f.hass; await f.settle();
    const status = f.content().querySelector('[data-storage-part="status"]').firstElementChild;
    f.content().querySelector('[data-category-view="chart"]').focus();
    f.state.diskUsed = 55;
    await f.card._loadStorageData({ background: true }); await f.settle();
    assert.match(f.content().textContent, /55.0 GiB/);
    assert.equal(f.content().querySelector('[data-storage-part="status"]').firstElementChild, status, 'Unchanged status is not rewritten');
    assert.equal(f.card.shadowRoot.activeElement?.dataset.categoryView, 'chart', 'Focus restored synchronously');
  } finally { f.dom.window.close(); }
});

test('content repaint restores scroll position and open details synchronously', () => {
  const f = setup();
  try {
    const root = f.dom.window.document.createElement('div');
    f.card.shadowRoot.append(root);
    const scroll = new WeakMap();
    Object.defineProperty(f.dom.window.Element.prototype, 'scrollLeft', { configurable: true, get() { return scroll.get(this) || 0; }, set(v) { scroll.set(this, v); } });
    const html = v => `<div class="table-container"><table><tr><td>${v}</td></tr></table></div><details><summary>More</summary>x</details>`;
    root.innerHTML = html('a');
    root.querySelector('.table-container').scrollLeft = 40;
    root.querySelector('details').open = true;
    f.card._replaceContentHtml(root, html('b'));
    assert.equal(root.textContent.includes('b'), true);
    assert.equal(root.querySelector('.table-container').scrollLeft, 40);
    assert.equal(root.querySelector('details').open, true);
  } finally { f.dom.window.close(); }
});

test('spinner appears only before the first view; explicit refresh keeps data visible', async () => {
  const f = setup();
  try {
    let release; f.state.hold = new Promise(r => { release = r; });
    f.card.hass = f.hass; f.card._doUpdateContent();
    assert.ok(f.content().querySelector('.spinner'), 'First load without data shows the spinner');
    release(); await f.settle();
    assert.equal(f.content().querySelector('.spinner'), null);
    f.state.hold = new Promise(r => { release = r; });
    const pending = f.card._loadStorageData(); f.card._doUpdateContent();
    assert.equal(f.content().querySelector('.spinner'), null, 'Explicit refresh never replaces data with a spinner');
    assert.match(f.content().textContent, /40.0 GiB/);
    release(); await pending;
  } finally { f.dom.window.close(); }
});

test('storage refresh does not repaint the measured history tab', async () => {
  const f = setup();
  try {
    f.card.hass = f.hass; await f.settle();
    f.card.setActiveTab('trend'); f.card._doUpdateContent();
    const first = f.content().firstElementChild;
    assert.ok(first);
    await f.card._loadStorageData({ background: true }); await f.settle();
    assert.equal(f.content().firstElementChild, first);
  } finally { f.dom.window.close(); }
});

test('periodic refresh reuses cached add-on details; Refresh, TTL expiry, version change and context change refetch them', async () => {
  const f = setup();
  const realNow = Date.now;
  try {
    f.card.hass = f.hass; await f.settle();
    assert.equal(f.infoCalls(), 1);
    const listCalls = () => f.calls.filter(m => m.endpoint === '/addons').length;
    f.card._lastDataFetch = Date.now() - 121000; f.card.hass = { ...f.hass }; await f.settle();
    assert.equal(listCalls(), 2, 'List is read on every periodic refresh');
    assert.equal(f.infoCalls(), 1, 'Details reused within the TTL');
    assert.match(f.card._renderAddonsAndIntegrations(f.card._storageData), /1.0 MiB/, 'Cached size still shown');
    await f.card._loadStorageData(); await f.settle();
    assert.equal(f.infoCalls(), 2, 'Explicit Refresh re-reads details');
    await f.card._loadStorageData({ background: true }); await f.settle();
    assert.equal(f.infoCalls(), 2);
    const start = realNow();
    f.dom.window.Date.now = () => start + 16 * 60 * 1000;
    await f.card._loadStorageData({ background: true }); await f.settle();
    assert.equal(f.infoCalls(), 3, 'Expired details are refetched');
    f.state.addonVersion = '2';
    await f.card._loadStorageData({ background: true }); await f.settle();
    assert.equal(f.infoCalls(), 4, 'Updated add-on version is refetched');
    f.card.hass = { ...f.hass, user: { id: 'other-admin', is_admin: true } }; await f.settle();
    assert.equal(f.infoCalls(), 5, 'Context change discards cached details');
  } finally { f.dom.window.Date.now = realNow; f.dom.window.close(); }
});

test('theme luminance is read only when HA themes change or the card connects', async () => {
  const f = setup();
  try {
    let reads = 0;
    const original = f.dom.window.getComputedStyle.bind(f.dom.window);
    f.dom.window.getComputedStyle = (element, ...rest) => { if (element === f.card) reads++; return original(element, ...rest); };
    f.card.hass = f.hass; await f.settle();
    const afterFirst = reads;
    assert.ok(afterFirst >= 1);
    for (let i = 0; i < 5; i++) f.card.hass = { ...f.hass, states: { [`sensor.qa_${i}`]: { state: String(i) } } };
    assert.equal(reads, afterFirst, 'Ordinary state pushes do not read computed style');
    f.card.hass = { ...f.hass, themes: { darkMode: true } };
    assert.equal(reads, afterFirst + 1, 'New themes object re-evaluates');
    f.card.hass = { ...f.hass, themes: f.card._hass.themes, selectedTheme: { theme: 'qa' } };
    assert.equal(reads, afterFirst + 2, 'Selected theme change re-evaluates');
    f.card.remove(); f.dom.window.document.body.append(f.card);
    assert.ok(reads >= afterFirst + 3, 'connectedCallback re-evaluates');
  } finally { f.dom.window.close(); }
});

test('card picker registration is guarded and describes what the card shows', () => {
  const dom = new JSDOM('', { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/' });
  try {
    dom.window.console.info = () => {};
    dom.window.eval(SOURCE); dom.window.eval(SOURCE);
    const entries = dom.window.customCards.filter(c => c.type === 'ha-storage-monitor');
    assert.equal(entries.length, 1);
    assert.doesNotMatch(entries[0].description, /WinDirStat/);
    for (const word of [/disk usage/i, /backup/i, /add-on/i, /database/i]) assert.match(entries[0].description, word);
  } finally { dom.window.close(); }
});

test('editor reports title and scope typing after a pause or on change, not per keystroke', async () => {
  const f = setup();
  try {
    const editor = f.dom.window.document.createElement('ha-storage-monitor-editor');
    editor.setConfig({ title: 'QA' }); f.dom.window.document.body.append(editor);
    const configs = []; editor.addEventListener('config-changed', e => configs.push(e.detail.config));
    const input = editor.shadowRoot.getElementById('cf_title');
    for (const value of ['QA ', 'QA t', 'QA ti', 'QA tit']) { input.value = value; input.dispatchEvent(new f.dom.window.Event('input', { bubbles: true })); }
    assert.equal(configs.length, 0, 'No dispatch per keystroke');
    input.dispatchEvent(new f.dom.window.Event('change', { bubbles: true }));
    assert.equal(configs.length, 1); assert.equal(configs[0].title, 'QA tit');
    input.dispatchEvent(new f.dom.window.Event('change', { bubbles: true }));
    assert.equal(configs.length, 1, 'Change without a pending draft emits nothing');
    input.value = 'QA title'; input.dispatchEvent(new f.dom.window.Event('input', { bubbles: true }));
    await new Promise(r => setTimeout(r, 500));
    assert.equal(configs.length, 2, 'Pending draft is reported after a pause'); assert.equal(configs[1].title, 'QA title');
    input.value = 'QA final'; input.dispatchEvent(new f.dom.window.Event('input', { bubbles: true }));
    editor.remove();
    assert.equal(configs.length, 3, 'Pending draft is flushed when the editor closes'); assert.equal(configs[2].title, 'QA final');
    f.dom.window.document.body.append(editor);
    editor.hass = { language: 'en', user: { id: 'qa-admin', is_admin: true }, states: {} };
    const scope = editor.shadowRoot.getElementById('cf_scope');
    for (const value of ['d', 'di', 'dis']) { scope.value = value; scope.dispatchEvent(new f.dom.window.Event('input', { bubbles: true })); }
    assert.equal(configs.length, 3, 'Scope typing is not reported per keystroke');
    assert.equal(editor.shadowRoot.getElementById('cf_same_filesystem').checked, false);
    scope.dispatchEvent(new f.dom.window.Event('change', { bubbles: true }));
    assert.equal(configs.length, 4); assert.equal(configs[3].measured_history.scope, 'dis');
    assert.equal(configs[3].measured_history.same_filesystem, false);
  } finally { f.dom.window.close(); }
});

test('tab strip and grid layout follow the card container, not the viewport; dead log CSS is gone', async () => {
  const f = setup();
  try {
    f.card.hass = f.hass; await f.settle();
    const css = Array.from(f.card.shadowRoot.querySelectorAll('style'), s => s.textContent).join('\n');
    assert.doesNotMatch(css, /@media\s*\(max-width/, 'No viewport-width layout rules');
    assert.match(css, /@container \(max-width: 768px\) \{\s*\.content[^}]*\}\s*\.header[^}]*\}\s*\.tabs/);
    assert.match(css, /@container \(max-width: 768px\) \{\s*\.tabs \{ flex-wrap/);
    assert.match(css, /@container \(max-width: 480px\) \{\s*\.tabs/);
    assert.doesNotMatch(css + SOURCE, /log-domain/);
    assert.doesNotMatch(css, /word-break:\s*break-all/);
  } finally { f.dom.window.close(); }
});
