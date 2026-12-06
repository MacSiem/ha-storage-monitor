"""Keep the standalone HACS card and integration-served card byte-identical.

The card bundle also carries the shared DB1 card layout module from
ha-tools-shared between HA_CARD_LAYOUT markers. --check verifies that copy and
the SHA256 on its provenance line against shared/ha-tools-card-layout.js.
"""
from pathlib import Path
import argparse
import hashlib
import json
import re

ROOT = Path(__file__).resolve().parents[1]


def check_card_layout(text):
    layout = (ROOT / "shared/ha-tools-card-layout.js").read_bytes()
    canonical = layout.decode("utf-8").split("// Node tests use the canonical factory;")[0].rstrip()
    start, end = "// HA_CARD_LAYOUT_START\n", "\n// HA_CARD_LAYOUT_END"
    if text.count(start) != 1 or text.count(end) != 1:
        raise SystemExit("Card bundle needs exactly one HA_CARD_LAYOUT block")
    if text.split(start)[1].split(end)[0] != canonical:
        raise SystemExit("Card layout block differs from shared/ha-tools-card-layout.js")
    recorded = re.search(r"^// Provenance: ha-tools-shared shared/ha-tools-card-layout\.js \S+ SHA256 ([0-9a-f]{64})\n// HA_CARD_LAYOUT_START$", text, re.M)
    if not recorded or recorded.group(1) != hashlib.sha256(layout).hexdigest():
        raise SystemExit("Card layout provenance hash does not match shared/ha-tools-card-layout.js")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    source = ROOT / "ha-storage-monitor.js"
    target = ROOT / "custom_components/ha_storage_monitor/www/ha-storage-monitor.js"
    version = json.loads((target.parent.parent / "manifest.json").read_text())["version"]
    data = source.read_bytes()
    text = data.decode("utf-8")
    if f"ha-storage-monitor v{version} " not in text or f"%c v{version} " not in text:
        raise SystemExit("Frontend version does not match the integration manifest")
    check_card_layout(text)
    if args.check:
        if not target.is_file() or target.read_bytes() != data:
            raise SystemExit("Integration frontend is missing or stale; run python3 .github/sync_frontend.py")
    else:
        target.write_bytes(data)
    print(f"Storage frontend {version}: {len(data)} bytes, parity OK")


if __name__ == "__main__":
    main()
