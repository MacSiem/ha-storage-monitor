"""One table of what may be in the place of a selected disk, and how the user gets out of every state.

State           Now                       Submit the options       The old disk is back
goes on         measured, the same ID     the same ID              the same ID
away            source_unavailable        the same ID, waits       goes on by itself
                (unselect, submit and select again: what is there now gets a new ID)
replaced        source_replaced           new ID, measured         submit: the old ID and history
Rows marked (?) cannot be told from another case; they take the answer that keeps the history.
"""
import pytest

from test_real_disks import _entities, _restart, _rows, _source, host  # noqa: F401 - fixture
from test_ha_integration import _create_entry, _select
from test_real_store import hass_storage  # noqa: F401 - fixture

PLACE = "/media/x"
ON, AWAY, REPLACED = "goes on", "away", "replaced"
SYSTEM, SYSTEM_B = ("/dev/sda8", "8:8", "ext4"), ("/dev/sdb8", "8:24", "ext4")
NVME = ("/dev/nvme0n1p8", "259:8", "ext4")


def system(root, fsid=1, disk=SYSTEM, blocks=1_000_000):
    return {"disk": disk, "root": root, "fsid": fsid, "blocks": blocks, "system": True}


def usb(root="/", letter="b", fsid=9, fstype="ext4", blocks=2_000_000):
    return {"disk": (f"/dev/sd{letter}1", f"8:{(ord(letter) - 97) * 16 + 1}", fstype), "root": root, "fsid": fsid, "blocks": blocks}


def nas(name="//nas/photos", number="0:50", fstype="cifs", root="/"):
    return {"disk": (name, number, fstype), "root": root}


def disk(device, number, fstype, root="/", **facts):
    return {"disk": (device, number, fstype), "root": root, **facts}


