"""Home Assistant's own Store on a real disk, not the in-memory one of the test harness.

The Store lists the .storage folder once, when Home Assistant starts, and only
logs a failed write. Both matter for files the user restores and for a full disk.
"""
import asyncio
import errno
import json
from pathlib import Path
import shutil
import threading
from unittest.mock import patch

import pytest
from homeassistant.components import persistent_notification as pn
from homeassistant.config_entries import ConfigEntryState
from homeassistant.helpers import json as json_helper, storage as storage_helper
from homeassistant.helpers.storage import get_internal_store_manager
from homeassistant.setup import async_setup_component
from homeassistant.util.file import WriteError

from custom_components.ha_storage_monitor import coordinator as coordinator_module, notifications as n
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
    for key in (n.MEMORY, n.SHOWN, n.SENDING, getattr(n, "OWN", None)):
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


def _files(entry, storage):
    history = storage / f"{DOMAIN}.{entry.entry_id}"
    return history, storage / f"{history.name}.notifications", lambda: sorted(storage.glob(f"{history.name}.notifications.corrupt*"))


def _damaged(raw):
    """Every way in which the file can be there and be of no use."""
    good = json.loads(raw)
    record = next(iter(good["data"]["active"].values()))
    return {
        "cut": raw[:40], "empty": "", "list": "[]", "null data": json.dumps({**good, "data": None}),
        "list data": json.dumps({**good, "data": []}), "other key": json.dumps({**good, "key": "other"}),
        "no version": json.dumps({**good, "data": {"active": {}}}),
        "newer version": json.dumps({**good, "data": {**good["data"], "version": 9}}),
        "NaN": json.dumps({**good, "data": {**good["data"], "active": {"disk_critical:x": {**record, "since": float("nan")}}}}),
        "bad record": json.dumps({**good, "data": {**good["data"], "active": {"disk_critical:x": {"since": "a"}}}}),
    }


@pytest.mark.parametrize("kind", ["cut", "empty", "list", "null data", "list data", "other key", "no version",
                                  "newer version", "NaN", "bad record"])
@pytest.mark.parametrize("when", ["at start", "while running"])
async def test_an_unusable_notification_memory_is_kept_as_a_copy_with_a_warning(hass, real, caplog, kind, when):
    entry, storage, sent, manager = real
    _history, memory, copies = _files(entry, storage)
    bad = _damaged(memory.read_text())[kind]
    caplog.clear()
    if when == "at start":
        assert await hass.config_entries.async_unload(entry.entry_id)
        memory.write_text(bad)
        await _as_after_a_restart(hass, manager)
        assert await hass.config_entries.async_setup(entry.entry_id)
    else:
        memory.write_text(bad)
        await _measure(entry.runtime_data)
    await hass.async_block_till_done()
    [kept] = copies()
    assert kept.read_text() == bad
    assert "cannot be used" in caplog.text and kept.name in caplog.text
    [record] = json.loads(memory.read_text())["data"]["active"].values()
    assert record["pending"] == {}, "a new, usable file"
    assert len(sent) == (2 if when == "at start" else 1), "a running integration still knows what it sent"
    await _measure(entry.runtime_data)
    await hass.async_block_till_done()
    assert len(copies()) == 1


async def test_a_missing_notification_memory_is_written_again_without_a_warning(hass, real, caplog):
    entry, storage, sent, _manager = real
    _history, memory, copies = _files(entry, storage)
    before = memory.read_bytes()
    memory.unlink()
    caplog.clear()
    await _measure(entry.runtime_data)
    await hass.async_block_till_done()
    assert json.loads(memory.read_bytes())["data"]["active"].keys() == json.loads(before)["data"]["active"].keys()
    assert (len(sent), copies()) == (1, []) and "notification memory" not in caplog.text


