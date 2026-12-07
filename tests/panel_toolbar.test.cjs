const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const { join } = require('node:path');
const { JSDOM } = require('jsdom');

// 5.4.1: at phone width the sidebar panel had no Home Assistant toolbar, so
// there was no menu button and no way to the sidebar except the browser's back.
const PANEL_SOURCE = readFileSync(join(__dirname, '..', 'custom_components/ha_storage_monitor/www/storage-panel.js'), 'utf8');
const CARD_SOURCE = readFileSync(join(__dirname, '..', 'ha-storage-monitor.js'), 'utf8');
const PANEL = { url_path: 'ha-storage-monitor', title: 'Storage Monitor', component_name: 'custom',
  config: { entry_id: 'qa_entry', card_url: null } };
// HA Tools panel toolbar 1.0.0 as shipped in Network Map 5.4.1: one pattern for the portfolio.
const TOOLBAR_SHA256 = 'ee70a7d682c4c03b9dd288176632c7a8ec86a7c317d3057f8a4a0be2f8112d69';

function hassFor(extra = {}) {
  return { states: {}, language: 'en', user: { id: 'qa-admin', is_admin: true }, dockedSidebar: 'docked', themes: { darkMode: false },
    connection: { connected: true }, callWS: async () => ({}), ...extra };
}
const settle = async () => { for (let i = 0; i < 8; i++) await new Promise(r => setImmediate(r)); };

// Mirrors ha-panel-custom: hass, narrow, route and panel are set together, hass first.
async function panelElement(narrow, hass = hassFor()) {
  const dom = new JSDOM('', { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/ha-storage-monitor' });
  dom.window.console.info = () => {}; dom.window.console.warn = () => {}; dom.window.console.debug = () => {};
  dom.window.eval(CARD_SOURCE);
  dom.window.eval(PANEL_SOURCE);
  const el = dom.window.document.createElement('ha-storage-monitor-panel');
  dom.window.document.body.append(el);
  el.hass = hass;
  el.narrow = narrow;
  el.route = { prefix: '/ha-storage-monitor', path: '' };
  el.panel = PANEL;
  await settle();
  return { dom, el, hass, root: el.shadowRoot, card: () => el.shadowRoot.querySelector('ha-storage-monitor') };
}

const toolbar = root => root.querySelector('.hat-panel-toolbar');
const titleHidden = card => /\.card-header h2\{display:none\}/.test(card.shadowRoot.innerHTML);

test('a narrow panel opens with Home Assistant\'s menu button and the title, and the card leaves out its own title', async () => {
  const { dom, el, hass, root, card } = await panelElement(true);
  try {
    const bar = toolbar(root);
    assert.ok(bar, 'toolbar present at phone width');
    assert.equal(root.firstElementChild, bar, 'toolbar comes first');
    const menu = bar.querySelector('ha-menu-button');
    assert.ok(menu);
    assert.equal(menu.hass, hass, 'hass passed to ha-menu-button');
    assert.equal(menu.narrow, true, 'narrow passed to ha-menu-button');
    assert.equal(bar.querySelector('.hat-panel-title').textContent, 'Storage Monitor');
    assert.ok(card(), 'the full card stays below the toolbar');
    assert.equal(card()._raw.show_title, false);
    assert.equal('show_header' in card()._raw, false, 'one mechanism: show_title');
    assert.ok(titleHidden(card()), 'the title is shown once, in the toolbar');
    assert.ok(card().shadowRoot.getElementById('refreshBtn'), 'the card keeps its administrator buttons');
    assert.equal(el.narrow, true);
    assert.equal(el.panel, PANEL);
  } finally { dom.window.close(); }
});

test('the toolbar survives card updates and follows new hass objects', async () => {
  const { dom, el, hass, root, card } = await panelElement(true);
  try {
    const bar = toolbar(root), first = card();
    const next = hassFor({ language: 'pl', connection: hass.connection });
    el.hass = next; await settle();
    assert.equal(toolbar(root), bar, 'same toolbar element');
    assert.equal(root.firstElementChild, bar);
    assert.equal(root.querySelectorAll('.hat-panel-toolbar').length, 1);
    assert.equal(bar.querySelector('ha-menu-button').hass, next);
    assert.equal(card(), first, 'the card is kept');
  } finally { dom.window.close(); }
});

test('the wide panel is unchanged: no toolbar and the card keeps its title', async () => {
  const { dom, root, card } = await panelElement(false);
  try {
    assert.equal(toolbar(root), null);
    assert.ok(card());
    assert.equal('show_title' in card()._raw, false);
    assert.equal('show_header' in card()._raw, false);
    assert.equal(titleHidden(card()), false);
    assert.equal(card().shadowRoot.querySelector('.card-header h2').textContent.trim(), 'Storage Monitor');
  } finally { dom.window.close(); }
});

test('switching between phone and wide width adds and removes the toolbar and the card title follows', async () => {
  const { dom, el, root, card } = await panelElement(false);
  try {
    const first = card();
    assert.equal(toolbar(root), null);
    el.narrow = true;
    assert.ok(toolbar(root));
    assert.equal(toolbar(root).querySelector('ha-menu-button').narrow, true);
    assert.ok(titleHidden(card()));
    el.narrow = false;
    assert.equal(toolbar(root), null);
    assert.equal(titleHidden(card()), false);
    assert.equal(card(), first, 'the same card, no reload');
  } finally { dom.window.close(); }
});

test('a wide panel with the sidebar hidden also gets the menu button', async () => {
  const { dom, root } = await panelElement(false, hassFor({ dockedSidebar: 'always_hidden' }));
  try {
    const bar = toolbar(root);
    assert.ok(bar);
    assert.equal(bar.querySelector('ha-menu-button').narrow, false);
  } finally { dom.window.close(); }
});

test('the toolbar is there even when the panel shows only a message', async () => {
  const { dom, root, card } = await panelElement(true, hassFor({ user: { id: 'qa-user', is_admin: false } }));
  try {
    assert.ok(toolbar(root), 'the menu button is the way out');
    assert.equal(card(), null);
    assert.match(root.querySelector('p[role=status]').textContent, /administrator/);
  } finally { dom.window.close(); }
});

test('the toolbar block is the shared HA Tools block, byte for byte, and self-contained', () => {
  const start = '// HA_PANEL_TOOLBAR_START\n', end = '// HA_PANEL_TOOLBAR_END';
  assert.equal(PANEL_SOURCE.split(start).length, 2, 'one marker pair');
  const whole = PANEL_SOURCE.slice(PANEL_SOURCE.indexOf(start), PANEL_SOURCE.indexOf(end) + end.length);
  assert.equal(createHash('sha256').update(whole).digest('hex'), TOOLBAR_SHA256);
  const block = PANEL_SOURCE.split(start)[1].split(end)[0];
  const dom = new JSDOM('<div id="host"></div>');
  try {
    // Only the DOM is available: no card helpers, no globals from this bundle.
    const create = new Function('document', `${block}; return createPanelToolbar;`)(dom.window.document);
    const host = dom.window.document.getElementById('host').attachShadow({ mode: 'open' });
    host.innerHTML = '<p>panel</p>';
    const hass = { dockedSidebar: 'docked' };
    const bar = create();
    assert.equal(bar.sync(host, { hass, narrow: true, panel: { title: 'Tool' } }), true);
    assert.equal(host.firstElementChild.className, 'hat-panel-toolbar');
    assert.equal(bar.sync(host, { hass, narrow: false, panel: { title: 'Tool' } }), false);
    assert.equal(host.querySelector('.hat-panel-toolbar'), null);
  } finally { dom.window.close(); }
});