NOTHING = None
WHOLE, FOLDER, USB, SUB, NAS = system("/"), system("/srv/media"), usb(), usb("/photos"), nas()
EXFAT, BTRFS = usb(fstype="exfat", fsid=0), {**usb("/@data", fstype="btrfs"), "disk": ("/dev/sdb1", "0:45", "btrfs")}
BTRFS_SYSTEM = ("/dev/sda3", "0:33", "btrfs")
BTRFS_FOLDER = system("/root/srv/media", 5, BTRFS_SYSTEM)
NTFS, ZFS = disk("/dev/sdb1", "8:17", "fuseblk"), disk("tank/media", "0:44", "zfs")
POOL, POOL_FOLDER = disk("pool", "0:55", "fuse.mergerfs"), disk("pool", "0:55", "fuse.mergerfs", "/video")
LUKS, NFS_FOLDER = disk("/dev/mapper/usb", "253:3", "ext4", fsid=9), nas("nas:/v", fstype="nfs4", root="/video")
# saved, seen, state with the configuration on the system disk, state with it on another disk
TABLE = {
    # The whole system disk, for example /mnt/data:/data.
    "whole system: the same": (WHOLE, WHOLE, ON, ON),
    "whole system: nothing": (WHOLE, NOTHING, AWAY, AWAY),
    "whole system: other letter": (WHOLE, system("/", disk=SYSTEM_B), ON, ON),
    "whole system: reinstalled": (WHOLE, system("/", fsid=2), REPLACED, REPLACED),
    "whole system: moved to a bigger disk": (WHOLE, system("/", 2, NVME, 3_000_000), REPLACED, REPLACED),
    "whole system: a folder of it": (WHOLE, FOLDER, REPLACED, REPLACED),
    "whole system: reinstalled, a folder of it (?)": (WHOLE, system("/srv/media", fsid=2), AWAY, AWAY),
    "whole system: a usb disk": (WHOLE, USB, REPLACED, REPLACED),
    "whole system: a share": (WHOLE, NAS, REPLACED, REPLACED),
    # A folder of the system disk.
    "folder: the same": (FOLDER, FOLDER, ON, ON),
    "folder: nothing": (FOLDER, NOTHING, AWAY, AWAY),
    "folder: other letter": (FOLDER, system("/srv/media", disk=SYSTEM_B), ON, ON),
    "folder: reinstalled": (FOLDER, system("/srv/media", fsid=2), ON, REPLACED),
    "folder: moved to a bigger disk": (FOLDER, system("/srv/media", 2, NVME, 3_000_000), ON, REPLACED),
    "folder: other path": (FOLDER, system("/data/media"), REPLACED, REPLACED),
    "folder: longer path on the same filesystem": (FOLDER, system("/old/srv/media"), REPLACED, REPLACED),
    "folder: reinstalled, other path": (FOLDER, system("/data/media", fsid=2), REPLACED, REPLACED),
    "folder: moved to a bigger disk, other path": (FOLDER, system("/data/media", 2, NVME, 3_000_000), REPLACED, REPLACED),
    "folder: reinstalled, longer path (?)": (FOLDER, system("/old/srv/media", fsid=2), AWAY, AWAY),
    "folder: reinstalled, /media is now /data/media (?)": (system("/media"), system("/data/media", fsid=2), AWAY, AWAY),
    "folder: whole system disk": (FOLDER, WHOLE, REPLACED, REPLACED),
    "folder: a usb disk": (FOLDER, USB, REPLACED, REPLACED),
    "folder: a share": (FOLDER, NAS, REPLACED, REPLACED),
    # btrfs as the system disk.
    "btrfs folder: other number": (BTRFS_FOLDER, system("/root/srv/media", 5, ("/dev/sda3", "0:27", "btrfs")), ON, ON),
    "btrfs folder: other path": (BTRFS_FOLDER, system("/root/data/video", 5, BTRFS_SYSTEM), REPLACED, REPLACED),
    "btrfs folder: reinstalled": (BTRFS_FOLDER, system("/root/srv/media", 6, BTRFS_SYSTEM), ON, REPLACED),
    "btrfs folder: reinstalled, other path (?)": (BTRFS_FOLDER, system("/root/data/video", 6, BTRFS_SYSTEM), AWAY, AWAY),
    "btrfs whole system: reinstalled": (system("/", 5, BTRFS_SYSTEM), system("/", 6, BTRFS_SYSTEM), REPLACED, REPLACED),
    # A whole USB disk.
    "usb: the same": (USB, USB, ON, ON),
    "usb: nothing": (USB, NOTHING, AWAY, AWAY),
    "usb: other letter": (USB, usb(letter="c"), ON, ON),
    "usb: not mounted": (USB, system("/mnt/usb"), AWAY, AWAY),
    "usb: not mounted, the system disk took its letter (?)": (
        usb(letter="a"), system("/mnt/usb", disk=("/dev/sda1", "8:1", "ext4")), AWAY, AWAY),
    "usb: a folder on purpose (?)": (USB, FOLDER, AWAY, AWAY),
    "usb: another usb disk": (USB, usb(fsid=10, blocks=3_000_000), REPLACED, REPLACED),
    "usb: another usb disk, other letter": (USB, usb(letter="c", fsid=10), REPLACED, REPLACED),
    "usb: a share": (USB, NAS, REPLACED, REPLACED),
    "exfat: not mounted": (EXFAT, system("/mnt/usb"), AWAY, AWAY),
    "exfat: another usb disk": (EXFAT, usb(letter="c", fsid=0, fstype="exfat", blocks=3_000_000), REPLACED, REPLACED),
    "btrfs subvolume: not mounted": (BTRFS, system("/mnt/usb"), AWAY, AWAY),
    "btrfs subvolume: another disk": (BTRFS, {**BTRFS, "fsid": 10}, REPLACED, REPLACED),
    "usb: not mounted, the system disk is btrfs": (USB, system("/root/mnt/usb", 5, BTRFS_SYSTEM), AWAY, AWAY),
    # Other kinds of disks: NTFS (fuse), ZFS, mergerfs, LVM and LUKS.
    "ntfs: not mounted": (NTFS, system("/mnt/usb"), AWAY, AWAY),
    "ntfs: other letter": (NTFS, disk("/dev/sdc1", "8:33", "fuseblk"), ON, ON),
    "ntfs: another disk": (NTFS, disk("/dev/sdc1", "8:33", "fuseblk", blocks=3_000_000), REPLACED, REPLACED),
    "zfs: not mounted": (ZFS, system("/tank/media"), AWAY, AWAY),
    "zfs: other number": (ZFS, disk("tank/media", "0:61", "zfs"), ON, ON),
    "zfs: other number and size": (ZFS, disk("tank/media", "0:61", "zfs", blocks=3_000_000), REPLACED, REPLACED),
    "mergerfs: not mounted": (POOL, system("/mnt/pool"), AWAY, AWAY),
    "mergerfs folder: not mounted": (POOL_FOLDER, system("/mnt/pool/video"), AWAY, AWAY),
    "luks: not mounted": (LUKS, system("/mnt/usb"), AWAY, AWAY),
    "luks: other number": (LUKS, disk("/dev/mapper/usb", "253:5", "ext4", fsid=9), ON, ON),
    "luks: another disk": (LUKS, disk("/dev/mapper/usb", "253:3", "ext4", fsid=10), REPLACED, REPLACED),
    # A folder of a USB disk, for example /mnt/usb/photos:/media/x.
    "usb folder: the same": (SUB, SUB, ON, ON),
    "usb folder: nothing": (SUB, NOTHING, AWAY, AWAY),
    "usb folder: other letter": (SUB, usb("/photos", letter="c"), ON, ON),
    "usb folder: not mounted": (SUB, system("/mnt/usb/photos"), AWAY, AWAY),
    "usb folder: other folder": (SUB, usb("/music"), REPLACED, REPLACED),
    "usb folder: another usb disk": (SUB, usb("/photos", fsid=10), REPLACED, REPLACED),
    "usb folder: the same path of the system disk": (usb("/media"), system("/media"), REPLACED, REPLACED),
    "usb folder: the whole disk": (SUB, USB, REPLACED, REPLACED),
    "usb folder: a share": (SUB, NAS, REPLACED, REPLACED),
    # A network share.
    "share: the same": (NAS, NAS, ON, ON),
    "share: nothing": (NAS, NOTHING, AWAY, AWAY),
    "share: mounted again": (NAS, nas(number="0:61"), ON, ON),
    "share: emergency folder of the Supervisor": (NAS, system("/supervisor/emergency/x"), AWAY, AWAY),
    "share: not mounted": (NAS, system("/mnt/nas"), AWAY, AWAY),
    "share folder: mounted again": (NFS_FOLDER, nas("nas:/v", "0:61", "nfs4", "/video"), ON, ON),
    "share folder: not mounted": (NFS_FOLDER, system("/mnt/nas/video"), AWAY, AWAY),
    "share folder: other folder": (NFS_FOLDER, nas("nas:/v", fstype="nfs4", root="/music"), REPLACED, REPLACED),
    "share: another share": (NAS, nas("//nas/music"), REPLACED, REPLACED),
    "share: another protocol": (NAS, nas("nas:/photos", fstype="nfs4"), REPLACED, REPLACED),
    "share: a usb disk": (NAS, USB, REPLACED, REPLACED),
    "share: a usb folder (?)": (NAS, SUB, AWAY, AWAY),
    "share: whole system disk": (NAS, WHOLE, REPLACED, REPLACED),
}


