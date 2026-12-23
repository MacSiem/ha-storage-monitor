"""Real Home Assistant test harness (pytest-homeassistant-custom-component).

Run: python -m pytest  (all Python tests) or python -m pytest tests/ha_runtime, with
pytest-homeassistant-custom-component installed; it registers its fixtures itself.
The Linux mount namespace and statvfs are replaced by fixtures so the tests run
on any OS; the filesystem module has its own unit tests.
"""
from pathlib import Path
import sys

import pytest

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(enable_custom_integrations):
    yield
