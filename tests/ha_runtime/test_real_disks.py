"""Disks that change under Home Assistant: the real sampler on a described mount table, and the real Store."""
import stat
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.storage import get_internal_store_manager
from homeassistant.setup import async_setup_component

from custom_components.ha_storage_monitor import bindings as bindings_module, filesystem
from custom_components.ha_storage_monitor.const import DOMAIN
from test_ha_integration import _create_entry, _select
from test_real_store import _as_after_a_restart, _measure, _shown, hass_storage  # noqa: F401 - fixture

SAMPLE = filesystem.sample_source
BLOCK = 4096


class Host:
    """What Linux says about each mount point; the integration's own code decides what it means."""

    def __init__(self):
        self.disks, self.used = {}, 400_000

    def mount(self, mountpoint, device, number, fstype, *, root="/", blocks=1_000_000, fsid=0):
        self.disks[mountpoint] = {"mountpoint": mountpoint, "root": root, "major_minor": number, "fstype": fstype,
                                  "device": device, "mount_id": "30"}, blocks, fsid

    def _stat(self, path):
        if path not in self.disks:
            raise OSError("not mounted")
        major, minor = self.disks[path][0]["major_minor"].split(":")
        return SimpleNamespace(st_dev=int(major) * 256 + int(minor), st_mode=stat.S_IFDIR | 0o755)

    def _statvfs(self, path):
        _mount, blocks, fsid = self.disks[path]
        free = blocks - self.used
        return SimpleNamespace(f_blocks=blocks, f_bfree=free, f_bavail=free, f_frsize=BLOCK, f_fsid=fsid)

    def sample(self, binding):
        return SAMPLE(binding, read_mounts=lambda: {path: item[0] for path, item in self.disks.items()},
                      stat=self._stat, statvfs=self._statvfs, namespace=lambda: "mnt:[1]")

    def inventory(self):
        result = []
        for mount, _blocks, _fsid in self.disks.values():
            seen = self.sample(mount)
            result.append({**{key: value for key, value in mount.items() if key != "mount_id"}, "scope": seen["scope"],
                           "identity_quality": "process_mount_namespace", "total_bytes": seen["total_bytes"],
                           "filesystem_id": seen.get("filesystem_id")})
        return result


@pytest.fixture
async def host(hass, tmp_path):
    hass.config.config_dir = str(tmp_path)
    storage = tmp_path / ".storage"
    storage.mkdir()
    manager = get_internal_store_manager(hass)
    manager._storage_path = storage
    await manager.async_initialize()
    assert await async_setup_component(hass, "lovelace", {})
    host = Host()
    host.manager, host.home = manager, str(tmp_path)
    with patch("custom_components.ha_storage_monitor.config_flow.enumerate_sources", host.inventory), \
         patch("custom_components.ha_storage_monitor.coordinator.sample_source", host.sample):
        yield host


async def _restart(hass, entry, host):
    assert await hass.config_entries.async_unload(entry.entry_id)
    await _as_after_a_restart(hass, host.manager)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()


def _source(entry, index=0):
    return entry.runtime_data.engine.status()["sources"][index]


def _rows(entry, index=0):
    source = _source(entry, index)["source"]
    return entry.runtime_data.engine.history(source["source_uuid"], source["binding_revision"], 30)["rows"]


def _entities(hass, entry):
    return sorted(item.entity_id for item in er.async_entries_for_config_entry(er.async_get(hass), entry.entry_id))


