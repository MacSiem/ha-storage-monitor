// 5.4.7: add-on, integration and backup codes are shown as words, never as raw codes.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { JSDOM } = require('jsdom');

const source = readFileSync(join(__dirname, '..', 'ha-storage-monitor.js'), 'utf8');
const data = { source: 'supervisor', addonsAvailable: true, integrationsAvailable: true, backupsAvailable: true,
  addons: [{ slug: 'a', name: 'A', state: 'started', size: 0, measured: false }, { slug: 'b', name: 'B', state: 'stopped', size: 0, measured: false }],
  integrations: [{ title: 'Sun', domain: 'sun', source: 'import', state: 'loaded' }, { title: 'X', domain: 'x', source: 'zeroconf', state: 'setup_retry' }],
  backups: [{ slug: 's', name: 'N', size: 1, type: 'partial' }, { slug: 'f', name: 'F', size: 1, type: 'full' }] };

for (const language of ['pl', 'en']) test(`codes are words in ${language}`, () => {
  const dom = new JSDOM('', { runScripts: 'dangerously', url: 'http://localhost/' });
  dom.window.console.info = () => {};
  dom.window.eval(source);
  const card = dom.window.document.createElement('ha-storage-monitor');
  card._lang = language;
  const text = html => dom.window.document.createRange().createContextualFragment(html).textContent.replace(/\s+/g, ' ');
  try {
    const shown = text(card._renderAddonsAndIntegrations(data)) + text(card._renderBackups(data));
    if (language === 'pl') {
      assert.match(shown, /uruchomiony/); assert.match(shown, /zatrzymany/); assert.match(shown, /z konfiguracji YAML/);
      assert.match(shown, /wczytana/); assert.match(shown, /wykryta w sieci/); assert.match(shown, /ponawia konfigurację/);
      assert.match(shown, /częściowa/); assert.match(shown, /pełna/);
      assert.doesNotMatch(shown, /started|stopped|loaded|partial|import|zeroconf|setup_retry/);
    } else {
      assert.match(shown, /setup retry/); assert.doesNotMatch(shown, /setup_retry/);
    }
  } finally { dom.window.close(); }
});
