// 5.4.6: the full card's tab bar and the Polish wording.
//
// jsdom computes no layout (scrollWidth and clientWidth are always 0), so the
// tab bar is checked on the CSS cascade instead: the rendered card's own
// stylesheet is parsed and, for the .tabs element and every tab button, the
// winning declaration of each layout property is resolved the way a browser
// does (!important, specificity, source order, @container rules for the card
// width, @media rules for the viewport). At every card width where the tabs are
// shown (400 px and wider, from a 1280 px viewport down to the picker
// threshold) the bar must wrap to another row and never scroll or clip, and no
// label may be kept on one line or cut with an ellipsis. Below 400 px the
// shared select#ha-tools-tab-picker replaces the bar. Real Chrome geometry
// (scrollWidth <= clientWidth) stays a separate acceptance check.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { JSDOM } = require('jsdom');

const ROOT = join(__dirname, '..');
const SOURCE = readFileSync(join(ROOT, 'ha-storage-monitor.js'), 'utf8');
const TABS = ['overview', 'addons', 'backups', 'files', 'trend'];

function setup(language) {
  const dom = new JSDOM('', { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/' });
  const observers = [];
  dom.window.ResizeObserver = class {
    constructor(callback) { this.callback = callback; observers.push(this); }
    observe(target) { this.target = target; }
    disconnect() { this.disconnected = true; }
    deliver(width) { this.callback([{ target: this.target, contentRect: { width } }]); }
  };
  dom.window.console.info = () => {}; dom.window.console.warn = () => {}; dom.window.console.debug = () => {};
  dom.window.eval(SOURCE);
  const card = dom.window.document.createElement('ha-storage-monitor');
  card.setConfig({ show_support: false });
  dom.window.document.body.append(card);
  card.hass = { language, user: { id: 'qa-admin', is_admin: true }, connection: { connected: true }, states: {}, callWS: async () => [] };
  const root = card.shadowRoot;
  const resize = width => {
    const nav = root.querySelector('.tabs');
    const style = dom.window.getComputedStyle(nav);
    observers.findLast(o => !o.disconnected && o.target === nav.parentElement)
      .deliver(width + (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0));
  };
  return { dom, card, root, resize };
}

// --- a small cascade resolver over the card's own CSS text -------------------
function parseRules(css, conditions = [], out = []) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let i = 0;
  while (i < css.length) {
    const open = css.indexOf('{', i);
    if (open < 0) break;
    const head = css.slice(i, open).trim();
    let depth = 1, j = open + 1;
    while (j < css.length && depth) { if (css[j] === '{') depth++; else if (css[j] === '}') depth--; j++; }
    const body = css.slice(open + 1, j - 1);
    if (/^@(container|media)/.test(head)) parseRules(body, [...conditions, head], out);
    else if (!head.startsWith('@')) out.push({ selectors: splitList(head), body, conditions, order: out.length });
    i = j;
  }
  return out;
}
function splitList(text) {
  const parts = []; let depth = 0, current = '';
  for (const ch of text) {
    if (ch === '(') depth++; if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { parts.push(current.trim()); current = ''; } else current += ch;
  }
  parts.push(current.trim());
  return parts.filter(Boolean);
}
function declarations(body) {
  const out = [];
  for (const chunk of body.split(';')) {
    const at = chunk.indexOf(':'); if (at < 0) continue;
    const name = chunk.slice(0, at).trim().toLowerCase();
    let value = chunk.slice(at + 1).trim(); const important = /!\s*important\s*$/i.test(value);
    value = value.replace(/!\s*important\s*$/i, '').trim();
    if (name === 'overflow') { const [x, y = x] = value.split(/\s+/); out.push(['overflow-x', x, important], ['overflow-y', y, important]); }
    else if (name === 'flex') {
      const parts = value.split(/\s+/);
      const shrink = value === 'none' ? '0' : value === 'auto' ? '1' : /^[\d.]+$/.test(parts[1] || '') ? parts[1] : '1';
      out.push(['flex-shrink', shrink, important]);
    } else out.push([name, value, important]);
  }
  return out;
}
function conditionApplies(condition, cardWidth, viewport) {
  const width = condition.startsWith('@container') ? cardWidth : viewport;
  const max = condition.match(/max-width:\s*([\d.]+)px/), min = condition.match(/min-width:\s*([\d.]+)px/);
  if (max) return width <= Number(max[1]);
  if (min) return width >= Number(min[1]);
  return true; // other conditions (reduced motion) may apply: keep them, never hide a rule
}
function specificity(selector) {
  const s = selector.replace(/:host\(([^)]*)\)/g, ' .h ').replace(/:host/g, ' .h ').replace(/::[a-z-]+/g, '');
  return [(s.match(/#[\w-]+/g) || []).length,
    (s.match(/\.[\w-]+|\[[^\]]*\]|:(?!not\b)[\w-]+/g) || []).length,
    (s.replace(/\[[^\]]*\]/g, '').match(/(^|[\s>+~])[a-z][\w-]*/gi) || []).length];
}
function matches(card, element, selector) {
  let rest = selector, hostOk = true;
  rest = rest.replace(/:host\(([^)]*)\)/g, (_, inner) => { hostOk = hostOk && card.matches(inner); return ' '; }).replace(/:host/g, ' ').trim();
  if (!hostOk) return false;
  if (!rest) return false;
  try { return element.matches(rest.replace(/::[a-z-]+/g, '')); } catch (_) { return false; }
}
// Lexicographic: importance, then specificity, then source order (later wins).
function later(a, b) { for (let n = 0; n < a.length; n++) if (a[n] !== b[n]) return a[n] > b[n]; return true; }
function resolve(card, element, rules, property, cardWidth, viewport) {
  let best = null;
  for (const rule of rules) {
    if (!rule.conditions.every(c => conditionApplies(c, cardWidth, viewport))) continue;
    for (const selector of rule.selectors) {
      if (!matches(card, element, selector)) continue;
      for (const [name, value, important] of declarations(rule.body)) {
        if (name !== property) continue;
        const key = [important ? 1 : 0, ...specificity(selector), rule.order];
        if (!best || later(key, best.key)) best = { key, value, selector };
      }
    }
  }
  return best?.value;
}