@pytest.mark.parametrize("what", ["same disk", "bigger disk", "other device and number"])
async def test_the_disk_of_the_configuration_goes_on_after_a_new_installation(hass, host, what):
    """HA OS installed again and a backup restored: the filesystem is new, the disk to watch is the same."""
    root = "/supervisor/homeassistant"
    host.mount(host.home, "/dev/sda8", "8:8", "ext4", root=root, fsid=0x1111_2222_3333_4444)
    sent = []
    hass.services.async_register("notify", "phone", lambda call: sent.append(call.data))
    entry = await _create_entry(hass, mountpoints=[host.home])
    hass.config_entries.async_update_entry(entry, options={**entry.data, "notify_services": ["phone"]})
    await hass.async_block_till_done()
    source, entities, before = _source(entry)["source"]["source_uuid"], _entities(hass, entry), _rows(entry)
    assert before and entities
    device, number, blocks = {"same disk": ("/dev/sda8", "8:8", 1_000_000),
                              "bigger disk": ("/dev/sda8", "8:8", 2_000_000),
                              "other device and number": ("/dev/nvme0n1p8", "259:8", 3_000_000)}[what]
    host.mount(host.home, device, number, "ext4", root=root, blocks=blocks, fsid=0x5555_6666_7777_8888)
    host.used = blocks * 95 // 100
    await _restart(hass, entry, host)
    after = _source(entry)
    assert after["error"] is None and after["current"]["total_bytes"] == blocks * BLOCK
    assert after["source"]["source_uuid"] == source and _entities(hass, entry) == entities
    rows = _rows(entry)
    assert [row["sample_id"] for row in rows][:len(before)] == [row["sample_id"] for row in before]
    assert rows[-1]["segment_id"] != before[-1]["segment_id"], "no line and no forecast across the change"
    assert len(_shown(hass)) == 1 and len(sent) == 1, "the alarm works at once"
    await _select(hass, entry, host.home)
    assert _source(entry)["source"]["source_uuid"] == source and _entities(hass, entry) == entities


@pytest.mark.parametrize("fsid", [0x3333_4444, 0xFFFF_FFFF_B333_4444])
async def test_another_c_library_in_the_image_is_not_another_disk(hass, host, fsid):
    """glibc gives the whole f_fsid, musl its low half with the sign of an int."""
    host.mount("/media/usb", "/dev/sdb1", "8:17", "ext4", fsid=0x1111_2222_0000_0000 | fsid & 0xFFFF_FFFF)
    entry = await _create_entry(hass, mountpoints=["/media/usb"])
    source, before = _source(entry)["source"]["source_uuid"], _rows(entry)
    for form in (fsid, 0x1111_2222_0000_0000 | fsid & 0xFFFF_FFFF):
        host.mount("/media/usb", "/dev/sdb1", "8:17", "ext4", fsid=form)
        await _restart(hass, entry, host)
        assert (_source(entry)["error"], _source(entry)["source"]["source_uuid"]) == (None, source)
        assert _rows(entry)[-1]["segment_id"] == before[-1]["segment_id"]
    host.mount("/media/usb", "/dev/sdb1", "8:17", "ext4", fsid=0x1234)
    await _measure(entry.runtime_data)
    assert _source(entry)["error"] == "source_replaced"


async def test_another_disk_for_good_has_its_own_reason_and_an_unplugged_one_does_not(hass, host):
    host.mount(host.home, "/dev/sda8", "8:8", "ext4", fsid=1)
    host.mount("/media/usb", "/dev/sdb1", "8:17", "ext4", fsid=2)
    entry = await _create_entry(hass, mountpoints=[host.home, "/media/usb"])
    [old] = [item for item in entry.runtime_data.engine.bindings if item["mountpoint"] == "/media/usb"]
    index = entry.runtime_data.engine.bindings.index(old)
    usb = host.disks.pop("/media/usb")
    await _measure(entry.runtime_data)
    assert _source(entry, index)["error"] == "source_unavailable"
    host.mount("/media/usb", "/dev/sdb1", "8:17", "ext4", fsid=3)
    await _measure(entry.runtime_data)
    other = _source(entry, index)
    assert (other["error"], other["forecast"]["reason"], other["current"]) == ("source_replaced", "source_replaced", None)
    # The old disk again: it simply goes on.
    host.disks["/media/usb"] = usb
    await _measure(entry.runtime_data)
    assert _source(entry, index)["error"] is None
    # The way out that the card describes: the disk stays selected and the options are submitted.
    host.mount("/media/usb", "/dev/sdb1", "8:17", "ext4", fsid=3)
    await _restart(hass, entry, host)
    assert _source(entry, index)["error"] == "source_replaced"
    await _select(hass, entry, host.home, "/media/usb")
    new = _source(entry, index)
    assert new["error"] is None and new["source"]["source_uuid"] != old["source_uuid"]


