'use strict';
// The vendored card layout module is at least 1.0.4 (state tint, compact height).
// Byte parity with shared/ is checked by .github/sync_frontend.py --check.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const ROOT = join(__dirname, '..');

test('both card copies carry card layout 1.0.4 that matches its shared source', () => {
  for (const file of ['shared/ha-tools-card-layout.js', 'ha-storage-monitor.js', 'custom_components/ha_storage_monitor/www/ha-storage-monitor.js']) {
    const source = readFileSync(join(ROOT, file), 'utf8');
    const version = source.match(/const LAYOUT_VERSION = '(\d+)\.(\d+)\.(\d+)'/);
    assert.ok(version, `${file} names its layout version`);
    const [major, minor, patch] = version.slice(1).map(Number);
    assert.ok(major * 1e6 + minor * 1e3 + patch >= 1000004, `${file} has layout ${version.slice(1).join('.')}`);
  }
  execFileSync(process.env.PYTHON || 'python3', ['.github/sync_frontend.py', '--check'], { cwd: ROOT });
});