for (const language of ['en', 'pl']) test(`every tab stays fully visible without sideways scrolling in ${language}`, () => {
  const f = setup(language);
  try {
    const nav = f.root.querySelector('.tabs');
    const buttons = Array.from(nav.querySelectorAll('button[data-tab]'));
    assert.deepEqual(buttons.map(b => b.dataset.tab), TABS);
    const css = Array.from(f.root.querySelectorAll('style'), s => s.textContent).join('\n');
    const rules = parseRules(css);
    assert.ok(rules.length > 100, 'the card stylesheet is parsed');
    // Card widths a 1280 px viewport can give the full card, down to the picker threshold.
    for (const width of [1280, 1000, 900, 768, 600, 480, 420, 400]) {
      f.resize(width);
      assert.equal(nav.hidden, false, `${width}px: tab bar shown`);
      assert.equal(f.root.querySelector('.ht-tab-picker').hidden, true, `${width}px: picker hidden`);
      const at = property => resolve(f.card, nav, rules, property, width, 1280);
      assert.equal(at('flex-wrap'), 'wrap', `${width}px: tabs wrap to another row`);
      assert.equal(at('overflow-x'), 'visible', `${width}px: tab bar never scrolls or clips sideways`);
      for (const button of buttons) {
        const of = property => resolve(f.card, button, rules, property, width, 1280);
        assert.notEqual(of('white-space'), 'nowrap', `${width}px ${button.dataset.tab}: label may break between words`);
        assert.notEqual(of('flex-shrink'), '0', `${width}px ${button.dataset.tab}: a tab wider than the bar can shrink`);
        assert.equal(of('max-width'), '100%', `${width}px ${button.dataset.tab}: no tab wider than the bar`);
        assert.notEqual(of('text-overflow'), 'ellipsis', `${width}px ${button.dataset.tab}: no ellipsis`);
        assert.notEqual(of('overflow-x'), 'hidden', `${width}px ${button.dataset.tab}: label not clipped`);
        assert.ok(button.textContent.trim().length > 0 && !button.textContent.includes('…'), 'full label text');
      }
    }
    // Phones (360 / 390 px viewports): the shared select replaces the bar.
    for (const width of [358, 328]) {
      f.resize(width);
      assert.equal(nav.hidden, true, `${width}px: tab bar hidden`);
      const picker = f.root.querySelector('select#ha-tools-tab-picker');
      assert.equal(picker.closest('.ht-tab-picker').hidden, false, `${width}px: picker shown`);
      assert.deepEqual(Array.from(picker.options, o => o.value), TABS);
    }
  } finally { f.dom.window.close(); }
});