@pytest.mark.parametrize("fstype,device,fsid", [("nfs4", "nas:/tank/video", 0), ("cifs", "//nas/video", 0),
                                                ("ext4", "/dev/sdb1", 7)])
async def test_a_share_or_a_known_filesystem_may_have_another_size_after_a_new_mount(hass, host, fstype, device, fsid):
    host.mount("/media/a", device, "0:50", fstype, fsid=fsid)
    entry = await _create_entry(hass, mountpoints=["/media/a"])
    source = _source(entry)["source"]["source_uuid"]
    host.mount("/media/a", device, "0:61", fstype, blocks=1_000_010, fsid=fsid)
    await _measure(entry.runtime_data)
    after = _source(entry)
    assert (after["error"], after["source"]["source_uuid"]) == (None, source)
    await _select(hass, entry, "/media/a")
    assert _source(entry)["source"]["source_uuid"] == source


async def test_many_unselected_disks_keep_their_ids_and_a_lost_one_is_logged(hass, host, caplog):
    paths = [f"/mnt/d{index:02}" for index in range(35)]
    for index, path in enumerate(paths):
        host.mount(path, f"nas:/{index}", f"0:{index + 50}", "nfs4")
    entry = await _create_entry(hass, mountpoints=paths[:1])
    ids = {}
    for path in paths:
        await _select(hass, entry, path)
        ids[path] = _source(entry)["source"]["source_uuid"]
    await _select(hass, entry, paths[0])
    assert _source(entry)["source"]["source_uuid"] == ids[paths[0]]
    assert "is forgotten" not in caplog.text
    # Over the limit those without measurements and sensors go first, and nothing useful goes silently.
    useless = {**entry.options["unselected_bindings"][0], "source_uuid": "nothing left",
               "mountpoint": "/mnt/gone"}
    hass.config_entries.async_update_entry(entry, options={
        **entry.options, "unselected_bindings": [*entry.options["unselected_bindings"], useless]})
    await hass.async_block_till_done()
    with patch.object(bindings_module, "MAX_UNSELECTED", 34):
        await _select(hass, entry, paths[1])
    kept = [item["source_uuid"] for item in entry.options["unselected_bindings"]]
    assert "nothing left" not in kept and ids[paths[2]] in kept and "is forgotten" not in caplog.text
    with patch.object(bindings_module, "MAX_UNSELECTED", 33):
        await _select(hass, entry, paths[2])
    kept = [item["source_uuid"] for item in entry.options["unselected_bindings"]]
    assert len(kept) == 33 and caplog.text.count("is forgotten") == 1


async def test_removing_the_integration_removes_its_set_aside_files(hass, host):
    host.mount(host.home, "/dev/sda8", "8:8", "ext4", fsid=1)
    entry = await _create_entry(hass, mountpoints=[host.home])
    host.used = 950_000
    await _measure(entry.runtime_data)
    await hass.async_block_till_done()
    storage = host.manager._storage_path
    memory = storage / f"{DOMAIN}.{entry.entry_id}.notifications"
    memory.write_text("{damaged")
    await _measure(entry.runtime_data)
    await hass.async_block_till_done()
    assert list(storage.glob(f"{memory.name}.corrupt.*"))
    other = storage / "another_integration.corrupt.2026-12-01"
    other.write_text("not ours")
    assert await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()
    assert not list(storage.glob(f"{DOMAIN}.{entry.entry_id}.notifications*")) and other.exists()


HA_OS = {name: f"/supervisor/{name.strip('/')}" for name in ("/media", "/share", "/backup")}


