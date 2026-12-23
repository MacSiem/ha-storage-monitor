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
    return {"disk": disk, "root": root, "fsid": fsid, "blocks": blocks}


def usb(root="/", letter="b", fsid=9, fstype="ext4", blocks=2_000_000):
    return {"disk": (f"/dev/sd{letter}1", f"8:{(ord(letter) - 97) * 16 + 1}", fstype), "root": root, "fsid": fsid, "blocks": blocks}


def nas(name="//nas/photos", number="0:50", fstype="cifs"):
    return {"disk": (name, number, fstype), "root": "/"}


NOTHING = None
WHOLE, FOLDER, USB, SUB, NAS = system("/"), system("/srv/media"), usb(), usb("/photos"), nas()
EXFAT, BTRFS = usb(fstype="exfat", fsid=0), {**usb("/@data", fstype="btrfs"), "disk": ("/dev/sdb1", "0:45", "btrfs")}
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
    "folder: whole system disk": (FOLDER, WHOLE, REPLACED, REPLACED),
    "folder: a usb disk": (FOLDER, USB, REPLACED, REPLACED),
    "folder: a share": (FOLDER, NAS, REPLACED, REPLACED),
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
    # A folder of a USB disk, for example /mnt/usb/photos:/media/x.
    "usb folder: the same": (SUB, SUB, ON, ON),
    "usb folder: nothing": (SUB, NOTHING, AWAY, AWAY),
    "usb folder: other letter": (SUB, usb("/photos", letter="c"), ON, ON),
    "usb folder: not mounted": (SUB, system("/mnt/usb/photos"), AWAY, AWAY),
    "usb folder: other folder": (SUB, usb("/music"), REPLACED, REPLACED),
    "usb folder: another usb disk": (SUB, usb("/photos", fsid=10), REPLACED, REPLACED),
    "usb folder: the whole disk": (SUB, USB, REPLACED, REPLACED),
    "usb folder: a share": (SUB, NAS, REPLACED, REPLACED),
    # A network share.
    "share: the same": (NAS, NAS, ON, ON),
    "share: nothing": (NAS, NOTHING, AWAY, AWAY),
    "share: mounted again": (NAS, nas(number="0:61"), ON, ON),
    "share: emergency folder of the Supervisor": (NAS, system("/supervisor/emergency/x"), AWAY, AWAY),
    "share: not mounted": (NAS, system("/mnt/nas"), AWAY, AWAY),
    "share: another share": (NAS, nas("//nas/music"), REPLACED, REPLACED),
    "share: another protocol": (NAS, nas("nas:/photos", fstype="nfs4"), REPLACED, REPLACED),
    "share: a usb disk": (NAS, USB, REPLACED, REPLACED),
    "share: a usb folder (?)": (NAS, SUB, AWAY, AWAY),
    "share: whole system disk": (NAS, WHOLE, REPLACED, REPLACED),
}


def _put(host, what, home):
    """What Home Assistant sees at PLACE; a configuration on the system disk goes with that disk."""
    if home == "system disk":
        of_system = what and what["root"].startswith("/") and what["disk"][0] in ("/dev/sda8", "/dev/sdb8", "/dev/nvme0n1p8", "/dev/sda1")
        disk = what if of_system and what["fsid"] != 9 else SYSTEM_HOME
        host.mount(host.home, *disk["disk"], root="/supervisor/homeassistant", fsid=disk["fsid"], blocks=disk["blocks"])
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
