'use strict';
// 5.4.7: status text, links and button labels are readable (WCAG AA, 4.5:1) on
// the card and on their own tint, in the light and in the dark theme.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'ha-storage-monitor.js'), 'utf8');
const hex = v => [1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16));
const lum = c => c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; })
  .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const over = (tint, alpha, back) => tint.map((v, i) => v * alpha + back[i] * (1 - alpha));
const KINDS = ['success', 'warning', 'error'];
const tokens = kind => [...source.matchAll(new RegExp(`--${kind}-text: ([^;]+);`, 'g'))].map(m => m[1]);
const fills = kind => [...source.matchAll(new RegExp(`--bento-${kind}: +(#[0-9a-fA-F]{6});`, 'g'))].map(m => m[1]);

test('text colours have at least 4.5:1 on the light card and on a 10% tint', () => {
  for (const kind of KINDS) {
    const [light] = tokens(kind);
    assert.match(light || '', /^#[0-9a-f]{6}$/, `${kind} has its own text colour`);
    for (const back of ['#ffffff', '#fafafa'].map(hex)) {
      for (const on of [back, over(hex(fills(kind)[0]), 0.1, back)]) {
        assert.ok(ratio(hex(light), on) >= 4.5, `${kind}: ${ratio(hex(light), on).toFixed(2)}`);
      }
    }
  }
});

test('the dark theme has its own text colours with at least 4.5:1', () => {
  for (const kind of KINDS) {
    const dark = tokens(kind)[1];
    assert.ok(dark, `${kind} has a dark text colour`);
    const color = hex(dark.startsWith('#') ? dark : fills(kind)[1]);
    const back = hex('#1c1c1c');
    for (const on of [back, over(color, 0.15, back)]) assert.ok(ratio(color, on) >= 4.5, `${kind}: ${ratio(color, on).toFixed(2)}`);
  }
});

const mix = (a, share, b) => over(a, share, b);
test('text in the theme colour is mixed with the text colour until it is readable', () => {
  const share = Number(source.match(/--primary-text: color-mix\(in srgb, var\(--primary-color, #2563eb\) (\d+)%/)[1]) / 100;
  for (const [primary, text, back] of [['#009ac7', '#141414', '#eaf2fe'], ['#03a9f4', '#212121', '#eaf2fe'], ['#009ac7', '#e1e1e1', '#1c1c1c']]) {
    const color = mix(hex(primary), share, hex(text));
    assert.ok(ratio(color, hex(back)) >= 4.5, `${primary} on ${back}: ${ratio(color, hex(back)).toFixed(2)}`);
  }
  assert.match(source, /button\[aria-selected=true\] \{color:var\(--primary-text\)/);
});

test('states, ranking numbers and category labels use the readable text colours', () => {
  assert.doesNotMatch(source, /color:\$\{[ai]\.state [^}]*#[0-9a-f]{6}/);
  assert.match(source, /rankColor = idx === 0 \? 'var\(--error-text\)' : idx < 3 \? 'var\(--warning-text\)' : 'var\(--primary-text\)'/);
  assert.match(source, /item\.category === 'Add-on' \? 'var\(--success-text\)' : 'var\(--warning-text\)'/);
  for (const text of ['#141414', '#e1e1e1']) {
    const color = mix(hex('#9c27b0'), 0.55, hex(text));
    const back = over(hex('#9c27b0'), 0.1, hex(text === '#141414' ? '#ffffff' : '#1c1c1c'));
    assert.ok(ratio(color, back) >= 4.5, `Backup label: ${ratio(color, back).toFixed(2)}`);
  }
});

test('category names inside the chart are readable on every category colour', () => {
  assert.match(source, /c\.color === '#9c27b0' \? '' : 'color:#000;text-shadow:none'/);
  const colors = [...source.matchAll(/name: '[^']+',(?: size: \w+,)? color: '(#[0-9a-f]{6})'/g)].map(m => m[1]);
  assert.ok(colors.length >= 5);
  for (const color of colors) assert.ok(ratio(hex(color === '#9c27b0' ? '#ffffff' : '#000000'), hex(color)) >= 4.5, color);
});

test('the "Add to dashboard" dialog has a readable link and Add button', () => {
  const blend = 'color-mix\\(in srgb,var\\(--primary-color,#1565c0\\) 60%,var\\(--primary-text-color,#202124\\)\\)';
  assert.match(source, new RegExp(`\\[data-add\\]\\{background:${blend};color:var\\(--card-background-color,#fff\\)\\}`));
  assert.match(source, new RegExp(`\\[data-ha-tools-placement\\] a\\{[^}]*color:${blend}\\}`));
  for (const [text, card] of [['#141414', '#ffffff'], ['#212121', '#ffffff'], ['#e1e1e1', '#1c1c1c']]) {
    for (const primary of ['#009ac7', '#03a9f4', '#1565c0']) {
      const color = over(hex(primary), 0.6, hex(text));
      assert.ok(ratio(color, hex(card)) >= 4.5, `${primary} on ${card}: ${ratio(color, hex(card)).toFixed(2)}`);
    }
  }
});
