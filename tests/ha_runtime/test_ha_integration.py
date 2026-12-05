"""Storage Monitor inside a real Home Assistant core: setup, entities, frontend, access."""
from __future__ import annotations

import json
import os
from pathlib import Path
import threading
from unittest.mock import patch

import pytest

from homeassistant.components import frontend
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr, entity_registry as er, issue_registry as ir
from homeassistant.setup import async_setup_component

from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.ha_storage_monitor import coordinator as coordinator_module
from custom_components.ha_storage_monitor.const import CARD_URL, DOMAIN, PANEL_PATH

MOUNTS = {
    "/": {"mountpoint": "/", "root": "/", "major_minor": "0:40", "fstype": "overlay", "device": "overlay"},
    "/config": {"mountpoint": "/config", "root": "/supervisor/homeassistant", "major_minor": "8:8",
                "fstype": "ext4", "device": "/dev/sda8"},
    "/media": {"mountpoint": "/media", "root": "/supervisor/media", "major_minor": "8:8",
               "fstype": "ext4", "device": "/dev/sda8"},
}
HACS_RESOURCE = "/hacsfiles/ha-storage-monitor/ha-storage-monitor.js?hacstag=4220"


class FakeDisk:
    """Executor-side stand-in for the Linux mount namespace and statvfs."""

    def __init__(self):
        self.threads = []

    def inventory(self):
        self.threads.append(threading.current_thread())
        return [{**item, "scope": "ha_process_filesystem", "identity_quality": "process_mount_namespace",
                 "total_bytes": 100 * 10**9} for item in sorted(MOUNTS.values(), key=lambda m: m["mountpoint"])]

    def sample(self, binding):
        self.threads.append(threading.current_thread())
        import time
        return {"timestamp": time.time(), "identity": "id-" + binding["mountpoint"],
                "total_bytes": 100 * 10**9, "used_bytes": 40 * 10**9, "free_bytes": 55 * 10**9,
                "reserved_bytes": 5 * 10**9, "free_semantics": "available_to_process",
                "scope": "ha_process_filesystem"}


@pytest.fixture
def disk(hass: HomeAssistant, tmp_path: Path):
    """Patch filesystem reads and give the verified Store a real file on disk."""
    hass.config.config_dir = str(tmp_path)
    fake = FakeDisk()

    async def physical_save(self, payload):
        # pytest-homeassistant mocks Store writes in memory; the integration reads
        # its file back, so write the same HA Store envelope to the real path.
        envelope = {"version": 1, "minor_version": 1, "key": self._store.key, "data": payload}

        def write():
            os.makedirs(os.path.dirname(self._store.path), exist_ok=True)
            Path(self._store.path).write_text(json.dumps(envelope), encoding="utf-8")

        await self.hass.async_add_executor_job(write)

    with patch("custom_components.ha_storage_monitor.config_flow.enumerate_sources", fake.inventory), \
         patch("custom_components.ha_storage_monitor.websocket_api.enumerate_sources", fake.inventory), \
         patch.object(coordinator_module, "sample_source", fake.sample), \
         patch.object(coordinator_module.StorageCoordinator, "_async_save", physical_save):
        yield fake


async def _create_entry(hass, **user_input):
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"})
    assert result["type"] == "form"
    result = await hass.config_entries.flow.async_configure(result["flow_id"], user_input)
    assert result["type"] == "create_entry", result
    await hass.async_block_till_done()
    return result["result"]


def _extra_modules(hass):
    urls = hass.data.get(frontend.DATA_EXTRA_MODULE_URL)
    return [url for url in (getattr(urls, "urls", urls) or ()) if "ha-storage-monitor" in url]


async def test_setup_needs_no_input_and_selects_the_config_filesystem(hass, disk):
    """Submitting the form unchanged must create a working entry, not an error."""
    hass.config.config_dir = "/config"
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"})
    assert result["type"] == "form"
    with patch("custom_components.ha_storage_monitor.async_setup_entry", return_value=True):
        result = await hass.config_entries.flow.async_configure(result["flow_id"], {})
    assert result["type"] == "create_entry", result.get("errors")
    assert [b["mountpoint"] for b in result["data"]["bindings"]] == ["/config"]
    assert result["data"]["show_panel"] is True and result["data"]["native_forecast"] is False


async def test_setup_registers_card_and_panel_and_unload_removes_only_them(hass, disk):
    assert await async_setup_component(hass, "lovelace", {})
    entry = await _create_entry(hass, mountpoints=["/config"])
    assert entry.state is ConfigEntryState.LOADED
    modules = _extra_modules(hass)
    assert len(modules) == 1 and modules[0].startswith(CARD_URL)
    assert PANEL_PATH in hass.data[frontend.DATA_PANELS]
    assert hass.data[frontend.DATA_PANELS][PANEL_PATH].require_admin is True
    issues = ir.async_get(hass)
    assert issues.async_get_issue(DOMAIN, "legacy_card_resource") is None
    assert issues.async_get_issue(DOMAIN, "manual_card_resource") is None
    # Filesystem reads happened in the executor, never on the event loop thread.
    assert disk.threads and all(t is not threading.main_thread() for t in disk.threads)
    assert await hass.config_entries.async_unload(entry.entry_id)
    await hass.async_block_till_done()
    assert _extra_modules(hass) == []
    assert PANEL_PATH not in hass.data[frontend.DATA_PANELS]