def _put(host, what, home):
    """What Home Assistant sees at PLACE; a configuration on the system disk goes with that disk."""
    if home == "system disk":
        here = what if what and what.get("system") else SYSTEM_HOME
        host.mount(host.home, *here["disk"], root="/supervisor/homeassistant", fsid=here["fsid"], blocks=here["blocks"])
    else:
        host.mount(host.home, "/dev/sde2", "8:66", "ext4", root="/homeassistant", fsid=77)
    host.disks.pop(PLACE, None)
    if what:
        host.mount(PLACE, *what["disk"], root=what["root"], fsid=what.get("fsid", 0), blocks=what.get("blocks", 5_000_000))


SYSTEM_HOME = system("/")


@pytest.mark.parametrize("home", ["system disk", "another disk"])
@pytest.mark.parametrize("case", TABLE)
async def test_what_is_in_the_place_of_a_selected_disk(hass, host, case, home):  # noqa: F811
    saved, seen, *states = TABLE[case]
    state = states[home != "system disk"]

    def now():
        item = _source(entry, 1)
        return item["error"], item["source"]["source_uuid"]

    async def put(what):
        _put(host, what, home)
        await _restart(hass, entry, host)

    _put(host, saved, home)
    entry = await _create_entry(hass, mountpoints=[host.home, PLACE])
    _error, source = now()
    entities, first = _entities(hass, entry), {row["sample_id"] for row in _rows(entry, 1)}
    assert _error is None and first

    await put(seen)
    assert now() == ({ON: None, AWAY: "source_unavailable", REPLACED: "source_replaced"}[state], source)
    await _select(hass, entry, host.home, PLACE)
    error, submitted = now()
    assert error == ("source_unavailable" if state == AWAY else None)
    assert (submitted == source) == (state != REPLACED)
    if state != REPLACED:
        assert _entities(hass, entry) == entities, "no second set of sensors"
        await put(saved)
        assert now() == (None, source), "back without any step"
        assert first <= {row["sample_id"] for row in _rows(entry, 1)}
    if state == AWAY:
        # The way out when it never comes back.
        await put(seen)
        await _select(hass, entry, host.home)
        if seen:
            await _select(hass, entry, host.home, PLACE)
            error, other = now()
            assert error is None and other != source, "what is there now is measured"
    if state != ON:
        # Back after something else was measured in its place.
        await put(saved)
        await _select(hass, entry, host.home, PLACE)
        assert now() == (None, source)
        assert first <= {row["sample_id"] for row in _rows(entry, 1)}


