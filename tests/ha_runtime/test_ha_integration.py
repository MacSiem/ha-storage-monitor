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


async def _repair_flows(hass):
    from homeassistant.components.repairs.issue_handler import async_process_repairs_platforms
    from homeassistant.components.repairs import repairs_flow_manager
    await async_process_repairs_platforms(hass)
    return repairs_flow_manager(hass)


def _resource_urls(hass):
    return [item["url"] for item in hass.data["lovelace"].resources.async_items()]


async def test_migration_repair_switches_the_old_resource_in_place(hass, disk, hass_storage):
    """5.4.4: the repair points the HACS Dashboard resource at the integration's copy.

    Pending: the old HACS dashboard resource still exists, so there is one
    repair and the integration does not add a second card. Opening the repair
    changes nothing; submitting it switches the same resource entry (same ID)
    to the integration's URL, so dashboards never lose the card. A restart
    does not bring the repair back, and removing the integration removes the
    switched resource.
    """
    hass_storage["lovelace_resources"] = {"version": 1, "minor_version": 1, "key": "lovelace_resources",
                                          "data": {"items": [
                                              {"id": "hacs", "type": "module", "url": HACS_RESOURCE},
                                              {"id": "other", "type": "module", "url": "/hacsfiles/other/other.js"}]}}
    assert await async_setup_component(hass, "lovelace", {})
    assert await async_setup_component(hass, "repairs", {})
    entry = await _create_entry(hass, mountpoints=["/config"])
    issues = ir.async_get(hass)
    issue = issues.async_get_issue(DOMAIN, "legacy_card_resource")
    assert issue is not None and issue.is_fixable and issue.translation_key == "legacy_card_resource"
    # Restarting while the old resource is still there keeps the prompt.
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    assert issues.async_get_issue(DOMAIN, "legacy_card_resource") is not None
    assert _extra_modules(hass) == []
    flows = await _repair_flows(hass)
    # Opening the repair (HA passes the issue as the first input) only shows the form.
    result = await flows.async_init(DOMAIN, data={"issue_id": "legacy_card_resource"})
    assert result["type"] == "form" and result["step_id"] == "confirm" and not result["errors"], result
    assert result["description_placeholders"] == {"resources": HACS_RESOURCE}
    assert _resource_urls(hass) == [HACS_RESOURCE, "/hacsfiles/other/other.js"]
    result = await flows.async_configure(result["flow_id"], {})
    assert result["type"] == "create_entry", result
    await hass.async_block_till_done()
    items = hass.data["lovelace"].resources.async_items()
    assert [(item["id"], item["url"]) for item in items] == [
        ("hacs", CARD_URL), ("other", "/hacsfiles/other/other.js")], "Same entry, new URL; other card untouched"
    assert issues.async_get_issue(DOMAIN, "legacy_card_resource") is None
    assert _extra_modules(hass) == [], "The switched resource serves the card; no second module"
    # After the migration a restart does not bring the prompt back.
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    assert issues.async_get_issue(DOMAIN, "legacy_card_resource") is None
    assert _extra_modules(hass) == []
    assert await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()
    assert _resource_urls(hass) == ["/hacsfiles/other/other.js"]


async def test_migration_repair_reports_a_copy_it_does_not_change(hass, disk, hass_storage):
    manual = "/local/ha-storage-monitor.js"
    hass_storage["lovelace_resources"] = {"version": 1, "minor_version": 1, "key": "lovelace_resources",
                                          "data": {"items": [{"id": "manual", "type": "module", "url": manual}]}}
    assert await async_setup_component(hass, "lovelace", {})
    assert await async_setup_component(hass, "repairs", {})
    await _create_entry(hass, mountpoints=["/config"])
    flows = await _repair_flows(hass)
    result = await flows.async_init(DOMAIN, data={"issue_id": "legacy_card_resource"})
    assert result["description_placeholders"] == {"resources": manual}
    result = await flows.async_configure(result["flow_id"], {})
    assert result["type"] == "form" and result["errors"] == {"base": "legacy_resource_remains"}, result
    assert _resource_urls(hass) == [manual]
    assert ir.async_get(hass).async_get_issue(DOMAIN, "legacy_card_resource") is not None


async def test_start_up_updates_the_version_of_the_integration_resource(hass, disk, hass_storage):
    old = CARD_URL.split("?", 1)[0] + "?v=5.4.3"
    hass_storage["lovelace_resources"] = {"version": 1, "minor_version": 1, "key": "lovelace_resources",
                                          "data": {"items": [{"id": "own", "type": "module", "url": old}]}}
    assert await async_setup_component(hass, "lovelace", {})
    await _create_entry(hass, mountpoints=["/config"])
    assert _resource_urls(hass) == [CARD_URL] and CARD_URL.endswith("?v=" + VERSION)
    assert _extra_modules(hass) == []
    assert ir.async_get(hass).async_get_issue(DOMAIN, "legacy_card_resource") is None


async def test_migration_repair_clears_on_restart_after_the_old_resource_was_removed(hass, disk, hass_storage):
    hass_storage["lovelace_resources"] = {"version": 1, "minor_version": 1, "key": "lovelace_resources",
                                          "data": {"items": [{"id": "hacs", "type": "module", "url": HACS_RESOURCE}]}}
    assert await async_setup_component(hass, "lovelace", {})
    entry = await _create_entry(hass, mountpoints=["/config"])
    issues = ir.async_get(hass)
    assert issues.async_get_issue(DOMAIN, "legacy_card_resource") is not None
    await hass.data["lovelace"].resources.async_delete_item("hacs")
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    assert issues.async_get_issue(DOMAIN, "legacy_card_resource") is None
    assert len(_extra_modules(hass)) == 1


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