async def test_existing_dashboard_card_resource_is_kept_and_not_duplicated(hass, disk, hass_storage):
    hass_storage["lovelace_resources"] = {"version": 1, "minor_version": 1, "key": "lovelace_resources",
                                          "data": {"items": [{"id": "hacs", "type": "module", "url": HACS_RESOURCE}]}}
    assert await async_setup_component(hass, "lovelace", {})
    entry = await _create_entry(hass, mountpoints=["/config"])
    assert entry.state is ConfigEntryState.LOADED
    assert _extra_modules(hass) == [], "Second copy of the card would be loaded"
    issue = ir.async_get(hass).async_get_issue(DOMAIN, "legacy_card_resource")
    assert issue is not None and issue.is_fixable
    assert await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()
    items = hass.data["lovelace"].resources.async_items()
    assert [item["url"] for item in items] == [HACS_RESOURCE], "Foreign resource must stay untouched"
    assert ir.async_get(hass).async_get_issue(DOMAIN, "legacy_card_resource") is None


async def test_yaml_resources_without_the_card_raise_a_repair_instead_of_failing_silently(hass, disk):
    assert await async_setup_component(hass, "lovelace", {"lovelace": {"resource_mode": "yaml", "resources": []}})
    entry = await _create_entry(hass, mountpoints=["/config"])
    assert entry.state is ConfigEntryState.LOADED
    assert _extra_modules(hass) == []
    issue = ir.async_get(hass).async_get_issue(DOMAIN, "manual_card_resource")
    assert issue is not None and not issue.is_fixable
    assert issue.translation_placeholders == {"url": CARD_URL}
    assert await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()
    assert ir.async_get(hass).async_get_issue(DOMAIN, "manual_card_resource") is None


async def test_yaml_resource_with_the_integration_card_raises_no_repair(hass, disk):
    assert await async_setup_component(hass, "lovelace", {"lovelace": {
        "resource_mode": "yaml", "resources": [{"url": CARD_URL, "type": "module"}]}})
    entry = await _create_entry(hass, mountpoints=["/config"])
    assert entry.state is ConfigEntryState.LOADED
    assert _extra_modules(hass) == []
    assert ir.async_get(hass).async_get_issue(DOMAIN, "manual_card_resource") is None


async def test_forecast_sensor_is_translated_and_belongs_to_a_service_device(hass, disk):
    assert await async_setup_component(hass, "lovelace", {})
    entry = await _create_entry(hass, mountpoints=["/config"], native_forecast=True)
    entities = er.async_entries_for_config_entry(er.async_get(hass), entry.entry_id)
    assert len(entities) == 1
    entity = entities[0]
    assert entity.translation_key == "full_in_days"
    assert entity.unique_id.endswith("_full_in_days")
    state = hass.states.get(entity.entity_id)
    assert state is not None and state.name == "Storage Monitor /config days until full"
    assert entity.entity_id == "sensor.storage_monitor_config_full_in_days"
    device = dr.async_get(hass).async_get(entity.device_id)
    assert device.entry_type is dr.DeviceEntryType.SERVICE and device.name == "Storage Monitor"
    assert device.sw_version == "5.3.0"
    assert await hass.config_entries.async_unload(entry.entry_id)


async def test_forecast_entity_id_does_not_depend_on_language(hass, disk):
    hass.config.language = "pl"
    assert await async_setup_component(hass, "lovelace", {})
    entry = await _create_entry(hass, mountpoints=["/config"], native_forecast=True)
    entities = er.async_entries_for_config_entry(er.async_get(hass), entry.entry_id)
    assert [item.entity_id for item in entities] == ["sensor.storage_monitor_config_full_in_days"]
    assert await hass.config_entries.async_unload(entry.entry_id)


async def test_storage_api_is_administrator_only(hass, disk, hass_ws_client, hass_read_only_access_token):
    assert await async_setup_component(hass, "lovelace", {})
    entry = await _create_entry(hass, mountpoints=["/config"])
    admin = await hass_ws_client(hass)
    await admin.send_json({"id": 1, "type": f"{DOMAIN}/status"})
    reply = await admin.receive_json()
    assert reply["success"], reply
    assert reply["result"]["entry_id"] == entry.entry_id
    assert [s["source"]["label"] for s in reply["result"]["sources"]] == ["/config"]
    assert reply["result"]["sources"][0]["current"]["used_bytes"] == 40 * 10**9
    user = await hass_ws_client(hass, hass_read_only_access_token)
    for index, kind in enumerate(("status", "sources"), start=1):
        await user.send_json({"id": index, "type": f"{DOMAIN}/{kind}"})
        reply = await user.receive_json()
        assert reply["success"] is False and reply["error"]["code"] == "unauthorized"


async def test_sampling_interval_is_thirty_minutes(hass, disk):
    assert coordinator_module.timedelta(minutes=30).total_seconds() == 1800
    from custom_components.ha_storage_monitor.runtime import SAMPLE_SECONDS
    assert SAMPLE_SECONDS == 1800
