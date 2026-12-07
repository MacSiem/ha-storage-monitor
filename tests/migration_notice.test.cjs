const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { JSDOM } = require('jsdom');

function setup(language = 'en') {
  const dom = new JSDOM('', { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/' });
  dom.window.eval(readFileSync(join(__dirname, 'fixtures', 'ha-storage-monitor-4.2.1.js'), 'utf8'));
  const hass = { language, user: { id: 'test', is_admin: true }, states: {} };
  const mount = () => { const card = dom.window.document.createElement('ha-storage-monitor'); card.setConfig({ show_support: false }); card._loadStorageData = () => {}; card.hass = hass; return card; };
  return { dom, hass, mount };
}

test('notice is localized and restricted to active administrators', () => {
  for (const [lang, fragments] of [['en', ['transition period', 'removed from the catalog', 'successor will be an Integration', 'settings remain', 'migration instructions']], ['pl', ['okresie przejściowym', 'wycofany z katalogu', 'następcą będzie Integracja', 'ustawienia pozostają', 'instrukcję migracji']]]) {
    const { dom, hass, mount } = setup(lang);
    try {
      const card = mount(), notice = card.shadowRoot.querySelector('.migration-notice');
      for (const fragment of fragments) assert.ok(notice.textContent.includes(fragment), fragment);
      assert.equal(notice.querySelector('a').getAttribute('href'), 'https://github.com/MacSiem/ha-storage-monitor#installation');
      for (const user of [{ id: 'test', is_admin: false }, { id: 'test', is_admin: true, is_active: false }, undefined]) {
        card.hass = { ...hass, user };
        assert.equal(card.shadowRoot.querySelector('.migration-notice'), null);
      }
    } finally { dom.window.close(); }
  }
});

test('dismissal survives language changes and card recreation', () => {
  const { dom, hass, mount } = setup();
  try {
    const card = mount(); card.shadowRoot.querySelector('.migration-dismiss').click();
    card.hass = { ...hass, language: 'pl' };
    assert.equal(card.shadowRoot.querySelector('.migration-notice'), null);
    assert.equal(mount().shadowRoot.querySelector('.migration-notice'), null);
    assert.equal(dom.window.localStorage.getItem('ha-storage-monitor-migration-notice-v1-dismissed'), '1');
  } finally { dom.window.close(); }
});

test('dismissal remains effective in session when storage is unavailable', () => {
  const { dom, hass, mount } = setup();
  try {
    const card = mount();
    Object.defineProperty(dom.window, 'localStorage', { get() { throw new dom.window.DOMException('denied', 'SecurityError'); } });
    card.shadowRoot.querySelector('.migration-dismiss').click();
    card.hass = { ...hass, language: 'pl' };
    assert.equal(card.shadowRoot.querySelector('.migration-notice'), null);
  } finally { dom.window.close(); }
});

// 5.4.1-5.4.3 showed no banner (the old 4.2.1 key above stays unused). 5.4.4:
// administrators see a migration notice again, but only while the migration is
// not finished. Without the integration (hass.config.components lacks
// ha_storage_monitor) a card-only notice links to the README steps; with it and
// a copy still loading from outside the integration, a double-load notice names
// that copy and points to the repair. Household members never see either.
const CARD_ONLY = ['lovelace', 'hassio'];
const WITH_INTEGRATION = ['lovelace', 'hassio', 'ha_storage_monitor'];
const ADMIN = { id: 'qa-admin', is_admin: true };
const MEMBER = { id: 'qa-member', is_admin: false };

function current({ language = 'en', components, user = ADMIN, doubleLoad = false, callWS, beforeLoad } = {}) {
  const dom = new JSDOM('', { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/lovelace/0' });
  dom.window.console.info = () => {};
  beforeLoad?.(dom.window);
  if (doubleLoad) {
    const script = dom.window.document.createElement('script');
    script.type = 'module'; script.src = '/hacsfiles/ha-storage-monitor/ha-storage-monitor.js?hacstag=1183060154543';
    dom.window.document.head.append(script);
  }
  dom.window.eval(readFileSync(join(__dirname, '..', 'ha-storage-monitor.js'), 'utf8'));
  const hass = { language, user, states: {}, connection: { connected: true },
    config: components ? { components } : {}, callWS: callWS || (async () => { throw { code: 'unknown_command' }; }) };
  const mount = (config = {}) => {
    const card = dom.window.document.createElement('ha-storage-monitor');
    card.setConfig({ show_support: false, ...config });
    if (!callWS) card._loadStorageData = () => {};
    dom.window.document.body.append(card);
    card.hass = hass;
    return card;
  };
  return { dom, hass, mount };
}

test('the current card shows the right migration notice to administrators only, in every language', () => {
  const cases = [
    [CARD_ONLY, false, 'card-only'], [CARD_ONLY, true, 'card-only'],
    [WITH_INTEGRATION, true, 'double-load'], [WITH_INTEGRATION, false, null],
    [undefined, true, null],
  ];
  for (const language of ['en', 'pl']) for (const [components, doubleLoad, expected] of cases) {
    for (const user of [ADMIN, MEMBER, { ...ADMIN, is_active: false }]) {
      const { dom, mount } = current({ language, components, user, doubleLoad });
      try {
        const label = `${language} ${components ? components.join('+') : 'unknown'} double=${doubleLoad} admin=${user.is_admin} active=${user.is_active !== false}`;
        const want = user.is_admin && user.is_active !== false ? expected : null;
        const notice = mount().shadowRoot.querySelector('.migration-notice');
        assert.equal(notice?.dataset.notice ?? null, want, label);
        for (const variant of ['compact', 'tile', 'button']) {
          assert.equal(mount({ variant }).shadowRoot.querySelector('.migration-notice'), null, `${label} ${variant}`);
        }
        if (want === 'card-only') {
          const link = notice.querySelector('a.migration-link');
          assert.equal(link.getAttribute('href'), language === 'pl'
            ? 'https://github.com/MacSiem/ha-storage-monitor#migracja-z-instalacji-dashboard-sama-karta--bez-przerwy'
            : 'https://github.com/MacSiem/ha-storage-monitor#migrating-from-the-dashboard-card-only-install--no-downtime');
          assert.equal(link.getAttribute('target'), '_blank');
          assert.match(notice.textContent, language === 'pl' ? /HACS zainstalował tylko kartę\. Karta działa dalej/ : /HACS installed only the card\. The card keeps working/);
        }
        if (want === 'double-load') {
          assert.equal(notice.querySelector('code').textContent, '/hacsfiles/ha-storage-monitor/ha-storage-monitor.js');
          assert.equal(notice.querySelector('a.migration-link').getAttribute('href'), '/config/repairs');
          assert.equal(notice.querySelector('a.migration-link').hasAttribute('target'), false);
          assert.match(notice.textContent, language === 'pl'
            ? /„Przełącz zasób Storage Monitor”.*Potem usuń wpis Dashboard w HACS\./
            : /“Switch the Storage Monitor resource”.*Then remove the Dashboard entry in HACS\./);
          assert.doesNotMatch(notice.textContent, /delete|remove the resource|usuń zasób/i);
        }
        if (want) {
          const close = notice.querySelector('.migration-dismiss');
          assert.equal(close.textContent, '×');
          assert.equal(close.style.minWidth, '44px'); assert.equal(close.style.minHeight, '44px');
        }
      } finally { dom.window.close(); }
    }
  }
});

test('the integration own copy alone is not a double load', () => {
  const { dom, mount } = current({ components: WITH_INTEGRATION });
  try {
    const script = dom.window.document.createElement('script');
    script.src = '/ha-storage-monitor-assets/ha-storage-monitor.js?v=5.4.4';
    dom.window.document.head.append(script);
    assert.equal(mount().shadowRoot.querySelector('.migration-notice'), null);
  } finally { dom.window.close(); }
});

test('each notice is closed separately and remembered in the browser', () => {
  for (const [components, kind, key, other] of [
    [CARD_ONLY, 'card-only', 'ha-storage-monitor-card-only-notice-v1-dismissed', 'ha-storage-monitor-migration-notice-v2-dismissed'],
    [WITH_INTEGRATION, 'double-load', 'ha-storage-monitor-migration-notice-v2-dismissed', 'ha-storage-monitor-card-only-notice-v1-dismissed'],
  ]) {
    const { dom, hass, mount } = current({ components, doubleLoad: true });
    try {
      const card = mount();
      assert.equal(card.shadowRoot.querySelector('.migration-notice').dataset.notice, kind);
      card.shadowRoot.querySelector('.migration-dismiss').click();
      assert.equal(card.shadowRoot.querySelector('.migration-notice'), null);
      card.hass = { ...hass, language: 'pl' };
      assert.equal(card.shadowRoot.querySelector('.migration-notice'), null);
      assert.equal(mount().shadowRoot.querySelector('.migration-notice'), null);
      assert.equal(dom.window.localStorage.getItem(key), '1');
      assert.equal(dom.window.localStorage.getItem(other), null);
      // The 4.2.1 notice key is not reused, so closing that notice long ago does not hide these.
      assert.equal(dom.window.localStorage.getItem('ha-storage-monitor-migration-notice-v1-dismissed'), null);
    } finally { dom.window.close(); }
  }
  const { dom, mount } = current({ components: WITH_INTEGRATION, doubleLoad: true });
  try {
    dom.window.localStorage.setItem('ha-storage-monitor-migration-notice-v1-dismissed', '1');
    assert.equal(mount().shadowRoot.querySelector('.migration-notice').dataset.notice, 'double-load');
  } finally { dom.window.close(); }
});

test('closing a notice works in the session when storage is unavailable', () => {
  const { dom, mount } = current({ components: CARD_ONLY });
  try {
    const card = mount();
    Object.defineProperty(dom.window, 'localStorage', { get() { throw new dom.window.DOMException('denied', 'SecurityError'); } });
    card.shadowRoot.querySelector('.migration-dismiss').click();
    card._lastHtml = null; card._render();
    assert.equal(card.shadowRoot.querySelector('.migration-notice'), null);
  } finally { dom.window.close(); }
});

// S1/04 of the HACS category simulation: card only on Home Assistant without
// Supervisor showed "Requires Home Assistant OS / Supervised" and "No capacity
// source was found". The integration is what measures such an installation.
for (const language of ['en', 'pl']) {
  test(`card only without Supervisor tells administrators about the integration (${language})`, async () => {
    const { dom, mount } = current({ language, components: ['lovelace'], callWS: async () => { throw { code: 'unknown_command' }; } });
    try {
      const full = mount();
      await full._loadStorageData(); full._doUpdateContent();
      const text = full.shadowRoot.getElementById('content').textContent;
      assert.match(text, language === 'pl' ? /Integracja Storage Monitor nie jest zainstalowana/ : /The Storage Monitor integration is not installed/);
      assert.doesNotMatch(text, /Requires Home Assistant OS|Wymaga Home Assistant OS|Install HA OS|Zainstaluj HA OS|No capacity source|Nie znaleziono źródła/);
      assert.ok(full.shadowRoot.querySelector('#content a.migration-link'));
      const small = mount({ variant: 'compact' });
      await small._loadStorageData(); small._doUpdateContent();
      const state = small._smallState();
      assert.match(state.reason, language === 'pl' ? /nie ma Supervisora\. Zainstaluj integrację Storage Monitor/ : /has no Supervisor\. Install the Storage Monitor integration/);
      const surface = small.shadowRoot.getElementById('storage-small-surface').textContent;
      assert.doesNotMatch(surface, /Waiting for a measurement|Oczekiwanie na pomiar|No capacity source|Nie znaleziono źródła/);
    } finally { dom.window.close(); }
  });
}

test('card only with Supervisor and with the integration keep their messages', async () => {
  {
    // Without a component list the card cannot tell, so it keeps the Supervisor message.
    const { dom, mount } = current({ callWS: async () => { throw { code: 'unknown_command' }; } });
    try {
      const full = mount();
      await full._loadStorageData(); full._doUpdateContent();
      assert.match(full.shadowRoot.getElementById('content').textContent, /Requires Home Assistant OS/);
    } finally { dom.window.close(); }
  }
  // A selected sensor pair is the card-only alternative; its messages stay.
  const { dom, mount } = current({ components: ['lovelace'] });
  try {
    const card = mount({ variant: 'compact', measured_history: { used_entity: 'sensor.used', total_entity: 'sensor.total' } });
    assert.doesNotMatch(card._smallState().reason, /no Supervisor/);
  } finally { dom.window.close(); }
});

test('household members without the integration are not told to sign in as administrator', () => {
  for (const [components, pattern, absent] of [
    [['lovelace'], /No storage data yet.*not set up yet/s, /Administrator access required/],
    [['lovelace', 'hassio'], /Administrator access required/, /not set up yet/],
  ]) {
    const { dom, mount } = current({ components, user: MEMBER });
    try {
      const full = mount(); full._doUpdateContent();
      const text = full.shadowRoot.getElementById('content').textContent;
      assert.match(text, pattern); assert.doesNotMatch(text, absent);
      assert.doesNotMatch(text, /Requires Home Assistant OS|No capacity source|Migrating from the Dashboard/);
      const small = mount({ variant: 'tile' }); small._doUpdateContent();
      const surface = small.shadowRoot.getElementById('storage-small-surface').textContent;
      if (components.includes('hassio')) assert.match(surface, /No access/);
      else { assert.match(surface, /No data/); assert.match(surface, /Integration not set up/); assert.doesNotMatch(surface, /Administrator only/); }
    } finally { dom.window.close(); }
  }
});

// W2: the card's own browser preferences use the same localStorage keys with
// and without the integration, so moving from the Dashboard install keeps them.
test('the card preferences use the same browser keys with and without the integration', () => {
  const seen = {};
  for (const components of [CARD_ONLY, WITH_INTEGRATION]) {
    const keys = new Set();
    const { dom, mount } = current({ components, beforeLoad(window) {
      const proto = window.Storage.prototype;
      for (const method of ['getItem', 'setItem', 'removeItem']) {
        const original = proto[method];
        proto[method] = function (key, ...rest) { keys.add(String(key)); return original.call(this, key, ...rest); };
      }
    } });
    try {
      const card = mount({ show_support: true });
      for (const tab of ['addons', 'backups', 'files', 'overview']) card.shadowRoot.querySelector(`.tab-button[data-tab="${tab}"]`).click();
      card.shadowRoot.querySelector('.support-dismiss').click();
      seen[components.join()] = [...keys].filter(key => !key.includes('notice')).sort();
      assert.equal(JSON.parse(dom.window.localStorage.getItem('ha-storage-monitor-settings'))._activeTab, 'overview');
    } finally { dom.window.close(); }
  }
  const [cardOnly, integration] = Object.values(seen);
  assert.deepEqual(cardOnly, integration);
  assert.deepEqual(cardOnly, ['ha-storage-monitor-settings', 'ha-storage-monitor-support-dismissed']);
  // The component-local persistence helper keys on the card name alone (ha-storage-monitor-<k>), never on the install.
  const source = readFileSync(join(__dirname, '..', 'ha-storage-monitor.js'), 'utf8');
  const persistence = source.split('\n').find(line => line.startsWith('const haToolsPersistence'));
  assert.equal([...persistence.matchAll(/localStorage\.(?:get|set)Item\('ha-storage-monitor-' \+ k\b/g)].length, 3);
  assert.doesNotMatch(persistence, /components|ha_storage_monitor|hass\.config/);
});