# An unselected folder saved before 5.4.7, without with_configuration: which disk it was on is not known.
# saved, the key is there, what is in its place when it is selected again, the old ID and history come back
UNSELECTED = {
    "usb folder, the system disk has the same path and root": (usb("/srv/media"), False, FOLDER, False),
    "system folder, unchanged": (FOLDER, False, FOLDER, True),
    "system folder, reinstalled": (FOLDER, False, system("/srv/media", fsid=2), False),
    "system folder measured by 5.4.7, reinstalled": (FOLDER, True, system("/srv/media", fsid=2), True),
}


@pytest.mark.parametrize("case", UNSELECTED)
async def test_an_unselected_folder_saved_before_5_4_7(hass, host, case):  # noqa: F811
    saved, known, seen, back = UNSELECTED[case]
    _put(host, saved, "system disk")
    entry = await _create_entry(hass, mountpoints=[host.home, PLACE])
    source = _source(entry, 1)["source"]["source_uuid"]
    await _select(hass, entry, host.home)
    [kept] = entry.options["unselected_bindings"]
    assert "with_configuration" in kept, "the first measurement saves it"
    if not known:
        kept = {key: value for key, value in kept.items() if key != "with_configuration"}
        hass.config_entries.async_update_entry(entry, options={**entry.options, "unselected_bindings": [kept]})
        await hass.async_block_till_done()
    _put(host, seen, "system disk")
    await _restart(hass, entry, host)
    await _select(hass, entry, host.home, PLACE)
    assert _source(entry, 1)["error"] is None
    assert (_source(entry, 1)["source"]["source_uuid"] == source) is back


@pytest.mark.parametrize("seen", [system("/mnt/usb"), NOTHING], ids=["its folder shows", "nothing"])
async def test_the_only_selected_disk_does_not_come_back(hass, host, seen):  # noqa: F811
    """At least one place stays selected: the form says so, and the way out leads over another place."""
    _put(host, USB, "system disk")
    entry = await _create_entry(hass, mountpoints=[PLACE])
    source = _source(entry)["source"]["source_uuid"]
    _put(host, seen, "system disk")
    await _restart(hass, entry, host)
    assert _source(entry)["error"] == "source_unavailable"
    form = await hass.config_entries.options.async_init(entry.entry_id)
    answer = {"mountpoints": [], "show_panel": True, "native_forecast": False}
    form = await hass.config_entries.options.async_configure(form["flow_id"], answer)
    assert (form["type"], form["errors"]) == ("form", {"base": "nothing_selected"})
    done = await hass.config_entries.options.async_configure(form["flow_id"], {**answer, "mountpoints": [host.home]})
    assert done["type"] == "create_entry"
    await hass.async_block_till_done()
    if seen:
        await _select(hass, entry, PLACE)
        assert _source(entry)["error"] is None and _source(entry)["source"]["source_uuid"] != source
        await _select(hass, entry, host.home)
    _put(host, USB, "system disk")
    await _select(hass, entry, PLACE)
    assert (_source(entry)["error"], _source(entry)["source"]["source_uuid"]) == (None, source)