test('the resolver honours !important, specificity and @container like a browser', () => {
  const f = setup('en');
  try {
    const nav = f.root.querySelector('.tabs');
    const css = '.tabs{flex-wrap:nowrap!important}div.tabs{flex-wrap:wrap}@container (max-width:500px){.tabs{overflow:auto!important}}.tabs{overflow:visible}';
    const rules = parseRules(css);
    assert.equal(resolve(f.card, nav, rules, 'flex-wrap', 900, 1280), 'nowrap');
    assert.equal(resolve(f.card, nav, rules, 'overflow-x', 900, 1280), 'visible');
    assert.equal(resolve(f.card, nav, rules, 'overflow-x', 480, 1280), 'auto');
    // The 5.4.5 rule, which made the bar scroll, is caught.
    const old = Array.from(f.root.querySelectorAll('style'), s => s.textContent).join('\n')
      .replace('.tabs {flex-wrap:wrap!important;overflow:visible!important;', '.tabs {flex-wrap:nowrap!important;overflow-x:auto!important;overflow-y:hidden!important;');
    assert.equal(resolve(f.card, nav, parseRules(old), 'flex-wrap', 1000, 1280), 'nowrap');
    assert.equal(resolve(f.card, nav, parseRules(old), 'overflow-x', 1000, 1280), 'auto');
  } finally { f.dom.window.close(); }
});

// --- Polish wording -----------------------------------------------------------
const ENGLISH_IN_POLISH = /filesystem|addon|picker|mount\s*point/i;
const POLISH = /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]|\\u0105|\\u0107|\\u0119|\\u0142|\\u0144|\\u00F3|\\u015B|\\u017A|\\u017C|\b(nie|dla|jest|się|oraz|albo|lub|tylko)\b/;

test('Polish card texts contain no English "filesystem" or similar words', () => {
  const offenders = [];
  SOURCE.split('\n').forEach((line, n) => {
    for (const m of line.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`([^`]*)`/g)) {
      const text = m[1] ?? m[2] ?? m[3];
      // A Polish string literal. Template literals are checked per _label(...) argument below.
      if (m[3] === undefined && POLISH.test(text) && ENGLISH_IN_POLISH.test(text)) offenders.push(`${n + 1}: ${text.slice(0, 120)}`);
    }
    for (const m of line.matchAll(/label\(\s*'(?:[^'\\]|\\.)*'\s*,\s*'((?:[^'\\]|\\.)*)'\s*\)/g))
      if (ENGLISH_IN_POLISH.test(m[1])) offenders.push(`${n + 1}: ${m[1].slice(0, 120)}`);
  });
  assert.deepEqual(offenders, []);
});

test('the rendered Polish card and its Polish texts never say "filesystem"', async () => {
  const f = setup('pl');
  try {
    const start = SOURCE.indexOf('const STORAGE_PRESENTATION_TEXT'), end = SOURCE.indexOf('// END STORAGE_PRESENTATION_TEXT');
    const dictionary = SOURCE.slice(start, end), pl = dictionary.slice(dictionary.indexOf('"pl": {'));
    assert.ok(start > 0 && end > start && pl.length > 1000, 'the Polish dictionary is found');
    assert.match(pl, /"resources": "Zasoby i katalogi"/);
    // Keys such as selectedFilesystem are identifiers; only the texts are checked.
    for (const [, text] of pl.matchAll(/"[\w]+": "((?:[^"\\]|\\.)*)"/g)) assert.doesNotMatch(text, ENGLISH_IN_POLISH, text);
    for (const tab of TABS) {
      f.card._activeTab = tab; f.card._lastHtml = ''; f.card._render(); f.card._doUpdateContent();
      await new Promise(r => setImmediate(r));
      assert.doesNotMatch(f.root.textContent, /filesystem/i, `pl ${tab}`);
    }
  } finally { f.dom.window.close(); }
});

test('Polish integration translations and README section contain no "filesystem"', () => {
  const pl = readFileSync(join(ROOT, 'custom_components/ha_storage_monitor/translations/pl.json'), 'utf8');
  const values = [];
  const walk = node => { if (typeof node === 'string') values.push(node); else if (node && typeof node === 'object') Object.values(node).forEach(walk); };
  walk(JSON.parse(pl));
  // {filesystem} is a placeholder Home Assistant fills with the mount name.
  for (const value of values) assert.doesNotMatch(value.replace(/\{filesystem\}/g, ''), ENGLISH_IN_POLISH, value);
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
  const start = readme.indexOf('### Kategorie, warianty i historia po polsku');
  assert.ok(start > 0);
  const section = readme.slice(start, readme.indexOf('\n## ', start));
  assert.doesNotMatch(section.replace(/`[^`]*`/g, ''), ENGLISH_IN_POLISH);
});
