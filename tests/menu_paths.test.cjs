// 5.4.6: menu paths named to users must match Home Assistant 2026.12:
// Settings → System → Repairs, Settings → Devices & services, Settings → About.
// A path that skips a level (for example "Settings → Repairs") sends the user
// to a page that does not exist. Released CHANGELOG sections are history and
// are not rewritten; the 5.4.6 section is checked.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const ROOT = join(__dirname, '..');
const read = file => readFileSync(join(ROOT, file), 'utf8');
const ARROW = String.raw`\s*(?:→|->|&rarr;|\\u2192|>)\s*`;
// Pages that live one level deeper than Settings.
const WRONG = [
  new RegExp(String.raw`Settings${ARROW}(?:Repairs|Backups|Logs|Entities|Integrations|Devices\b(?! & services)|System information)\b`),
  new RegExp(String.raw`Settings${ARROW}System${ARROW}About\b`),
  /Devices (?:and|& S)ervices/,
  new RegExp(String.raw`Ustawienia${ARROW}(?:Problemy|Kopie zapasowe|Logi|Encje)\b`),
];

function sources() {
  const changelog = read('CHANGELOG.md');
  const start = changelog.indexOf('## 5.4.6'), end = changelog.indexOf('\n## ', start + 1);
  assert.ok(start >= 0 && end > start, 'the 5.4.6 changelog section is found');
  return {
    'ha-storage-monitor.js': read('ha-storage-monitor.js'),
    'www/ha-storage-monitor.js': read('custom_components/ha_storage_monitor/www/ha-storage-monitor.js'),
    'strings.json': read('custom_components/ha_storage_monitor/strings.json'),
    'translations/en.json': read('custom_components/ha_storage_monitor/translations/en.json'),
    'translations/pl.json': read('custom_components/ha_storage_monitor/translations/pl.json'),
    'notifications.py': read('custom_components/ha_storage_monitor/notifications.py'),
    'README.md': read('README.md').replace(/\s*\n\s*/g, ' '),
    'CHANGELOG 5.4.6': changelog.slice(start, end).replace(/\s*\n\s*/g, ' '),
  };
}

test('menu paths shown to users name every level Home Assistant uses', () => {
  const offenders = [];
  for (const [file, text] of Object.entries(sources()))
    for (const pattern of WRONG) for (const m of text.matchAll(new RegExp(pattern, 'g'))) offenders.push(`${file}: ${m[0]}`);
  assert.deepEqual(offenders, []);
});

test('the card names the right pages for repairs, integrations and the version', () => {
  const card = read('ha-storage-monitor.js');
  assert.match(card, /See Settings → System → Repairs\./);
  assert.match(card, /Settings → Devices & services/);
  assert.match(card, /See Settings → About\./);
});

test('the check catches a path that skips a level', () => {
  for (const wrong of ['See Settings → Repairs.', 'Settings -> Repairs', 'Settings → Entities', 'Settings → System → About', 'Settings → Devices and services', 'Ustawienia → Problemy'])
    assert.ok(WRONG.some(p => p.test(wrong)), wrong);
  for (const right of ['Settings → System → Repairs', 'Settings → Devices & services → Entities', 'Settings → About', 'Settings → System → Logs', 'Ustawienia → System → Problemy'])
    assert.ok(!WRONG.some(p => p.test(right)), right);
});
