'use strict';
// 5.4.7: a small card of a disk that is away or replaced says so, not "Waiting for a measurement".
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { JSDOM } = require('jsdom');

const SOURCE = readFileSync(join(__dirname, '..', 'ha-storage-monitor.js'), 'utf8');
const flush = async () => { for (let i = 0; i < 20; i++) await new Promise(resolve => setImmediate(resolve)); };

async function small(error, language, variant) {
  const dom = new JSDOM('', { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/' }), w = dom.window;
  for (const level of ['info', 'warn', 'debug']) w.console[level] = () => {};
  w.eval(SOURCE);
  const now = Math.floor(Date.now() / 1000);
  const source = { kind: 'local_fs_samples', source_uuid: 'd', binding_revision: '1', label: '/media/usb', scope: 'ha_process_filesystem', identity_quality: 'process_mount_namespace' };
  const status = { schema_version: 1, entry_id: 'entry-1', read_at: now, permissions: { admin_only: true }, sources: [{ source, error, current: null,
    forecast: { full_in_days: null, growth_bytes_per_day: null, method: 'ols_used_bytes_actual_elapsed_days', sample_count: 0, quality: 'unknown', reason: 'source_unavailable', calculated_at: now, measured_at: null, source_uuid: 'd', segment_id: 'b',
      window: { maximum_seconds: 604800, start: null, end: null, observed_seconds: 0 }, coverage: { successful_slots: 0, expected_slots: 0, ratio: 0, longest_gap_seconds: 0, schedule_seconds: 1800 }, confirmed_intervals: [], physical_continuity: 'unknown' } }] };
  const hass = { language, locale: { language, time_zone: 'server' }, themes: { darkMode: false }, user: { id: 'u', is_admin: true, is_active: true },
    connection: Object.assign(new w.EventTarget(), { connected: true }), connected: true, config: { version: '2026.12.0', time_zone: 'UTC', components: ['ha_storage_monitor'], state: 'RUNNING' },
    states: {}, entities: {}, devices: {}, callWS: async m => (m.endpoint || m.type) === 'ha_storage_monitor/status' ? status : {} };
  const card = w.document.createElement('ha-storage-monitor');
  card.setConfig({ type: 'custom:ha-storage-monitor', variant, show_support: false, backend_entry_id: 'entry-1', backend_source: 'd' });
  w.document.body.append(card); card.hass = hass; await flush();
  const value = card.shadowRoot.querySelector('.hat-l-value')?.textContent, label = card.shadowRoot.querySelector('[data-hat-open]')?.getAttribute('aria-label');
  w.close();
  return { value, label };
}

for (const [language, error, value] of [['en', 'source_unavailable', 'Unavailable'], ['pl', 'source_unavailable', 'Niedostępny'], ['en', 'source_replaced', 'Another disk'], ['pl', 'source_replaced', 'Inny dysk']]) {
  for (const variant of ['tile', 'button', 'compact']) test(`${error} on a ${variant} card (${language}) says ${value}`, async () => {
    const seen = await small(error, language, variant);
    assert.equal(seen.value, value);
    assert.doesNotMatch(seen.label, /Waiting|Oczekiwanie/);
  });
}