@pytest.mark.parametrize("device,number,blocks", [("/dev/sda8", "8:8", 1_000_000), ("/dev/nvme0n1p8", "259:8", 3_000_000)])
async def test_the_other_folders_of_the_configuration_disk_go_on_after_a_new_installation(hass, host, device, number, blocks):
    def install(device, number, blocks, fsid):
        for path, root in {host.home: "/supervisor/homeassistant", **HA_OS}.items():
            host.mount(path, device, number, "ext4", root=root, blocks=blocks, fsid=fsid)

    install("/dev/sda8", "8:8", 1_000_000, 1)
    paths = [host.home, *HA_OS]
    entry = await _create_entry(hass, mountpoints=paths)
    ids, entities = [_source(entry, index)["source"]["source_uuid"] for index in range(4)], _entities(hass, entry)
    install(device, number, blocks, 2)
    await _restart(hass, entry, host)
    for _ in range(2):
        for index in range(4):
            assert (_source(entry, index)["error"], _source(entry, index)["source"]["source_uuid"]) == (None, ids[index])
            assert len({row["segment_id"] for row in _rows(entry, index)}) >= 2, "no forecast across the change"
        assert _entities(hass, entry) == entities
        await _select(hass, entry, *paths)


@pytest.mark.parametrize("case", ["usb in a container", "the same letter", "supervisor emergency", "share elsewhere"])
async def test_a_disk_that_is_not_mounted_is_not_another_disk(hass, host, case):
    """The empty folder on the system disk shows in its place: nothing to confirm, no second set of sensors."""
    system = ("/dev/sda1", "8:1") if case == "the same letter" else ("/dev/sda8", "8:8")
    host.mount(host.home, *(("/dev/sdb1", "8:17") if case == "the same letter" else system), "ext4", root="/data/ha", fsid=1)
    path, good, root = {
        "usb in a container": ("/media/usb", ("/dev/sdb1", "8:17", "ext4"), "/mnt/usb"),
        "the same letter": ("/media/usb", ("/dev/sda1", "8:1", "ext4"), "/mnt/usb"),
        "supervisor emergency": ("/media/nas", ("//nas/foto", "0:50", "cifs"), "/supervisor/emergency/nas"),
        "share elsewhere": ("/media/nas", ("nas:/foto", "0:50", "nfs4"), "/mnt/nas"),
    }[case]
    host.mount(path, *good, fsid=9, blocks=2_000_000)
    entry = await _create_entry(hass, mountpoints=[host.home, path])
    source, entities = _source(entry, 1)["source"]["source_uuid"], _entities(hass, entry)
    rows = len(_rows(entry, 1))
    host.mount(host.home, *system, "ext4", root="/data/ha", fsid=1)
    elsewhere = case == "share elsewhere"
    host.mount(path, *(("/dev/sdc1", "8:33") if elsewhere else system), "ext4", root=root, fsid=5 if elsewhere else 1)
    await _restart(hass, entry, host)
    assert _source(entry, 1)["error"] == "source_unavailable"
    await _select(hass, entry, host.home, path)
    assert (_source(entry, 1)["error"], _source(entry, 1)["source"]["source_uuid"]) == ("source_unavailable", source)
    host.mount(path, *good, fsid=9, blocks=2_000_000)
    await _restart(hass, entry, host)
    await _select(hass, entry, host.home, path)
    assert (_source(entry, 1)["error"], _source(entry, 1)["source"]["source_uuid"]) == (None, source)
    assert _entities(hass, entry) == entities and len(_rows(entry, 1)) > rows


async def test_another_folder_of_the_system_disk_is_a_change_to_confirm(hass, host):
    host.mount(host.home, "/dev/sda8", "8:8", "ext4", root="/ha", fsid=1)
    host.mount("/media/data", "/dev/sda8", "8:8", "ext4", root="/first", fsid=1)
    entry = await _create_entry(hass, mountpoints=[host.home, "/media/data"])
    source = _source(entry, 1)["source"]["source_uuid"]
    host.mount("/media/data", "/dev/sda8", "8:8", "ext4", root="/second", fsid=1)
    await _measure(entry.runtime_data)
    assert _source(entry, 1)["error"] == "source_replaced"
    await _select(hass, entry, host.home, "/media/data")
    assert _source(entry, 1)["error"] is None and _source(entry, 1)["source"]["source_uuid"] != source
