"""Storage Monitor inside a real Home Assistant core: setup, entities, card source, access."""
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
from homeassistant.util import dt as dt_util

from pytest_homeassistant_custom_component.common import MockConfigEntry, async_fire_time_changed

from custom_components.ha_storage_monitor import coordinator as coordinator_module
from custom_components.ha_storage_monitor import frontend as storage_frontend
from custom_components.ha_storage_monitor.const import CARD_URL, DOMAIN, PANEL_PATH, VERSION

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
        self.samples = 0
        self.used_bytes = 40 * 10**9

    def inventory(self):
        self.threads.append(threading.current_thread())
        return [{**item, "scope": "ha_process_filesystem", "identity_quality": "process_mount_namespace",
                 "total_bytes": 100 * 10**9} for item in sorted(MOUNTS.values(), key=lambda m: m["mountpoint"])]

    def sample(self, binding):
        self.threads.append(threading.current_thread())
        self.samples += 1
        import time
        return {"timestamp": time.time(), "identity": "id-" + binding["mountpoint"],
                "total_bytes": 100 * 10**9, "used_bytes": self.used_bytes,
                "free_bytes": 95 * 10**9 - self.used_bytes,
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
    """5.4.5: a storage-mode dashboard gets exactly one resource, not a transient module."""
    assert await async_setup_component(hass, "lovelace", {})
    entry = await _create_entry(hass, mountpoints=["/config"])
    assert entry.state is ConfigEntryState.LOADED
    assert _resource_urls(hass) == [CARD_URL]
    assert _extra_modules(hass) == []
    assert PANEL_PATH in hass.data[frontend.DATA_PANELS]
    assert hass.data[frontend.DATA_PANELS][PANEL_PATH].require_admin is True
    assert hass.data[frontend.DATA_PANELS][PANEL_PATH].config["card_url"] == CARD_URL
    assert _issues(hass) == []
    # Filesystem reads happened in the executor, never on the event loop thread.
    assert disk.threads and all(t is not threading.main_thread() for t in disk.threads)
    assert await hass.config_entries.async_unload(entry.entry_id)
    await hass.async_block_till_done()
    assert _extra_modules(hass) == []
    assert PANEL_PATH not in hass.data[frontend.DATA_PANELS]
    # Unloading also happens on every restart: the resource stays.
    assert _resource_urls(hass) == [CARD_URL]
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    assert _resource_urls(hass) == [CARD_URL], "No duplicate after a reload"


def _resource_urls(hass):
    return [item["url"] for item in hass.data["lovelace"].resources.async_items()]


def _resource_items(hass):
    return [(item["id"], item["url"]) for item in hass.data["lovelace"].resources.async_items()]


def _issues(hass):
    return [issue_id for (domain, issue_id) in ir.async_get(hass).issues if domain == DOMAIN]


def _plugin(hass, version):
    """Write or remove the Dashboard (HACS plugin) download, as HACS does."""
    path = Path(hass.config.path("www", "community", "ha-storage-monitor", "ha-storage-monitor.js"))
    if version is None:
        path.unlink(missing_ok=True)
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(f"/* HA Tools split — ha-storage-monitor v{version} (2026-12-07) — single-tool standalone repo */\n")


def _shift(delta):
    major, minor, patch_ = (int(part) for part in VERSION.split("."))
    return f"{major}.{minor}.{patch_ + delta}"


def _storage(hass_storage, *items):
    hass_storage["lovelace_resources"] = {"version": 1, "minor_version": 1, "key": "lovelace_resources",
                                          "data": {"items": [{"id": item_id, "type": "module", "url": url}
                                                             for item_id, url in items]}}


@pytest.fixture
def fast_reconcile():
    with patch.object(storage_frontend, "RECONCILE_DELAY", 0):
        yield


async def _settle(hass):
    # The reconcile runs as a background task after the change notification.
    for _ in range(3):
        await hass.async_block_till_done(wait_background_tasks=True)


async def test_dashboard_resource_of_the_same_version_is_switched_in_place_without_repair(hass, disk, hass_storage):
    """T3: plugin and integration of one version: one resource, the integration's, same ID."""
    _plugin(hass, VERSION)
    _storage(hass_storage, ("hacs", HACS_RESOURCE), ("other", "/hacsfiles/other/other.js"))
    assert await async_setup_component(hass, "lovelace", {})
    assert await async_setup_component(hass, "repairs", {})
    entry = await _create_entry(hass, mountpoints=["/config"])
    assert entry.state is ConfigEntryState.LOADED
    assert _resource_items(hass) == [("hacs", CARD_URL), ("other", "/hacsfiles/other/other.js")]
    assert _extra_modules(hass) == [] and _issues(hass) == []
    # T6: removing the integration hands the same resource back to the Dashboard download.
    assert await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()
    assert _resource_items(hass) == [("hacs", f"/local/community/ha-storage-monitor/ha-storage-monitor.js?v={VERSION}"),
                                     ("other", "/hacsfiles/other/other.js")]
    assert _issues(hass) == []


async def test_newer_dashboard_download_keeps_its_resource(hass, disk, hass_storage):
    """T3a: the newer copy wins; the HACS resource stays as HACS set it."""
    _plugin(hass, _shift(1))
    _storage(hass_storage, ("own", CARD_URL), ("hacs", HACS_RESOURCE))
    assert await async_setup_component(hass, "lovelace", {})
    entry = await _create_entry(hass, mountpoints=["/config"])
    assert _resource_items(hass) == [("hacs", HACS_RESOURCE)]
    assert _extra_modules(hass) == [] and _issues(hass) == []
    assert hass.data[frontend.DATA_PANELS][PANEL_PATH].config["card_url"] == HACS_RESOURCE
    # Removing the integration leaves the Dashboard resource alone.
    assert await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()
    assert _resource_items(hass) == [("hacs", HACS_RESOURCE)]


async def test_resource_changes_are_followed_without_restart(hass, disk, hass_storage, fast_reconcile):
    """T4/T5/T5a in a real core: the resource collection listener keeps one source."""
    _plugin(hass, VERSION)
    _storage(hass_storage, ("hacs", HACS_RESOURCE))
    assert await async_setup_component(hass, "lovelace", {})
    entry = await _create_entry(hass, mountpoints=["/config"])
    resources = hass.data["lovelace"].resources
    assert _resource_items(hass) == [("hacs", CARD_URL)]
    # Re-download of the same version: HACS adds its resource again.
    await resources.async_create_item({"res_type": "module", "url": HACS_RESOURCE})
    await _settle(hass)
    assert _resource_items(hass) == [("hacs", CARD_URL)]
    # Update to a newer version: new file, then HACS adds its resource.
    _plugin(hass, _shift(2))
    await resources.async_create_item({"res_type": "module", "url": HACS_RESOURCE + "2"})
    await _settle(hass)
    assert _resource_urls(hass) == [HACS_RESOURCE + "2"]
    # Remove in HACS: files first, then its resource. The integration's comes back at once.
    _plugin(hass, None)
    await resources.async_delete_item(resources.async_items()[0]["id"])
    await _settle(hass)
    assert _resource_urls(hass) == [CARD_URL]
    assert _issues(hass) == [] and _extra_modules(hass) == []
    # After unload nothing follows any more.
    assert await hass.config_entries.async_unload(entry.entry_id)
    await resources.async_create_item({"res_type": "module", "url": HACS_RESOURCE})
    await _settle(hass)
    assert _resource_urls(hass) == [CARD_URL, HACS_RESOURCE]


async def test_retired_repairs_of_5_4_are_removed_on_update(hass, disk, hass_storage):
    """T10: the resource was switched by the 5.4.4 repair, its issues are still registered."""
    _plugin(hass, VERSION)
    _storage(hass_storage, ("hacs", CARD_URL.split("?", 1)[0] + "?v=5.4.4"))
    for issue_id, fixable in (("legacy_card_resource", True), ("manual_card_resource", False)):
        ir.async_create_issue(hass, DOMAIN, issue_id, is_fixable=fixable, severity=ir.IssueSeverity.WARNING,
                              translation_key=issue_id)
    assert len(_issues(hass)) == 2
    assert await async_setup_component(hass, "lovelace", {})
    await _create_entry(hass, mountpoints=["/config"])
    assert _issues(hass) == []
    assert _resource_items(hass) == [("hacs", CARD_URL)]


async def test_disabling_the_integration_hands_the_card_back(hass, disk, hass_storage):
    _plugin(hass, VERSION)
    _storage(hass_storage, ("hacs", HACS_RESOURCE))
    assert await async_setup_component(hass, "lovelace", {})
    entry = await _create_entry(hass, mountpoints=["/config"])
    assert _resource_items(hass) == [("hacs", CARD_URL)]
    from homeassistant.config_entries import ConfigEntryDisabler
    assert await hass.config_entries.async_set_disabled_by(entry.entry_id, ConfigEntryDisabler.USER)
    await hass.async_block_till_done()
    assert _resource_items(hass) == [("hacs", f"/local/community/ha-storage-monitor/ha-storage-monitor.js?v={VERSION}")]
    assert await hass.config_entries.async_set_disabled_by(entry.entry_id, None)
    await hass.async_block_till_done()
    assert _resource_items(hass) == [("hacs", CARD_URL)]


async def test_removing_the_integration_without_the_download_removes_its_resource(hass, disk, hass_storage):
    _storage(hass_storage, ("other", "/hacsfiles/other/other.js"), ("manual", "/local/ha-storage-monitor.js"))
    assert await async_setup_component(hass, "lovelace", {})
    entry = await _create_entry(hass, mountpoints=["/config"])
    assert _resource_urls(hass) == ["/hacsfiles/other/other.js", "/local/ha-storage-monitor.js"], \
        "A copy at another path is the administrator's; nothing is added next to it"
    assert _extra_modules(hass) == [] and _issues(hass) == []
    await hass.data["lovelace"].resources.async_delete_item("manual")
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    assert _resource_urls(hass) == ["/hacsfiles/other/other.js", CARD_URL]
    assert await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()
    assert _resource_urls(hass) == ["/hacsfiles/other/other.js"]


def _yaml_mode_key() -> str:
    """HA 2026.x splits resource_mode from mode; 2025.2 only has mode."""
    try:
        from homeassistant.components.lovelace import const as lovelace_const
    except ImportError:  # pragma: no cover
        return "mode"
    return "resource_mode" if hasattr(lovelace_const, "CONF_RESOURCE_MODE") else "mode"


YAML_MODE_KEY = _yaml_mode_key()

async def test_yaml_resources_without_the_card_get_the_module_and_no_repair(hass, disk):
    """T7a: YAML is never edited; the integration adds its module and raises nothing."""
    assert await async_setup_component(hass, "lovelace", {"lovelace": {YAML_MODE_KEY: "yaml", "resources": []}})
    entry = await _create_entry(hass, mountpoints=["/config"])
    assert entry.state is ConfigEntryState.LOADED
    modules = _extra_modules(hass)
    assert len(modules) == 1 and modules[0].startswith(CARD_URL)
    assert hass.data[frontend.DATA_PANELS][PANEL_PATH].config["card_url"] == modules[0]
    assert _issues(hass) == []
    assert await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()
    assert _extra_modules(hass) == [] and _issues(hass) == []


async def test_yaml_resource_with_the_integration_card_adds_nothing(hass, disk):
    assert await async_setup_component(hass, "lovelace", {"lovelace": {
        YAML_MODE_KEY: "yaml", "resources": [{"url": CARD_URL, "type": "module"}]}})
    entry = await _create_entry(hass, mountpoints=["/config"])
    assert entry.state is ConfigEntryState.LOADED
    assert _extra_modules(hass) == [] and _issues(hass) == []


async def test_yaml_dashboard_download_is_followed_on_disk(hass, disk, fast_reconcile):
    """T7: YAML lists the Dashboard download; removing it brings the module without a restart."""
    _plugin(hass, VERSION)
    assert await async_setup_component(hass, "lovelace", {"lovelace": {
        YAML_MODE_KEY: "yaml", "resources": [{"url": HACS_RESOURCE, "type": "module"}]}})
    await _create_entry(hass, mountpoints=["/config"])
    assert _extra_modules(hass) == [] and _issues(hass) == []
    _plugin(hass, None)
    async_fire_time_changed(hass, dt_util.utcnow() + storage_frontend.YAML_RECHECK_INTERVAL)
    await _settle(hass)
    assert len(_extra_modules(hass)) == 1
    _plugin(hass, VERSION)
    async_fire_time_changed(hass, dt_util.utcnow() + 2 * storage_frontend.YAML_RECHECK_INTERVAL)
    await _settle(hass)
    assert _extra_modules(hass) == []
    assert [item["url"] for item in hass.data["lovelace"].resources.async_items()] == [HACS_RESOURCE]


async def test_forecast_sensor_is_translated_and_belongs_to_a_service_device(hass, disk):
    assert await async_setup_component(hass, "lovelace", {})
    entry = await _create_entry(hass, mountpoints=["/config"], native_forecast=True)
    entities = er.async_entries_for_config_entry(er.async_get(hass), entry.entry_id)
    forecast = [item for item in entities if item.translation_key == "full_in_days"]
    assert len(forecast) == 1
    entity = forecast[0]
    assert entity.translation_key == "full_in_days"
    assert entity.unique_id.endswith("_full_in_days")
    state = hass.states.get(entity.entity_id)
    assert state is not None and state.name == "Storage Monitor /config days until full"
    assert entity.entity_id == "sensor.storage_monitor_config_full_in_days"
    device = dr.async_get(hass).async_get(entity.device_id)
    assert device.entry_type is dr.DeviceEntryType.SERVICE and device.name == "Storage Monitor"
    assert device.sw_version == VERSION
    assert await hass.config_entries.async_unload(entry.entry_id)


async def test_forecast_entity_id_does_not_depend_on_language(hass, disk):
    hass.config.language = "pl"
    assert await async_setup_component(hass, "lovelace", {})
    entry = await _create_entry(hass, mountpoints=["/config"], native_forecast=True)
    entities = er.async_entries_for_config_entry(er.async_get(hass), entry.entry_id)
    assert sorted(item.entity_id for item in entities) == [
        "binary_sensor.storage_monitor_problem", "button.storage_monitor_refresh",
        "sensor.storage_monitor_config_full_in_days", "sensor.storage_monitor_config_used_percent",
        "sensor.storage_monitor_database_size", "sensor.storage_monitor_last_backup"]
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


# ---- 5.4 entities, refresh action and Recorder database size -------------

def _no_paths(value):
    """Attributes and responses carry codes and numbers, never paths or file names."""
    text = json.dumps(value, default=str)
    return "/config" not in text and ".db" not in text and "home-assistant_v2" not in text


async def test_entities_have_stable_ids_categories_and_no_paths(hass, disk):
    assert await async_setup_component(hass, "lovelace", {})
    entry = await _create_entry(hass, mountpoints=["/config"])
    registry = er.async_get(hass)
    entities = {item.entity_id: item for item in er.async_entries_for_config_entry(registry, entry.entry_id)}
    assert sorted(entities) == [
        "binary_sensor.storage_monitor_problem", "button.storage_monitor_refresh",
        "sensor.storage_monitor_config_used_percent", "sensor.storage_monitor_database_size",
        "sensor.storage_monitor_last_backup"]
    used = entities["sensor.storage_monitor_config_used_percent"]
    assert used.unique_id.endswith("_used_percent") and used.translation_key == "used_percent"
    assert used.entity_category is None
    for key in ("problem", "refresh", "database_size", "last_backup"):
        item = next(e for e in entities.values() if e.translation_key == key)
        assert item.unique_id == f"{entry.entry_id}_{key}"
    assert entities["sensor.storage_monitor_database_size"].entity_category is er.EntityCategory.DIAGNOSTIC
    assert entities["button.storage_monitor_refresh"].entity_category is er.EntityCategory.DIAGNOSTIC
    state = hass.states.get("sensor.storage_monitor_config_used_percent")
    assert float(state.state) == 40.0
    assert state.attributes["unit_of_measurement"] == "%" and state.attributes["state_class"] == "measurement"
    assert state.name == "Storage Monitor /config used"
    problem = hass.states.get("binary_sensor.storage_monitor_problem")
    assert problem.state == "off" and problem.attributes["device_class"] == "problem"
    assert problem.attributes["reasons"] == []
    database = hass.states.get("sensor.storage_monitor_database_size")
    assert database.state == "unknown" and database.attributes["reason"] == "recorder_not_loaded"
    assert database.attributes["device_class"] == "data_size" and database.attributes["state_class"] == "measurement"
    assert hass.states.get("sensor.storage_monitor_last_backup").state == "unavailable"
    for entity_id in entities:
        # The friendly name keeps the 5.3 per-filesystem label; attributes never carry it.
        attributes = {k: v for k, v in hass.states.get(entity_id).attributes.items() if k != "friendly_name"}
        assert _no_paths(attributes), entity_id
    assert await hass.config_entries.async_unload(entry.entry_id)


async def test_problem_sensor_turns_on_at_the_card_error_level(hass, disk):
    disk.used_bytes = 91 * 10**9
    assert await async_setup_component(hass, "lovelace", {})
    entry = await _create_entry(hass, mountpoints=["/config"])
    problem = hass.states.get("binary_sensor.storage_monitor_problem")
    assert problem.state == "on" and problem.attributes["reasons"] == ["disk_critical"]
    assert await hass.config_entries.async_unload(entry.entry_id)


async def test_refresh_action_is_admin_only_and_keeps_the_sample_interval(hass, disk, hass_admin_user, hass_read_only_user):
    from homeassistant.core import Context
    from homeassistant.exceptions import Unauthorized
    assert await async_setup_component(hass, "lovelace", {})
    entry = await _create_entry(hass, mountpoints=["/config"])
    assert hass.services.has_service(DOMAIN, "refresh")
    samples = disk.samples
    response = await hass.services.async_call(DOMAIN, "refresh", {}, blocking=True, return_response=True,
                                              context=Context(user_id=hass_admin_user.id))
    assert disk.samples == samples, "a source sampled less than 30 minutes ago is not sampled again"
    [result] = response["entries"]
    assert result["entry_id"] == entry.entry_id
    assert result["sources"][0]["used_percent"] == 40.0 and result["sources"][0]["error"] is None
    assert set(result["database"]) == {"bytes", "engine", "reason"}
    assert _no_paths(response)
    with pytest.raises(Unauthorized):
        await hass.services.async_call(DOMAIN, "refresh", {}, blocking=True,
                                       context=Context(user_id=hass_read_only_user.id))
    # Automations (no user) may refresh; the action is read-only and throttled.
    await hass.services.async_call(DOMAIN, "refresh", {}, blocking=True)
    assert disk.samples == samples
    assert await hass.config_entries.async_unload(entry.entry_id)


async def test_refresh_button_passes_the_pressing_user_to_the_action(hass, disk, hass_admin_user, hass_read_only_user):
    from homeassistant.core import Context
    from homeassistant.exceptions import Unauthorized
    assert await async_setup_component(hass, "lovelace", {})
    entry = await _create_entry(hass, mountpoints=["/config"])
    calls = []
    original = hass.data[DOMAIN][entry.entry_id].async_refresh_now

    async def spy():
        calls.append(True)
        await original()

    hass.data[DOMAIN][entry.entry_id].async_refresh_now = spy
    await hass.services.async_call("button", "press", {"entity_id": "button.storage_monitor_refresh"},
                                   blocking=True, context=Context(user_id=hass_admin_user.id))
    assert calls == [True]
    with pytest.raises(Unauthorized):
        await hass.services.async_call("button", "press", {"entity_id": "button.storage_monitor_refresh"},
                                       blocking=True, context=Context(user_id=hass_read_only_user.id))
    assert calls == [True]
    assert await hass.config_entries.async_unload(entry.entry_id)


async def test_backup_status_reports_the_last_automatic_backup_and_a_failed_attempt(hass, disk):
    from datetime import datetime, timezone
    from types import SimpleNamespace
    completed = datetime(2026, 12, 6, 5, 12, tzinfo=timezone.utc)
    data = SimpleNamespace(last_completed_automatic_backup=completed, last_attempted_automatic_backup=completed)
    manager = SimpleNamespace(config=SimpleNamespace(data=data), async_subscribe_events=lambda callback: (lambda: None))
    hass.config.components.add("backup")
    with patch("homeassistant.components.backup.async_get_manager", return_value=manager):
        assert await async_setup_component(hass, "lovelace", {})
        entry = await _create_entry(hass, mountpoints=["/config"])
        state = hass.states.get("sensor.storage_monitor_last_backup")
        assert state.state == "2026-12-06T05:12:00+00:00"
        assert state.attributes["last_attempt_failed"] is False
        assert hass.states.get("binary_sensor.storage_monitor_problem").state == "off"
        data.last_attempted_automatic_backup = datetime(2026, 12, 7, 5, 0, tzinfo=timezone.utc)
        await hass.services.async_call(DOMAIN, "refresh", {}, blocking=True)
        await hass.async_block_till_done()
        assert hass.states.get("sensor.storage_monitor_last_backup").attributes["last_attempt_failed"] is True
        problem = hass.states.get("binary_sensor.storage_monitor_problem")
        assert problem.state == "on" and problem.attributes["reasons"] == ["backup_failed"]
        assert await hass.config_entries.async_unload(entry.entry_id)


async def test_a_running_automatic_backup_does_not_turn_the_problem_on(hass, disk):
    """P-HOME 5.4.2: problem was on with backup_failed for the whole automatic backup."""
    from datetime import datetime, timezone
    from types import SimpleNamespace
    from homeassistant.components.backup.manager import (
        BackupManagerState, CreateBackupEvent, CreateBackupState, IdleEvent)
    yesterday = datetime(2026, 12, 6, 4, 34, tzinfo=timezone.utc)
    today = datetime(2026, 12, 7, 4, 25, tzinfo=timezone.utc)
    data = SimpleNamespace(last_completed_automatic_backup=yesterday, last_attempted_automatic_backup=yesterday)
    listeners = []
    manager = SimpleNamespace(config=SimpleNamespace(data=data), last_event=IdleEvent(), state=BackupManagerState.IDLE,
                              async_subscribe_events=lambda callback: listeners.append(callback) or (lambda: None))

    def emit(event):
        manager.last_event, manager.state = event, event.manager_state
        for callback in listeners:
            callback(event)

    def problem():
        state = hass.states.get("binary_sensor.storage_monitor_problem")
        return state.state, state.attributes.get("reasons")

    hass.config.components.add("backup")
    with patch("homeassistant.components.backup.async_get_manager", return_value=manager):
        assert await async_setup_component(hass, "lovelace", {})
        entry = await _create_entry(hass, mountpoints=["/config"])
        assert problem() == ("off", [])
        # The automatic backup starts: attempted moves ahead of completed.
        data.last_attempted_automatic_backup = today
        emit(CreateBackupEvent(reason=None, stage=None, state=CreateBackupState.IN_PROGRESS))
        await hass.async_block_till_done()
        assert problem() == ("off", [])
        assert hass.states.get("sensor.storage_monitor_last_backup").attributes["last_attempt_failed"] is False
        # The 30-minute sample during the backup reads the same.
        await hass.services.async_call(DOMAIN, "refresh", {}, blocking=True)
        await hass.async_block_till_done()
        assert problem() == ("off", [])
        # It finishes: completed catches up, the manager goes idle.
        data.last_completed_automatic_backup = datetime(2026, 12, 7, 4, 34, tzinfo=timezone.utc)
        emit(CreateBackupEvent(reason=None, stage=None, state=CreateBackupState.COMPLETED))
        emit(IdleEvent())
        await hass.async_block_till_done()
        assert problem() == ("off", [])
        assert hass.states.get("sensor.storage_monitor_last_backup").state == "2026-12-07T04:34:00+00:00"
        # The next automatic backup fails: reported as soon as it has finished.
        data.last_attempted_automatic_backup = datetime(2026, 12, 8, 4, 25, tzinfo=timezone.utc)
        emit(CreateBackupEvent(reason=None, stage=None, state=CreateBackupState.IN_PROGRESS))
        await hass.async_block_till_done()
        assert problem() == ("off", [])
        emit(CreateBackupEvent(reason="upload_failed", stage=None, state=CreateBackupState.FAILED))
        await hass.async_block_till_done()
        assert problem() == ("on", ["backup_failed"])
        emit(IdleEvent())
        await hass.async_block_till_done()
        assert problem() == ("on", ["backup_failed"])
        assert hass.states.get("sensor.storage_monitor_last_backup").attributes["last_attempt_failed"] is True
        assert await hass.config_entries.async_unload(entry.entry_id)


async def test_diagnostics_hold_counts_and_codes_only(hass, disk):
    from custom_components.ha_storage_monitor.diagnostics import async_get_config_entry_diagnostics
    assert await async_setup_component(hass, "lovelace", {})
    entry = await _create_entry(hass, mountpoints=["/config"], native_forecast=True)
    result = await async_get_config_entry_diagnostics(hass, entry)
    assert result["sources"]["bound"] == 1 and result["sources"]["with_current_sample"] == 1
    assert result["options"] == {"show_panel": True, "native_forecast": True}
    assert _no_paths(result)
    assert await hass.config_entries.async_unload(entry.entry_id)


async def test_database_size_keeps_the_last_known_value_until_the_recorder_is_ready(hass, disk):
    """After a restart the tile shows the last size, never "unknown", until the first measurement."""
    from homeassistant.core import State
    from pytest_homeassistant_custom_component.common import mock_restore_cache_with_extra_data

    entity_id = "sensor.storage_monitor_database_size"
    mock_restore_cache_with_extra_data(hass, [(
        State(entity_id, "512.0", {"engine": "sqlite", "measured_at": 1_700_000_000.0}),
        {"native_value": 536870912, "native_unit_of_measurement": "B"},
    )])
    starting = {"bytes": None, "engine": "sqlite", "reason": "recorder_starting", "measured_at": None}

    async def _starting(_hass, **_kwargs):
        return dict(starting)

    with patch.object(coordinator_module, "async_measure_database", _starting):
        entry = await _create_entry(hass, mountpoints=["/config"])
        await hass.async_block_till_done()
        state = hass.states.get(entity_id)
        assert float(state.state) == 512.0, state
        assert state.attributes["reason"] == "recorder_starting"
        assert state.attributes["measured_at"] == 1_700_000_000.0
        coordinator = entry.runtime_data
        coordinator.database = {"bytes": 1048576, "engine": "sqlite", "reason": None, "measured_at": 1_700_000_100.0}
        coordinator.async_update_listeners()
        await hass.async_block_till_done()
        assert float(hass.states.get(entity_id).state) == 1.0
        coordinator.database = {"bytes": None, "engine": None, "reason": "query_failed", "measured_at": None}
        coordinator.async_update_listeners()
        await hass.async_block_till_done()
        assert hass.states.get(entity_id).state == "unknown"
        assert await hass.config_entries.async_unload(entry.entry_id)


def _recorded_notifications():
    """Patch the HA notification calls Storage Monitor makes and record them."""
    created, dismissed = [], []
    from homeassistant.components import persistent_notification as pn
    real_create, real_dismiss = pn.async_create, pn.async_dismiss

    def create(hass, message, title=None, notification_id=None):
        created.append((notification_id, title, message))
        real_create(hass, message, title=title, notification_id=notification_id)

    def dismiss(hass, notification_id):
        dismissed.append(notification_id)
        real_dismiss(hass, notification_id)

    return created, dismissed, patch.multiple(pn, async_create=create, async_dismiss=dismiss)


async def test_a_critically_full_disk_gets_one_notification_also_after_a_reload(hass, disk):
    """5.4.6: out of the box, once per ongoing problem, with the measured value."""
    disk.used_bytes = 91 * 10**9
    assert await async_setup_component(hass, "lovelace", {})
    created, _dismissed, patcher = _recorded_notifications()
    with patcher:
        entry = await _create_entry(hass, mountpoints=["/config"])
        await hass.async_block_till_done()
        disk_ids = [item for item in created if item[0] == "ha_storage_monitor_disk_critical"]
        assert len(disk_ids) == 1, created
        assert "/config" in disk_ids[0][1] and "%" in disk_ids[0][2]
        assert await hass.config_entries.async_reload(entry.entry_id)
        await hass.async_block_till_done()
        assert len([item for item in created if item[0] == "ha_storage_monitor_disk_critical"]) == 1
        assert hass.states.get("binary_sensor.storage_monitor_problem").attributes["reasons"] == ["disk_critical"]
        assert await hass.config_entries.async_unload(entry.entry_id)


async def test_options_hold_the_notification_settings_and_send_a_test(hass, disk):
    assert await async_setup_component(hass, "lovelace", {})
    calls = []

    async def phone(call):
        calls.append(dict(call.data))

    hass.services.async_register("notify", "mobile_app_qa", phone)
    entry = await _create_entry(hass, mountpoints=["/config"])
    created, _dismissed, patcher = _recorded_notifications()
    with patcher:
        result = await hass.config_entries.options.async_init(entry.entry_id)
        assert result["type"] == "form"
        fields = {str(key) for key in result["data_schema"].schema}
        assert {"notify_disk_critical", "notify_backup_failed", "notify_full_soon", "full_soon_days",
                "notify_services", "send_test_notification"} <= fields
        result = await hass.config_entries.options.async_configure(result["flow_id"], {
            "mountpoints": ["/config"], "show_panel": True, "native_forecast": False,
            "notify_disk_critical": True, "notify_backup_failed": False, "notify_full_soon": True,
            "full_soon_days": 90, "notify_services": ["mobile_app_qa"], "send_test_notification": True})
        assert result["type"] == "create_entry", result
        await hass.async_block_till_done()
    assert entry.options["notify_backup_failed"] is False and entry.options["full_soon_days"] == 90
    assert entry.options["notify_services"] == ["mobile_app_qa"]
    assert "send_test_notification" not in entry.options
    assert [item[0] for item in created] == ["ha_storage_monitor_notification_test"]
    assert calls and calls[0]["title"] == "Storage Monitor: test notification"
    assert [b["mountpoint"] for b in entry.options["bindings"]] == ["/config"]
    assert await hass.config_entries.async_unload(entry.entry_id)


async def test_test_notification_action_is_administrator_only(hass, disk, hass_admin_user, hass_read_only_user):
    from homeassistant.core import Context
    from homeassistant.exceptions import Unauthorized
    assert await async_setup_component(hass, "lovelace", {})
    entry = await _create_entry(hass, mountpoints=["/config"])
    response = await hass.services.async_call(DOMAIN, "send_test_notification", {}, blocking=True,
                                              return_response=True, context=Context(user_id=hass_admin_user.id))
    assert response == {"delivered": ["persistent_notification"], "skipped": []}
    with pytest.raises(Unauthorized):
        await hass.services.async_call(DOMAIN, "send_test_notification", {}, blocking=True,
                                       context=Context(user_id=hass_read_only_user.id))
    assert await hass.config_entries.async_unload(entry.entry_id)


async def test_actions_allow_automations_and_reject_unknown_users(hass, disk):
    """2025.2 has no supports_response on the admin helper; the check is ours."""
    from homeassistant.core import Context
    from homeassistant.exceptions import UnknownUser
    assert await async_setup_component(hass, "lovelace", {})
    entry = await _create_entry(hass, mountpoints=["/config"])
    # An automation or script runs without a user.
    response = await hass.services.async_call(DOMAIN, "send_test_notification", {}, blocking=True,
                                              return_response=True, context=Context())
    assert response == {"delivered": ["persistent_notification"], "skipped": []}
    for action in ("refresh", "send_test_notification"):
        with pytest.raises(UnknownUser):
            await hass.services.async_call(DOMAIN, action, {}, blocking=True,
                                           context=Context(user_id="no-such-user"))
    assert await hass.config_entries.async_unload(entry.entry_id)


async def test_unreadable_history_gets_a_repair_with_cause_and_the_file_is_kept(hass, disk):
    assert await async_setup_component(hass, "lovelace", {})
    entry = await _create_entry(hass, mountpoints=["/config"])
    path = Path(hass.config.path(".storage", f"{DOMAIN}.{entry.entry_id}"))
    assert await hass.config_entries.async_unload(entry.entry_id)
    path.write_text("{not json", encoding="utf-8")
    assert not await hass.config_entries.async_setup(entry.entry_id)
    assert entry.state is ConfigEntryState.SETUP_ERROR
    issue = ir.async_get(hass).async_get_issue(DOMAIN, "stored_history_unavailable")
    assert issue is not None and issue.translation_placeholders == {"file": f".storage/{DOMAIN}.{entry.entry_id}"}
    assert path.read_text(encoding="utf-8") == "{not json"


NOT_LOADED_EN = ("Storage Monitor is not loaded. Add it or enable it in Settings → Devices & services, "
                 "or reload it there, and try again.")


async def _assert_not_loaded(hass, client, first_id):
    from homeassistant.exceptions import ServiceValidationError
    for action in ("refresh", "send_test_notification"):
        assert hass.services.has_service(DOMAIN, action)
        with pytest.raises(ServiceValidationError) as error:
            await hass.services.async_call(DOMAIN, action, {}, blocking=True)
        assert error.value.translation_key == "not_loaded"
    commands = [{"type": f"{DOMAIN}/status"}, {"type": f"{DOMAIN}/sources"},
                {"type": f"{DOMAIN}/history", "source_uuid": "x", "binding_revision": "1", "days": 7}]
    for offset, command in enumerate(commands):
        await client.send_json({"id": first_id + offset, **command})
        reply = await client.receive_json()
        assert reply["success"] is False
        error = reply["error"]
        assert (error["code"], error["message"], error["translation_key"], error["translation_domain"]) == (
            "unavailable", NOT_LOADED_EN, "not_loaded", DOMAIN), reply


def test_not_loaded_text_is_one_text_in_every_place():
    from custom_components.ha_storage_monitor import websocket_api as api
    component = Path(api.__file__).parent
    assert api.NOT_LOADED == NOT_LOADED_EN
    for name in ("strings.json", "translations/en.json", "translations/pl.json"):
        message = json.loads((component / name).read_text(encoding="utf-8"))["exceptions"]["not_loaded"]["message"]
        assert message == NOT_LOADED_EN or name.endswith("pl.json") and "Urządzenia oraz usługi" in message


async def test_actions_and_api_answer_without_a_loaded_entry(hass, disk, hass_ws_client):
    assert await async_setup_component(hass, "lovelace", {})
    assert await async_setup_component(hass, DOMAIN, {})
    client = await hass_ws_client(hass)
    await _assert_not_loaded(hass, client, 1)
    entry = await _create_entry(hass, mountpoints=["/config"])
    assert await hass.config_entries.async_unload(entry.entry_id)
    await _assert_not_loaded(hass, client, 10)


@pytest.mark.parametrize("before", [(), (("hacs", HACS_RESOURCE),)], ids=["no_resource", "dashboard_resource"])
async def test_a_failed_setup_takes_back_only_what_it_created(hass, disk, hass_storage, before):
    from homeassistant.components import panel_custom
    _plugin(hass, VERSION)
    _storage(hass_storage, ("other", "/hacsfiles/other/other.js"), *before)
    assert await async_setup_component(hass, "lovelace", {})
    await hass.data["lovelace"].resources.async_get_info()
    existing = _resource_items(hass)
    with patch.object(panel_custom, "async_register_panel", side_effect=RuntimeError("boom")):
        entry = await _create_entry(hass, mountpoints=["/config"])
    assert entry.state is ConfigEntryState.SETUP_ERROR
    assert _resource_items(hass) == existing
    assert hass.data.get(DOMAIN) == {} and _extra_modules(hass) == []
    assert PANEL_PATH not in hass.data[frontend.DATA_PANELS]
    states = [state for state in hass.states.async_all() if "storage_monitor" in state.entity_id]
    assert all(state.state == "unavailable" for state in states), states
    history = Path(hass.config.path(".storage", f"{DOMAIN}.{entry.entry_id}"))
    assert history.is_file(), "measured history is user data and stays"
    # The next attempt starts clean.
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    assert entry.state is ConfigEntryState.LOADED
    assert [url for _, url in _resource_items(hass)] == ["/hacsfiles/other/other.js", CARD_URL]


async def test_a_half_done_platform_setup_is_unloaded(hass, disk):
    from homeassistant.config_entries import ConfigEntries
    assert await async_setup_component(hass, "lovelace", {})
    forward = ConfigEntries.async_forward_entry_setups

    async def fail_after_one(self, entry, platforms):
        await forward(self, entry, list(platforms)[:2])
        raise RuntimeError("boom")

    with patch.object(ConfigEntries, "async_forward_entry_setups", fail_after_one):
        entry = await _create_entry(hass, mountpoints=["/config"])
    assert entry.state is ConfigEntryState.SETUP_ERROR
    components = hass.data["entity_components"]
    held = [name for name in ("binary_sensor", "button", "sensor")
            if name in components and entry.entry_id in components[name]._platforms]
    assert held == [], "a failed setup leaves no platform holding the entry"
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    assert entry.state is ConfigEntryState.LOADED
    assert hass.states.get("sensor.storage_monitor_config_used_percent").state == "40.0"


async def test_a_failed_setup_releases_its_listeners_and_tasks(hass, disk):
    """2025.2 runs no async_on_unload callbacks after a setup exception."""
    import asyncio

    from homeassistant.components import panel_custom
    from homeassistant.const import EVENT_HOMEASSISTANT_STOP

    assert await async_setup_component(hass, "lovelace", {})
    assert await async_setup_component(hass, DOMAIN, {})
    await hass.async_block_till_done()
    attempts, cancelled = [], []
    start = coordinator_module.StorageCoordinator.async_start

    async def remember(self):
        attempts.append(self)
        await start(self)

    async def starting(_hass):
        return {"bytes": None, "engine": "sqlite", "reason": "recorder_starting", "measured_at": None}

    async def wait_for_recorder(self):
        try:
            await asyncio.Event().wait()
        except asyncio.CancelledError:
            cancelled.append(self)
            raise

    async def fail(*args, **kwargs):
        await asyncio.sleep(0)  # the background task is waiting by now
        raise RuntimeError("boom")

    def stop_listeners():
        return hass.bus.async_listeners().get(EVENT_HOMEASSISTANT_STOP, 0)

    cls = coordinator_module.StorageCoordinator
    with patch.object(cls, "async_start", remember), \
         patch.object(cls, "_async_measure_when_recorder_ready", wait_for_recorder), \
         patch.object(coordinator_module, "async_measure_database", starting), \
         patch.object(panel_custom, "async_register_panel", fail):
        entry = await _create_entry(hass, mountpoints=["/config"])
        # The first attempt also loads platforms, which keep their own listeners.
        settled = stop_listeners()
        await hass.config_entries.async_reload(entry.entry_id)
        await hass.async_block_till_done()
        await asyncio.sleep(0)
    assert entry.state is ConfigEntryState.SETUP_ERROR
    assert len(attempts) == 2
    assert cancelled == attempts, "each database task is cancelled"
    for coordinator in attempts:
        assert coordinator._shutdown_requested, "the coordinator is shut down"
        assert not coordinator._listeners
        assert coordinator._cancel_timer is None and coordinator._cancel_backup is None
    assert stop_listeners() == settled, "a failed attempt leaves no stop listener"
    assert not entry.update_listeners
