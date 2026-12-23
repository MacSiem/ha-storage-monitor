"""Home Assistant's own Store on a real disk, not the in-memory one of the test harness.

The Store lists the .storage folder once, when Home Assistant starts, and only
logs a failed write. Both matter for files the user restores and for a full disk.
"""
import errno
import json
from pathlib import Path
import shutil
from unittest.mock import patch

import pytest
from homeassistant.components import persistent_notification as pn
from homeassistant.config_entries import ConfigEntryState
from homeassistant.helpers import json as json_helper, storage as storage_helper
from homeassistant.helpers.storage import get_internal_store_manager
from homeassistant.setup import async_setup_component
from homeassistant.util.file import WriteError

from custom_components.ha_storage_monitor import notifications as n
from custom_components.ha_storage_monitor.const import DOMAIN
from test_ha_integration import FakeDisk, _create_entry

# 2025.2 writes through helpers.json, newer versions in helpers.storage.
WRITER = storage_helper if hasattr(storage_helper, "write_utf8_file_atomic") else json_helper


@pytest.fixture
def hass_storage():
    """Replaces the harness fixture: nothing of the Store is mocked."""
    yield {}


@pytest.fixture
async def real(hass, tmp_path):
    hass.config.config_dir = str(tmp_path)
    storage = tmp_path / ".storage"
    storage.mkdir()
    manager = get_internal_store_manager(hass)
    manager._storage_path = storage
    await manager.async_initialize()
    fake = FakeDisk()
    sent = []
    hass.services.async_register("notify", "phone", lambda call: sent.append(call.data))
    with patch("custom_components.ha_storage_monitor.config_flow.enumerate_sources", fake.inventory), \
         patch("custom_components.ha_storage_monitor.coordinator.sample_source", fake.sample):
        assert await async_setup_component(hass, "lovelace", {})
        entry = await _create_entry(hass, mountpoints=["/config"])
        hass.config_entries.async_update_entry(entry, options={**entry.data, "notify_services": ["phone"]})
        await hass.async_block_till_done()
        assert entry.state is ConfigEntryState.LOADED
        fake.used_bytes = 94 * 10**9
        await _measure(entry.runtime_data)
        await hass.async_block_till_done()
        yield entry, storage, sent, manager


async def _measure(coordinator):
    coordinator.engine._attempts.clear()  # not 30 minutes later
    await coordinator.async_refresh()


def _shown(hass):
    return [item for item in pn._async_get_or_create_notifications(hass) if "disk_critical" in item]


async def _as_after_a_restart(hass, manager):
    """A new Home Assistant process: empty hass.data of ours, and the folder is listed again."""
    for key in (n.MEMORY, n.SHOWN, n.SENDING):
        hass.data.pop(key, None)
    manager._invalidated.clear()
    await manager.async_initialize()


async def test_a_notification_memory_restored_while_ha_runs_is_used(hass, real, tmp_path):
    """Damaged history at the start, both files restored from a backup, then the integration reloaded."""
    entry, storage, sent, manager = real
    await hass.async_block_till_done()
    before = len(sent)
    [shown] = _shown(hass)
    pn.async_dismiss(hass, shown)
    await hass.async_block_till_done()
    history, memory = storage / f"{DOMAIN}.{entry.entry_id}", storage / f"{DOMAIN}.{entry.entry_id}.notifications"
    assert await hass.config_entries.async_unload(entry.entry_id)
    [record] = json.loads(memory.read_text())["data"]["active"].values()
    assert record["dismissed"] is True and before == 1
    backup = tmp_path / "backup"
    backup.mkdir()
    for path in (history, memory):
        shutil.copy(path, backup)
    history.write_text("{damaged")
    memory.unlink()
    await _as_after_a_restart(hass, manager)
    assert not await hass.config_entries.async_setup(entry.entry_id)
    assert entry.state is ConfigEntryState.SETUP_ERROR
    for path in (history, memory):
        shutil.copy(backup / path.name, path)
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    assert len(sent) == before, "the phone already knows this problem"
    assert _shown(hass) == [], "closed by the user"
    [record] = json.loads(memory.read_text())["data"]["active"].values()
    assert record["dismissed"] is True, "the restored file is not overwritten with an empty memory"


async def test_a_write_that_ha_only_logs_is_not_taken_for_a_success(hass, real, caplog):
    entry, storage, _sent, _manager = real
    coordinator = entry.runtime_data
    history, memory = storage / f"{DOMAIN}.{entry.entry_id}", storage / f"{DOMAIN}.{entry.entry_id}.notifications"
    old = history.read_bytes(), memory.read_bytes()

    def full(*_args, **_kwargs):
        raise WriteError("No space left on device") from OSError(errno.ENOSPC, "No space left on device")

    [shown] = _shown(hass)
    with patch.object(WRITER, "write_utf8_file_atomic", full):
        await _measure(coordinator)
        pn.async_dismiss(hass, shown)
        await hass.async_block_till_done()
    assert "Error writing config for" in caplog.text
    assert coordinator.engine.unsaved and coordinator.notifier._unsaved
    assert (history.read_bytes(), memory.read_bytes()) == old
    await coordinator.async_refresh()
    await hass.async_block_till_done()
    assert not coordinator.engine.unsaved and not coordinator.notifier._unsaved
    assert len(history.read_bytes()) > len(old[0])
    [record] = json.loads(memory.read_text())["data"]["active"].values()
    assert record["dismissed"] is True
    assert await hass.config_entries.async_unload(entry.entry_id)