async def test_a_memory_restored_under_a_running_integration_is_read(hass, real):
    """The problem is new for this run, but the restored file says that the phone was told and the user closed it."""
    entry, storage, sent, manager = real
    _history, memory, copies = _files(entry, storage)
    [shown] = _shown(hass)
    pn.async_dismiss(hass, shown)
    await hass.async_block_till_done()
    backup = memory.read_bytes()
    assert await hass.config_entries.async_unload(entry.entry_id)
    memory.unlink()
    await _as_after_a_restart(hass, manager)
    hass.services.async_remove("notify", "phone")  # not told yet by this run
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    assert len(_shown(hass)) == 1
    memory.write_bytes(backup)
    hass.services.async_register("notify", "phone", lambda call: sent.append(call.data))
    await _measure(entry.runtime_data)
    await hass.async_block_till_done()
    assert len(sent) == 1, "the phone already knows this problem"
    assert copies() == []
    [record] = json.loads(memory.read_text())["data"]["active"].values()
    assert record["pending"] == {}


async def test_a_memory_that_cannot_be_read_for_a_moment_is_neither_replaced_nor_sent_again(hass, real, caplog):
    entry, storage, sent, manager = real
    _history, memory, copies = _files(entry, storage)
    before = memory.read_bytes()
    assert await hass.config_entries.async_unload(entry.entry_id)
    await _as_after_a_restart(hass, manager)
    read = Path.read_bytes

    def failing(path):
        if path == memory:
            raise OSError(errno.EIO, "Input/output error")
        return read(path)

    with patch.object(Path, "read_bytes", failing):
        assert await hass.config_entries.async_setup(entry.entry_id)
        await hass.async_block_till_done()
    assert "cannot be read" in caplog.text
    assert (memory.read_bytes(), len(sent), copies()) == (before, 1, [])
    await _measure(entry.runtime_data)
    await hass.async_block_till_done()
    assert (len(sent), copies()) == (1, []) and not entry.runtime_data.notifier._unsaved


async def test_a_damaged_memory_that_cannot_be_set_aside_is_not_overwritten(hass, real, caplog):
    entry, storage, _sent, _manager = real
    _history, memory, copies = _files(entry, storage)
    memory.write_text("{damaged")
    with patch.object(n, "set_aside", side_effect=OSError(errno.EROFS, "Read-only file system")):
        for _ in range(2):
            await _measure(entry.runtime_data)
            await hass.async_block_till_done()
    assert memory.read_text() == "{damaged" and entry.runtime_data.notifier._unsaved
    assert caplog.text.count("cannot be set aside") == 1
    await _measure(entry.runtime_data)
    await hass.async_block_till_done()
    assert copies()[0].read_text() == "{damaged" and json.loads(memory.read_text())["data"]["active"]


async def test_two_quick_saves_leave_the_newest_memory_and_history(hass, real):
    entry, storage, _sent, _manager = real
    history, memory, copies = _files(entry, storage)
    notifier, engine = entry.runtime_data.notifier, entry.runtime_data.engine
    [record] = notifier._records.values()

    async def second():
        record["dismissed"] = True
        await notifier._save()

    await asyncio.gather(notifier._save(), second())
    assert [item["dismissed"] for item in json.loads(memory.read_text())["data"]["active"].values()] == [True]
    engine._attempts.clear()
    await asyncio.gather(engine.refresh(), engine.refresh())
    assert len(json.loads(history.read_text())["data"]["history"]["sources"]) == 1
    assert copies() == [] and not notifier._unsaved


async def test_unloading_during_a_save_keeps_both_files_usable(hass, real):
    entry, storage, sent, _manager = real
    history, memory, copies = _files(entry, storage)
    write, started, release = WRITER.write_utf8_file_atomic, threading.Event(), threading.Event()

    def slow(*args, **kwargs):
        started.set()
        release.wait(5)
        return write(*args, **kwargs)

    [shown] = _shown(hass)
    with patch.object(WRITER, "write_utf8_file_atomic", slow):
        pn.async_dismiss(hass, shown)
        await hass.async_add_executor_job(started.wait, 5)
        unload = hass.async_create_task(hass.config_entries.async_unload(entry.entry_id))
        await asyncio.sleep(0)
        release.set()
        assert await unload
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    [record] = json.loads(memory.read_text())["data"]["active"].values()
    assert record["dismissed"] is True and _shown(hass) == []
    assert (len(sent), copies()) == (1, []) and json.loads(history.read_text())["data"]["version"] == 1


