'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync, existsSync} = require('node:fs');
const {join} = require('node:path');
const root = join(__dirname, '..');
const installed = join(root, 'custom_components/ha_storage_monitor/www/ha-storage-monitor.js');

test('integration ships the current standalone card rather than a missing or stale asset', () => {
  assert.ok(existsSync(installed), 'The integration card URL must resolve to a shipped file');
  assert.deepEqual(readFileSync(installed), readFileSync(join(root, 'ha-storage-monitor.js')));
});

test('frontend diagnostic version matches the integration cache version', () => {
  const manifest = JSON.parse(readFileSync(join(root, 'custom_components/ha_storage_monitor/manifest.json')));
  const source = readFileSync(join(root, 'ha-storage-monitor.js'), 'utf8');
  const banner = source.match(/ha-storage-monitor v([\d.]+)/);
  const diagnostic = source.match(/%c v([\d.]+) /);
  assert.equal(banner?.[1], manifest.version);
  assert.equal(diagnostic?.[1], manifest.version);
});

test('every shipped version marker and documented cache-bust URL matches the manifest', () => {
  const {version} = JSON.parse(readFileSync(join(root, 'custom_components/ha_storage_monitor/manifest.json')));
  const constants = readFileSync(join(root, 'custom_components/ha_storage_monitor/const.py'), 'utf8');
  assert.equal(constants.match(/^VERSION = "([\d.]+)"$/m)?.[1], version);
  const panel = readFileSync(join(root, 'custom_components/ha_storage_monitor/www/storage-panel.js'), 'utf8');
  assert.equal(panel.match(/Storage Monitor ([\d.]+) /)?.[1], version);
  const readme = readFileSync(join(root, 'README.md'), 'utf8');
  const urls = [...readme.matchAll(/ha-storage-monitor\.js\?v=([\d.]+)/g)].map(match => match[1]);
  assert.ok(urls.length > 0);
  assert.deepEqual([...new Set(urls)], [version]);
  const changelog = readFileSync(join(root, 'CHANGELOG.md'), 'utf8');
  assert.equal(changelog.match(/^## (\S+)/m)?.[1], version, 'Newest CHANGELOG entry is the shipped version');
});

// 5.4.6 (V8): the card bundle has a size limit; dead shared CSS was removed instead
// of adding a build step. 5.4.7 raised it from 450 000 to 460 000 bytes, because the
// texts for every state of the integration (EN and PL) used up the last reserve, and then
// to 470 000 for the measured add-on sizes, after 6 000 bytes of unused code were removed,
// and to 472 000 for the readable history chart.
test('the card bundle is smaller than 472 000 bytes and both copies are identical', () => {
  const card = readFileSync(join(root, 'ha-storage-monitor.js'));
  const installed = readFileSync(join(root, 'custom_components/ha_storage_monitor/www/ha-storage-monitor.js'));
  assert.ok(card.length < 472000, `card is ${card.length} bytes`);
  assert.ok(card.equals(installed));
});
