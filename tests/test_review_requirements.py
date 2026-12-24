"""Regression checks for untrusted Home Assistant data rendered by the card."""

from __future__ import annotations

import unittest
import json
import subprocess
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
CARD_PATH = ROOT / "ha-storage-monitor.js"


class ReviewRequirementTests(unittest.TestCase):
    def test_sections_height_is_driven_by_the_dynamic_content(self) -> None:
        script = """
const {JSDOM}=require('jsdom');const fs=require('fs');
const d=new JSDOM('',{runScripts:'dangerously',url:'http://localhost/'});
d.window.console.info=()=>{};d.window.eval(fs.readFileSync('ha-storage-monitor.js','utf8'));
const c=d.window.document.createElement('ha-storage-monitor'),result={};
for(const variant of ['full','compact','tile']){c.setConfig({variant});result[variant]=c.getGridOptions();}
console.log(JSON.stringify(result));d.window.close();
"""
        options = json.loads(subprocess.check_output(["node", "-e", script], cwd=ROOT, text=True))
        # Full follows its dynamic content; compact uses rows "auto" from the
        # shared DB1 layout; tile can be a quarter-width card (min_columns 3).
        self.assertEqual(options["full"], {"columns": 12, "min_columns": 6})
        self.assertEqual(options["compact"], {"columns": 12, "rows": "auto", "min_rows": 2, "min_columns": 6})
        self.assertEqual(options["tile"], {"columns": 6, "rows": 1, "min_columns": 3, "min_rows": 1, "max_rows": 2})

    def test_narrow_sections_use_the_card_width_and_never_overflow(self) -> None:
        """HA Sections can be narrow while the browser viewport stays wide."""
        source = CARD_PATH.read_text(encoding="utf-8")

        for required in (
            "container-type: inline-size",
            "@container (max-width: 420px)",
            ".gauge-info { flex: 1; min-width: 0; width: 100%; }",
            "overflow-wrap: anywhere",
        ):
            with self.subTest(required=required):
                self.assertIn(required, source)

    def test_public_screenshot_fixture_has_no_owner_identifier(self) -> None:
        harness = (ROOT / "docs/screenshots/marketing/harness.html").read_text(encoding="utf-8")
        self.assertNotIn("Mac" + "iej", harness)

    def test_runtime_values_are_escaped_at_every_reviewed_html_sink(self) -> None:
        """Reject raw HA/runtime data before it reaches an HTML template."""
        source = CARD_PATH.read_text(encoding="utf-8")

        for expression in (
            "_esc(d.hostname) : this._na()}",
            "${_esc(d.osVersion)}",
            'title="${_esc(c.name)}: ${this._categorySize(c.size)}"',
            "_esc(String(c.name ?? '').split(' ')[0])",
            "${_esc(c.name)}",
            "${_esc(i.title || i.domain)}",
            "${_esc(i.domain)}",
            "${_esc(this._rawState(i.state))}",
            "${_esc(i.source || this._na('short'))}",
            "${_esc(b.type || this._na('short'))}",
            "${_esc(s.desc)}",
            'title="' + "' + _esc(item.name) + '" + '">' + "' + _esc(item.name) + '" + "</div>'",
        ):
            with self.subTest(expression=expression):
                self.assertIn(expression, source)

    def test_document_wide_cross_card_injector_is_absent(self) -> None:
        """The card must never scan or mutate unrelated frontend shadow roots."""
        source = CARD_PATH.read_text(encoding="utf-8")

        for forbidden in (
            "SPLIT_TAGS",
            "deepFindAll",
            "injectInto",
            "injectAll",
            "__haToolsSplitDonateInjector",
            "window._haToolsEsc",
            "observe(document.body",
            "querySelectorAll('*')",
        ):
            with self.subTest(forbidden=forbidden):
                self.assertNotIn(forbidden, source)

        # The support link is an administrator item: active administrators only (5.4.1).
        self.assertIn("const admin = this._isAdmin();", source)
        self.assertIn("${admin && this._config?.show_support !== false", source)
        self.assertIn("this.shadowRoot.querySelector('.support-dismiss')", source)
        self.assertIn("const _esc = ((s) => String(s == null ? '' : s)", source)
        self.assertNotIn("typeof s === 'string' ? s.replace", source)

    def test_missing_measurements_are_not_replaced_with_fake_values(self) -> None:
        source = CARD_PATH.read_text(encoding="utf-8")

        for forbidden in (
            "|| 32",
            "|| 10",
            "let sizeMB = 0.5",
            "Math.min(systemMB * 0.2, 2048)",
        ):
            with self.subTest(forbidden=forbidden):
                self.assertNotIn(forbidden, source)

        self.assertIn("localStorage.getItem('ha-storage-monitor-settings')", source)
        self.assertIn("localStorage.setItem('ha-storage-monitor-settings'", source)

    def test_the_setup_form_does_not_speak_about_a_place_that_is_already_measured(self) -> None:
        folder = ROOT / "custom_components" / "ha_storage_monitor"
        for name in ("strings.json", "translations/en.json", "translations/pl.json"):
            with self.subTest(file=name):
                texts = json.loads((folder / name).read_text(encoding="utf-8"))
                first, full = (texts[part]["error"]["nothing_selected"] for part in ("config", "options"))
                self.assertEqual(first.count("."), 1)
                self.assertTrue(full.startswith(first + " "), full)


if __name__ == "__main__":
    unittest.main()