async def test_the_stores_do_not_serialize_in_the_event_loop(hass, real):
    entry, storage, _sent, _manager = real
    history, _memory, _copies = _files(entry, storage)
    threads = []

    class Probe:
        def as_dict(self):  # called by Home Assistant's encoder
            threads.append(threading.current_thread())
            return {}

    before = history.read_bytes()
    for store in (entry.runtime_data._store, entry.runtime_data.notifier._store):
        await store.async_save({"probe": Probe()})
    assert len(threads) == 2 and threading.main_thread() not in threads
    history.write_bytes(before)


def _disk():
    return coordinator_module.sample_source.__self__


async def test_a_reload_while_the_memory_cannot_be_read_does_not_send_again(hass, real):
    entry, storage, sent, manager = real
    _history, memory, copies = _files(entry, storage)
    [shown] = _shown(hass)
    pn.async_dismiss(hass, shown)
    await hass.async_block_till_done()
    assert await hass.config_entries.async_unload(entry.entry_id)
    await _as_after_a_restart(hass, manager)
    read = Path.read_bytes

    def failing(path):
        if path == memory:
            raise OSError(errno.EIO, "Input/output error")
        return read(path)

    with patch.object(Path, "read_bytes", failing):
        assert await hass.config_entries.async_setup(entry.entry_id)
        await hass.async_block_till_done()
        for _ in range(2):
            assert await hass.config_entries.async_reload(entry.entry_id)
            await hass.async_block_till_done()
        assert len(sent) == 1, "nobody knows yet whether the phone was told"
    await _measure(entry.runtime_data)
    await hass.async_block_till_done()
    assert (len(sent), _shown(hass), copies()) == (1, [], [])


@pytest.mark.parametrize("restart", [False, True])
async def test_an_older_file_does_not_hide_a_new_problem(hass, real, restart):
    """The backup says that the phone was told, but about an earlier problem that has ended since."""
    entry, storage, sent, manager = real
    _history, memory, _copies = _files(entry, storage)
    backup = memory.read_bytes()
    _disk().used_bytes = 40 * 10**9
    await _measure(entry.runtime_data)
    await hass.async_block_till_done()
    hass.services.async_remove("notify", "phone")
    _disk().used_bytes = 94 * 10**9
    await _measure(entry.runtime_data)
    await hass.async_block_till_done()
    if restart:
        assert await hass.config_entries.async_unload(entry.entry_id)
        await _as_after_a_restart(hass, manager)
        assert await hass.config_entries.async_setup(entry.entry_id)
        await hass.async_block_till_done()
    else:
        entry.runtime_data.notifier._own().clear()  # as if this file was not one of its latest
    memory.write_bytes(backup)
    await _measure(entry.runtime_data)
    await hass.async_block_till_done()
    hass.services.async_register("notify", "phone", lambda call: sent.append(call.data))
    await _measure(entry.runtime_data)
    await hass.async_block_till_done()
    assert len(sent) == 2


async def test_an_older_file_restored_while_the_problem_is_away_does_not_hide_the_next_one(hass, real):
    entry, storage, sent, _manager = real
    _history, memory, _copies = _files(entry, storage)
    backup = memory.read_bytes()
    _disk().used_bytes = 40 * 10**9
    await _measure(entry.runtime_data)
    await hass.async_block_till_done()
    entry.runtime_data.notifier._own().clear()
    memory.write_bytes(backup)
    _disk().used_bytes = 94 * 10**9
    await _measure(entry.runtime_data)
    await hass.async_block_till_done()
    assert len(sent) == 2


async def test_an_older_file_of_ours_is_replaced_with_the_newest_memory(hass, real):
    entry, storage, sent, manager = real
    _history, memory, copies = _files(entry, storage)
    _disk().used_bytes = 40 * 10**9
    await _measure(entry.runtime_data)
    await hass.async_block_till_done()
    empty = memory.read_bytes()
    _disk().used_bytes = 94 * 10**9
    await _measure(entry.runtime_data)
    await hass.async_block_till_done()
    assert len(sent) == 2
    memory.write_bytes(empty)
    await _measure(entry.runtime_data)
    await hass.async_block_till_done()
    assert json.loads(memory.read_text())["data"]["active"]
    assert await hass.config_entries.async_unload(entry.entry_id)
    await _as_after_a_restart(hass, manager)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    assert (len(sent), copies()) == (2, [])
