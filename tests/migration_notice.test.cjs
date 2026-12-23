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

// 5.4.5: nothing to migrate. The Dashboard (card-only) install is a complete
// installation and the integration settles the card source by itself, so the
// card shows no migration, card-only or double-load notice to anyone, links to
// no README steps and writes no notice keys. The 4.2.1 fixture above keeps its
// own historical notice.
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

const NOTICE_TEXT = /migrat|HACS installed only|HACS zainstalował tylko|Switch the Storage Monitor resource|Przełącz zasób|also loads from|ładuje się też z|README/i;

test('the current card shows no installation notice in any state, language or role', () => {
  for (const language of ['en', 'pl']) for (const components of [CARD_ONLY, WITH_INTEGRATION, ['lovelace'], undefined]) {
    for (const doubleLoad of [false, true]) for (const user of [ADMIN, MEMBER, { ...ADMIN, is_active: false }]) {
      const { dom, mount } = current({ language, components, user, doubleLoad });
      try {
        const label = `${language} ${components ? components.join('+') : 'unknown'} double=${doubleLoad} admin=${user.is_admin}`;
        for (const config of [{}, { variant: 'compact' }, { variant: 'tile' }, { variant: 'button' }]) {
          const root = mount(config).shadowRoot;
          assert.equal(root.querySelector('.migration-notice, .migration-dismiss, a.migration-link, [data-notice]'), null, label);
          assert.doesNotMatch(root.textContent, NOTICE_TEXT, label);
          assert.doesNotMatch(root.innerHTML, /github\.com\/MacSiem\/ha-storage-monitor#/, label);
        }
        const keys = Object.keys(dom.window.localStorage).filter(key => key.includes('notice'));
        assert.deepEqual(keys, [], label);
      } finally { dom.window.close(); }
    }
  }
  const source = readFileSync(join(__dirname, '..', 'ha-storage-monitor.js'), 'utf8');
  assert.doesNotMatch(source, /smonMigrationNotice|smonForeignCardCopy|migration-notice|card-only-notice|#migrating-from|#migracja-z/);
});

// S1/04 of the HACS category simulation: card only on Home Assistant without
// Supervisor showed "Requires Home Assistant OS / Supervised" and "No capacity
// source was found". 5.4.5 states the limitation neutrally, without steps.
for (const language of ['en', 'pl']) {
  test(`card only without Supervisor states the limitation neutrally (${language})`, async () => {
    const { dom, mount } = current({ language, components: ['lovelace'], callWS: async () => { throw { code: 'unknown_command' }; } });
    try {
      const full = mount();
      await full._loadStorageData(); full._doUpdateContent();
      const text = full.shadowRoot.getElementById('content').textContent;
      assert.match(text, language === 'pl' ? /Brak pomiaru dysku.*nie ma Supervisora.*integracja Storage Monitor.*para czujników/s
        : /No disk measurement.*has no Supervisor.*Storage Monitor integration.*sensor pair/s);
      assert.doesNotMatch(text, /Requires Home Assistant OS|Wymaga Home Assistant OS|Install HA OS|Zainstaluj HA OS|No capacity source|Nie znaleziono źródła/);
      assert.doesNotMatch(text, NOTICE_TEXT);
      assert.equal(full.shadowRoot.querySelector('#content a'), null);
      const small = mount({ variant: 'compact' });
      await small._loadStorageData(); small._doUpdateContent();
      const state = small._smallState();
      assert.match(state.reason, language === 'pl' ? /nie ma Supervisora\. Pomiar dysku zapewnia tu integracja Storage Monitor/ : /has no Supervisor\. Disk measurements here come from the Storage Monitor integration/);
      assert.doesNotMatch(state.reason, /Install|Zainstaluj/);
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

test('household members without the integration are not told to sign in as administrator', async () => {
  for (const [components, pattern, absent] of [
    [['lovelace'], /No storage data yet.*not set up yet/s, /Administrator access required/],
    [['lovelace', 'hassio'], /No storage data yet.*not set up yet/s, /Administrator access required/],
  ]) {
    const { dom, mount } = current({ components, user: MEMBER, callWS: async () => [] });
    try {
      const full = mount(); await new Promise(resolve => setTimeout(resolve, 0)); full._doUpdateContent();
      const text = full.shadowRoot.getElementById('content').textContent;
      assert.match(text, pattern); assert.doesNotMatch(text, absent);
      assert.doesNotMatch(text, /Requires Home Assistant OS|No capacity source|Migrating from the Dashboard/);
      const small = mount({ variant: 'tile' }); await new Promise(resolve => setTimeout(resolve, 0)); small._doUpdateContent();
      const surface = small.shadowRoot.getElementById('storage-small-surface').textContent;
      assert.match(surface, /No data/); assert.match(surface, /Integration not set up/); assert.doesNotMatch(surface, /No access|Administrator only/);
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
