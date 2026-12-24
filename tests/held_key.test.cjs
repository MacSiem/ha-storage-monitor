'use strict';
// 5.4.7: a held key in a real browser. The space bar presses a button when it is released, so a
// press that opened a window must not press the button that has the focus in it.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
let chromium; try { ({ chromium } = require(process.env.SMON_PLAYWRIGHT_CORE || 'playwright-core')); } catch (_) {}
const executablePath = process.env.SMON_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
// CI has no browser: there tests/press_focus.test.cjs guards a held Enter and the double tap with jsdom.
const skip = chromium && existsSync(executablePath) ? false
  : 'needs playwright-core and Chrome (SMON_PLAYWRIGHT_CORE, SMON_CHROME); CI covers this in press_focus.test.cjs';
const SOURCE = readFileSync(process.env.SMON_CARD || join(__dirname, '..', 'ha-storage-monitor.js'), 'utf8');

async function withCard(config, run, { admin = true, native = false } = {}) {
  const browser = await chromium.launch({ headless: true, executablePath });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
    await page.route('http://card.test/**', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><body style="margin:0"></body>' }));
    await page.goto('http://card.test/');
    await page.addScriptTag({ content: SOURCE });
    await page.evaluate(async ({ config, admin, native }) => {
      window.calls = [];
      let stored = { views: [{ title: 'Home', type: 'sections', sections: [{ type: 'grid', cards: [] }] }] };
      const at = new Date().toISOString();
      const rows = [['sensor.disk_used', 'used_percent', '43.2', { friendly_name: 'Storage Monitor /config used', unit_of_measurement: '%', source_uuid: 'd' }],
        ['sensor.disk_days', 'full_in_days', '90', { friendly_name: 'Storage Monitor /config days until full', source_uuid: 'd' }],
        ['binary_sensor.storage_monitor_problem', 'problem', 'off', { friendly_name: 'Storage problem' }]];
      const now = Math.floor(Date.now() / 1000), source = { kind: 'local_fs_samples', source_uuid: 'd', binding_revision: '1', label: '/config', scope: 'ha_process_filesystem', identity_quality: 'process_mount_namespace' };
      const status = { schema_version: 1, entry_id: 'entry-1', read_at: now, permissions: { admin_only: true }, sources: [{ source, error: null,
        current: { used_bytes: 43e9, total_bytes: 100e9, free_bytes: 57e9, reserved_bytes: 0, measured_at: now, free_semantics: 'available_to_process', free_computed: false },
        forecast: { full_in_days: null, growth_bytes_per_day: null, method: 'ols_used_bytes_actual_elapsed_days', sample_count: 1, quality: 'unknown', reason: 'insufficient_samples', calculated_at: now, measured_at: now, source_uuid: 'd', segment_id: 'b',
          window: { maximum_seconds: 604800, start: now, end: now, observed_seconds: 0 }, coverage: { successful_slots: 1, expected_slots: 1, ratio: 1, longest_gap_seconds: 0, schedule_seconds: 1800 }, confirmed_intervals: [], physical_continuity: 'unknown' } }] };
      const hass = { language: 'en', locale: { language: 'en', time_zone: 'server' }, themes: { darkMode: false }, user: { id: 'u', is_admin: admin, is_active: true },
        config: { version: '2026.12.0', time_zone: 'UTC', components: ['ha_storage_monitor', 'hassio'], state: 'RUNNING' }, panels: { lovelace: { config: { mode: 'storage' } } }, devices: {},
        connection: { connected: true, addEventListener() {}, removeEventListener() {} },
        states: Object.fromEntries(rows.map(([id, , state, attributes]) => [id, { entity_id: id, state, attributes, last_changed: at, last_updated: at }])),
        entities: Object.fromEntries(rows.map(([id, key]) => [id, { entity_id: id, platform: 'ha_storage_monitor', translation_key: key }])),
        callWS: async message => { const type = message.endpoint || message.type; calls.push(type); await new Promise(resolve => setTimeout(resolve, 15));
          if (type === 'ha_storage_monitor/status') return status;
          if (type === 'lovelace/dashboards/list') return [];
          if (type === '/host/info') return { disk_free: 60, disk_total: 100, disk_used: 40 };
          if (type === '/os/info') return { version: '16.3' };
          if (type === '/addons') return { addons: [] };
          if (type === '/backups') return { backups: [] };
          if (type === 'config_entries/get') return [];
          if (type === 'lovelace/config/save') { stored = message.config; return null; }
          if (type === 'lovelace/config') return JSON.parse(JSON.stringify(stored));
          throw Object.assign(new Error('unknown_error'), { code: 'unknown_error' }); } };
      const card = window.card = document.createElement('ha-storage-monitor');
      card.setConfig({ type: 'custom:ha-storage-monitor', show_support: false, backend_entry_id: 'entry-1', backend_source: 'auto', ...config });
      document.addEventListener('hass-more-info', () => calls.push('more-info'));
      // Every window that opens, also one that is closed at once.
      const show = HTMLDialogElement.prototype.showModal;
      HTMLDialogElement.prototype.showModal = function () { calls.push('window'); return show.call(this); };
      if (native) {
        customElements.define('home-assistant', class extends HTMLElement {
          provideHass(element) { element.hass = hass; }
          connectedCallback() { this.append(card); this.addEventListener('show-dialog', async ({ detail }) => {
            await detail.dialogImport?.(); const element = document.createElement(detail.dialogTag); this.provideHass(element); element.showDialog(detail.dialogParams); this.append(element); }); }
        });
        document.body.append(document.createElement('home-assistant'));
      } else document.body.append(card);
      card.hass = hass;
      await new Promise(resolve => setTimeout(resolve, 400));
      calls.length = 0;
    }, { config, admin, native });
    const x = { page, button: selector => page.locator('ha-storage-monitor').first().locator(selector).first(),
      count: name => page.evaluate(name => window.calls.filter(item => item === name).length, name),
      windows: () => page.locator('dialog[open]').count(),
      wait: () => page.waitForTimeout(200),
      press: async key => { await page.keyboard.press(key); await x.wait(); },
      // Held for about a second, as a keyboard repeats it.
      hold: async (selector, key) => {
        if (selector) await x.button(selector).focus();
        for (let i = 0; i < 20; i += 1) { await page.keyboard.down(key); await page.waitForTimeout(40); }
        await page.keyboard.up(key); await x.wait();
      },
      // A short press, or one held for about a second, on any control.
      space: async (target, held) => {
        await target.focus();
        for (let i = 0; i < (held ? 20 : 1); i += 1) { await page.keyboard.down('Space'); await page.waitForTimeout(40); }
        await page.keyboard.up('Space'); await x.wait();
      } };
    await run(x);
  } finally { await browser.close(); }
}

