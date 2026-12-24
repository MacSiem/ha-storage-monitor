'use strict';
// 5.4.7: a week of samples every 30 minutes must stay readable: the capacity is a line, not a band of
// squares, the selected measurement has a small ring inside the chart, and nothing speaks of missing
// values when none is missing.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { JSDOM } = require('jsdom');

const SOURCE = readFileSync(join(__dirname, '..', 'ha-storage-monitor.js'), 'utf8');
const flush = async () => { for (let i = 0; i < 14; i++) await new Promise(resolve => setImmediate(resolve)); };

// rows: [{ used, total }], one every 30 minutes, or a number for a hole of that many half hours.
function chart(rows, run, setup) {
  const dom = new JSDOM('', { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/' }), w = dom.window;
  for (const level of ['info', 'warn', 'debug']) w.console[level] = () => {};
  setup?.(w);
  w.eval(SOURCE);
  const card = w.document.createElement('ha-storage-monitor');
  card.setConfig({ type: 'custom:ha-storage-monitor', show_support: false, backend_entry_id: 'entry-1', backend_source: 'auto' });
  w.document.body.append(card);
  card.hass = { language: 'en', locale: { language: 'en', time_zone: 'server' }, themes: { darkMode: false }, user: { id: 'admin', is_admin: true, is_active: true },
    connection: Object.assign(new w.EventTarget(), { connected: true }), connected: true, config: { version: '2026.12.0', time_zone: 'UTC', components: ['ha_storage_monitor'] }, states: {}, entities: {}, callWS: async () => ({}) };
  const start = 1760000000, points = [];
  let slot = 0;
  for (const row of rows) {
    if (typeof row === 'number') { slot += row; continue; }
    points.push({ time: (start + slot++ * 1800) * 1000, ...row });
  }
  const series = kind => {
    const out = points.map(p => ({ kind, time: p.time, bytes: kind === 'used' ? p.used : p.total, capacityChanged: false, unit: 'B', utc: new Date(p.time).toISOString() }));
    out.forEach((row, i) => { row.capacityChanged = i > 0 && points[i].total !== points[i - 1].total; });
    return out;
  };
  const used = series('used'), total = series('total');
  const sorted = [...used, ...total].sort((a, b) => a.time - b.time);
  for (const row of sorted) Object.assign(row, { backendSampleId: 's' + row.time, backendSourceUuid: 'd', sourceIdentity: 'i', sourceKey: 'k', capacityBytes: points.find(p => p.time === row.time).total, breakBefore: false });
  const recorded = [used, total].map((list, index) => {
    const segments = [];
    for (const row of list) {
      const previous = segments.at(-1)?.points.at(-1);
      if (!previous || row.time - previous.time > 2700000 || row.capacityBytes !== previous.capacityBytes) segments.push({ semantics: 'last_recorded_state', points: [] });
      segments.at(-1).points.push(row);
    }
    return { kind: index ? 'total' : 'used', segments, gaps: [] };
  });
  card.setActiveTab('trend');
  const result = { rows: sorted, start: points[0].time, end: points.at(-1).time, series: [], missing: [], invalid: 0, recordedStateSeries: recorded, recordedStateMaxGapMs: 2700000 };
  const trend = card._renderTrendChart(result);
  const box = w.document.createElement('div'); box.innerHTML = trend;
  try { run({ box, card, marks: [...box.querySelectorAll('.trend-mark')], sorted, result, window: w }); } finally { w.close(); }
}
const week = Array.from({ length: 336 }, (_, i) => ({ used: 50e9 + i * 1e7, total: 100e9 }));
const squares = marks => marks.filter(mark => mark.textContent === '□');

test('336 measurements: the capacity is one line without a square on every sample', () => chart(week, ({ box, marks }) => {
  assert.equal(marks.length, 672, 'every measurement can still be chosen');
  assert.ok(squares(marks).length <= 30, `${squares(marks).length} squares`);
  assert.equal(box.querySelectorAll('path.trend-step-total').length, 1);
  assert.match(box.querySelector('figcaption').textContent, /─ Capacity/);
}));

test('a sample that no line goes through keeps its mark, and a changed capacity too', () =>
  chart([...week.slice(0, 40), 3, week[40], 3, ...week.slice(41, 80), { used: 60e9, total: 200e9 }, { used: 60e9, total: 200e9 }], ({ marks }) => {
    assert.equal(squares(marks).length, 1, 'the lone sample');
    assert.equal(marks.filter(mark => mark.textContent === 'Δ').length, 2, 'both series say where the capacity changed');
  }));

test('the first, the last and the highest mark keep their ring inside the chart', () => chart(week, ({ marks }) => {
  const used = marks.filter(mark => mark.textContent === '●');
  // A ring of 18 px on a chart of at least 240 px wide and 220 px high.
  for (const mark of [marks[0], used.at(-1), marks.at(-1)]) {
    const left = parseFloat(mark.style.left), top = parseFloat(mark.style.top);
    assert.ok(left >= 3.75 && left <= 96.25, `left ${left}%`);
    assert.ok(top >= 4 && top <= 100, `top ${top}%`);
  }
  assert.match(SOURCE, /\.trend-mark\[aria-pressed="true"\]::after \{[^}]*width:18px; height:18px/);
  assert.match(SOURCE, /\.storage-history \.trend-mark\[aria-pressed="true"\] \{ outline:0; \}/);
}));

test('no missing values: no lane, no label and no legend for them', () => chart(week.slice(0, 8), ({ box, marks }) => {
  assert.doesNotMatch(box.textContent, /Missing values/);
  assert.equal(box.querySelector('.trend-gap-label'), null);
  assert.equal(squares(marks).length, 8, 'few measurements keep their squares');
  assert.match(box.querySelector('figcaption').textContent, /□ Capacity/);
}));

test('a missing value: its cross, the label and the legend', () => chart([week[0], { used: null, total: 100e9 }, week[2]], ({ box, marks }) => {
  assert.equal(marks.filter(mark => mark.textContent === '×').length, 1);
  assert.equal(box.querySelector('.trend-gap-label').textContent, 'Missing values');
  assert.match(box.querySelector('figcaption').textContent, /× Missing values/);
}));

// Making an Intl formatter costs far more than using one: one per measurement froze the browser for seconds.
test('337 samples: the history is built with a handful of Intl formatters, not some for every measurement', () => {
  let made = 0;
  chart(Array.from({ length: 337 }, (_, i) => ({ used: 50e9 + i * 1e7, total: 100e9 })), ({ card, result }) => {
    card._trendResult = result; card._trendState = 'loaded'; card._trendSelected = 3;
    for (const view of ['chart', 'data']) {
      card._trendView = view; made = 0;
      const html = card._renderStorageHistory();
      assert.match(html, view === 'chart' ? /class="trend-mark / : /<table>/);
      assert.ok(made <= 12, `${view}: ${made} formatters`);
    }
  }, w => {
    for (const name of ['DateTimeFormat', 'NumberFormat']) {
      const Real = w.Intl[name];
      w.Intl[name] = function (...args) { made++; return new Real(...args); };
    }
  });
});
