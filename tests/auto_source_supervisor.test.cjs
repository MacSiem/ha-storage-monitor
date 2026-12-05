// Automatic data source: HA OS / Supervised keeps the Supervisor view (host disk,
// add-ons, backups); other installations use the integration when it is loaded.
'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {JSDOM} = require('jsdom');

function card(config, components) {
  const dom = new JSDOM('', {runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/'});
  dom.window.eval(readFileSync(join(__dirname, '../ha-storage-monitor.js'), 'utf8'));
  const el = dom.window.document.createElement('ha-storage-monitor');
  el.setConfig({type: 'custom:ha-storage-monitor', variant: 'compact', ...config});
  el._hass = {language: 'en', config: {components}, states: {}};
  return {el, close: () => dom.window.close()};
}

test('automatic source keeps Supervisor on HA OS even with the integration loaded', () => {
  const c = card({}, ['hassio', 'ha_storage_monitor']);
  assert.equal(c.el._usesNativeStorage(), false);
  c.close();
});

test('automatic source uses the integration without Supervisor', () => {
  const c = card({}, ['ha_storage_monitor']);
  assert.equal(c.el._usesNativeStorage(), true);
  c.close();
});

test('an explicit integration source wins on HA OS', () => {
  for (const config of [{data_source: 'native'}, {backend_source: 'auto', backend_entry_id: 'e'}]) {
    const c = card(config, ['hassio', 'ha_storage_monitor']);
    assert.equal(c.el._usesNativeStorage(), true);
    c.close();
  }
});