const options = { skip, timeout: 60000 };
for (const key of ['Space', 'Enter']) {
  for (const variant of ['tile', 'button', 'compact']) {
    test(`held ${key} on a small card opens its window once and leaves it open (${variant})`, options, () => withCard({ variant }, async x => {
      await x.hold('[data-hat-open]', key);
      assert.deepEqual([await x.windows(), await x.count('window')], [1, 1]);
      await x.press(key); assert.equal(await x.windows(), 0, 'a new press on Close works');
      await x.press(key); assert.equal(await x.windows(), 1, 'and one on the small card too');
    }));
    test(`held ${key} on a household member's small card shows the entity once (${variant})`, options, () => withCard({ variant }, async x => {
      await x.hold('[data-hat-open]', key); assert.equal(await x.count('more-info'), 1);
    }, { admin: false }));
  }
  for (const native of [false, true]) test(`held ${key} opens "Add to my dashboard" once and leaves it open (${native ? 'Home Assistant dialog' : 'own dialog'})`, options, () => withCard({}, async x => {
    await x.hold('[data-storage-dashboard-add]', key);
    assert.deepEqual([await x.windows(), await x.count('window')], [1, 1]);
    await x.press(key); assert.equal(await x.windows(), 0, 'a new press on Cancel works');
  }, { native }));
  test(`held ${key} opens the cleanup review and leaves it open`, options, () => withCard({}, async x => {
    await x.hold('#cleanupBtn', key); assert.equal(await x.button('#closeCleanup').count(), 1);
    await x.press(key); assert.equal(await x.button('#closeCleanup').count(), 0);
  }));
  test(`held ${key} on a household row shows the entity once`, options, () => withCard({}, async x => {
    await x.hold('[data-smon-entity]', key); assert.equal(await x.count('more-info'), 1);
  }, { admin: false }));
}

// The window and the card in it are both watched: every control in them must still react to the space bar.
for (const native of [false, true]) {
  const where = native ? ', Home Assistant dialog' : '';
  for (const variant of ['tile', 'button', 'compact']) test(`the space bar works on the controls inside the card window (${variant}${where})`, options, () => withCard({ variant }, async x => {
    await x.hold('[data-hat-open]', 'Space');
    const inner = x.page.locator('dialog[open] ha-storage-monitor'), clicks = () => x.count('click');
    await inner.locator('#cleanupBtn').waitFor({ timeout: 5000 });
    // The card has no check box of its own outside its editor.
    await inner.evaluate(card => {
      const box = document.createElement('input'); box.type = 'checkbox'; box.id = 'box'; card.shadowRoot.append(box);
      card.shadowRoot.addEventListener('click', () => window.calls.push('click'), true);
    });
    for (const held of [false, true]) {
      const before = await clicks();
      await x.space(inner.locator('#cleanupBtn'), held); assert.equal(await inner.locator('#closeCleanup').count(), 1, 'a button');
      await x.space(inner.locator('#closeCleanup'), held); assert.equal(await inner.locator('#closeCleanup').count(), 0, 'Close in the card');
      const tab = inner.locator('.tab-button[data-tab="backups"]');
      if (await tab.isVisible()) { await x.space(tab, held); await x.space(inner.locator('.tab-button[data-tab="overview"]'), held); }
      const box = inner.locator('#box'), checked = await box.isChecked(); await x.space(box, held); assert.equal(await box.isChecked(), !checked, 'a check box');
      const details = inner.locator('details').first(), open = await details.evaluate(node => node.open);
      await x.space(details.locator('summary').first(), held); assert.equal(await details.evaluate(node => node.open), !open, 'details');
      const refresh = await clicks(); await x.space(inner.locator('#refreshBtn'), held); assert.equal(await clicks(), refresh + 1, 'Refresh once');
      assert.ok(refresh - before >= 4);
      assert.equal(await x.windows(), 1);
    }
    await x.space(x.page.locator('dialog[open] [data-close]'), true); assert.equal(await x.windows(), 0, 'held on Close');
  }, { native }));
  for (const held of [false, true]) test(`the space bar works in "Add to my dashboard" (${held ? 'held' : 'short'}${where})`, options, () => withCard({}, async x => {
    const dialog = x.page.locator('dialog[open]'), start = x.button('[data-storage-dashboard-add]');
    await x.space(start, held); await x.space(dialog.locator('[data-cancel]'), held); assert.equal(await x.windows(), 0, 'Cancel');
    await x.space(start, held); await dialog.locator('[data-dashboard]').selectOption({ index: 1 }); await x.wait();
    await x.space(dialog.locator('[data-add]'), held); await x.wait();
    assert.deepEqual([await x.windows(), await x.count('lovelace/config/save')], [1, 1], 'saved once');
    await x.space(dialog.locator('[data-undo]'), held); await x.wait(); assert.equal(await x.count('lovelace/config/save'), 2, 'and removed once');
  }, { native }));
}
