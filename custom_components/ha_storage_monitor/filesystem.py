"""Atomic, read-only samples of filesystems visible to the HA process.

Linux mountinfo is an allowlist, not a claim about Supervisor/host/NAS disks.
One statvfs call provides total, used and *available* free independently, using
the POSIX semantics also used by psutil. No external psutil version is required.
All functions run in the HA executor. No shell, recursive traversal or writes.
"""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import re
import stat as stat_mode
import time
from typing import Callable

_SKIP = frozenset({"proc", "sysfs", "tmpfs", "devtmpfs", "devpts", "cgroup",
                   "cgroup2", "securityfs", "debugfs", "tracefs", "pstore",
                   "mqueue", "hugetlbfs", "configfs", "fusectl", "autofs"})
_BINDING_KEYS = ("mountpoint", "root", "major_minor", "fstype", "device")
_OCTAL = re.compile(r"\\([0-7]{3})")
# Names the kernel gives out in the order in which disks appear: (kind, partition).
_NUMBERED = re.compile(r"/dev/(?:(sd|hd|vd|xvd)[a-z]+(\d*)|(nvme)\d+n\d+(?:p(\d+))?|(mmcblk)\d+(?:p(\d+))?)")
# Filesystems whose statvfs ID comes from their own UUID, not from the device number.
_OWN_ID = frozenset({"ext2", "ext3", "ext4", "btrfs"})
# The device of these is the name of a share (server and path), the same on every mount.
_NETWORK = frozenset({"nfs", "nfs4", "cifs", "smb3", "smbfs"})


class SourceUnavailable(Exception):
    """Source absent, unreadable or invalid. Messages never contain host paths."""


class SourceChanged(SourceUnavailable):
    """The filesystem changed during the reading; the next reading decides."""


class SourceReplaced(SourceChanged):
    """Another disk is in this place for good; require explicit source confirmation."""


def _unescape(value: str) -> str:
    return _OCTAL.sub(lambda match: chr(int(match.group(1), 8)), value)


def parse_mountinfo(text: str) -> dict[str, dict]:
    """Parse the process mount namespace; discard ambiguous and pseudo mounts."""
    result: dict[str, dict] = {}
    ambiguous: set[str] = set()
    for line in text.splitlines():
        try:
            left, right = line.split(" - ", 1)
            parts, fs = left.split(), right.split()
            if len(parts) < 6 or len(fs) < 3 or not parts[0].isdigit():
                continue
            mountpoint, root = _unescape(parts[4]), _unescape(parts[3])
            if (not mountpoint.startswith("/") or not root.startswith("/")
                    or "\x00" in mountpoint or fs[0] in _SKIP
                    or not re.fullmatch(r"\d+:\d+", parts[2])):
                continue
            if mountpoint in result or mountpoint in ambiguous:
                result.pop(mountpoint, None)
                ambiguous.add(mountpoint)
                continue
            result[mountpoint] = {
                "mountpoint": mountpoint, "root": root,
                "major_minor": parts[2], "fstype": fs[0],
                "device": _unescape(fs[1]), "mount_id": parts[0],
            }
        except (ValueError, IndexError):
            continue
    return result


def read_mounts() -> dict[str, dict]:
    """Return only the current process's Linux mounts."""
    try:
        return parse_mountinfo(Path("/proc/self/mountinfo").read_text(encoding="utf-8"))
    except (OSError, UnicodeError) as err:
        raise SourceUnavailable("mount_namespace_unavailable") from err


def _namespace() -> str:
    return os.readlink("/proc/self/ns/mnt")


def _binding_identity(mount: dict) -> tuple:
    return tuple(mount.get(key) for key in _BINDING_KEYS)


def _numbered(device):
    match = _NUMBERED.fullmatch(device) if isinstance(device, str) else None
    return tuple(part or "" for part in match.groups()) if match else None


def _same_place(saved: dict, seen: dict) -> bool:
    """Same mount point, root, type and device; a numbered disk may have another number or letter."""
    if any(not saved.get(key) or saved.get(key) != seen.get(key) for key in ("mountpoint", "root", "fstype")):
        return False
    device = saved.get("device")
    return bool(device) and (device == seen.get("device")
                             or _numbered(device) is not None and _numbered(device) == _numbered(seen.get("device")))


def _same_id(saved: str, seen: str) -> bool:
    """The kernel gives two 32-bit halves. glibc returns both, musl only the first one
    (with its sign), so another C library in the Home Assistant image is not another disk."""
    if saved == seen:
        return True
    try:
        left, right = int(saved, 16), int(seen, 16)
    except ValueError:
        return False
    one_half = any(value >> 32 in (0, 0xFFFFFFFF) for value in (left, right))
    return one_half and left & 0xFFFFFFFF == right & 0xFFFFFFFF


def _same_filesystem(saved: dict, seen: dict) -> bool:
    """Proven: both have an ID of their own and it is the same one."""
    return bool(saved.get("filesystem_id") and seen.get("filesystem_id")
                and _same_id(saved["filesystem_id"], seen["filesystem_id"]))


def other_filesystem(saved: dict, seen: dict) -> bool:
    """Proven: both have an ID of their own and the IDs differ."""
    return bool(saved.get("filesystem_id") and seen.get("filesystem_id")
                and not _same_id(saved["filesystem_id"], seen["filesystem_id"]))


def config_mountpoint(mountpoints, config_dir) -> str | None:
    """The mount point that holds the Home Assistant configuration. Compares paths only."""
    config_dir = (config_dir or "").rstrip("/") or "/"
    holding = [path for path in mountpoints
               if config_dir == path or config_dir.startswith(path.rstrip("/") + "/")]
    return max(holding, key=len, default=None)


def same_system_folder(saved: dict, seen: dict, system: dict | None) -> bool:
    """The same folder of the disk that holds the configuration (``system``), as /media and
    /backup of Home Assistant OS. Like the configuration it goes on after a new installation.
    A folder that was on another disk when last measured (``with_configuration`` False) does not.
    Saved before 5.4.7 means no answer: a selected folder goes on, see confirm_bindings for the others."""
    return bool(system and seen.get("major_minor") == system.get("major_minor") and saved.get("root") != "/"
                and saved.get("root") == seen.get("root") and saved.get("mountpoint") == seen.get("mountpoint")
                and saved.get("fstype") not in _NETWORK and saved.get("with_configuration") is not False)


def not_mounted(saved: dict, seen: dict) -> bool:
    """The saved disk is away and the folder it was mounted on shows through, not another disk.

    A container then sees that folder of another disk of the host, and the Supervisor puts
    a local folder in the place of a network share that does not answer. So what is seen is
    a folder (a root other than "/"), and what was saved had its own root. A saved folder
    /photos of a USB disk mounted on /mnt/usb shows as /mnt/usb/photos. Where the data also
    allow a deliberate change this says "away", because then the ID and the history stay.
    tests/ha_runtime/test_disk_table.py lists every case.
    """
    root, shown = saved.get("root"), seen.get("root")
    if shown == "/" or seen.get("fstype") in _NETWORK:
        return False
    if saved.get("fstype") in _NETWORK:
        return True
    same = _same_filesystem(saved, seen) or (
        not other_filesystem(saved, seen) and saved.get("total_bytes") in (None, seen.get("total_bytes"))
        and all(saved.get(key) == seen.get(key) for key in ("major_minor", "device")))
    # The root of a btrfs disk may be a subvolume, for example /@data.
    return not same and shown != root and (
        root == "/" or saved.get("fstype") == "btrfs" or bool(root) and shown.endswith(root))


def same_binding(saved: dict, seen: dict) -> bool:
    return _binding_identity(saved) == _binding_identity(seen)


def same_disk(saved: dict, seen: dict) -> bool:
    """The saved disk under a new device number (USB plugged in again, NFS mounted again).

    The place must be the same and the filesystem's own ID must not differ. The same
    ID or the same network share is enough: it may have been made bigger, and a share
    may report another size each time. Anything else must have the same size to the
    byte; without an ID (exFAT, NTFS, XFS) another disk of exactly the same type and
    size in the same place cannot be told apart.
    """
    if not _same_place(saved, seen) or other_filesystem(saved, seen):
        return False
    return (_same_filesystem(saved, seen) or saved["fstype"] in _NETWORK
            or saved.get("total_bytes") is not None and saved["total_bytes"] == seen.get("total_bytes"))


def same_unselected(saved: dict, seen: dict) -> bool:
    """A disk that was unselected and is selected again gets its ID and history back.

    An unchanged number is not enough for a numbered disk: another USB stick gets
    the same one. Its size or its own ID has to agree as well.
    """
    if not same_binding(saved, seen):
        return same_disk(saved, seen)
    return not other_filesystem(saved, seen) and (
        _numbered(saved.get("device")) is None or saved.get("total_bytes") in (None, seen.get("total_bytes"))
        or _same_filesystem(saved, seen))


def _runtime_identity(mount: dict, device: int, namespace: str) -> str:
    payload = [_binding_identity(mount), mount["mount_id"], device, namespace]
    return hashlib.sha256(json.dumps(payload, ensure_ascii=True).encode()).hexdigest()


def sample_source(binding: dict, *, read_mounts: Callable = read_mounts,
                  stat: Callable = os.stat, statvfs: Callable = os.statvfs,
                  clock: Callable = time.time, namespace: Callable = _namespace) -> dict:
    """Sample one confirmed enumerated mount, fenced before/after the syscall.

    Binding equality deliberately excludes ephemeral mount ID. The sample's
    runtime identity includes it (and namespace/st_dev), so a remount during one
    run cannot silently extend a forecasting segment. It changes on every restart;
    the runtime decides separately whether a stored segment goes on. This is *not*
    a physical disk UUID and must not be presented as one.

    The same disk under a new device number is accepted (same_disk); ``binding``
    in the result is what is mounted now, so that the runtime starts a new segment.

    With ``config_dir`` in the binding, the disk that holds the Home Assistant
    configuration is always accepted. There is exactly one, the configuration came
    with it or was restored to it, so after a new installation of the system (a new
    filesystem ID) or a move to another disk it is still the same thing to watch. The same
    goes for the other folders of that disk (same_system_folder).
    """
    try:
        path = binding.get("mountpoint")
        mounts = read_mounts()
        before = mounts.get(path)
        system = mounts.get(config_mountpoint(mounts, binding["config_dir"])) if "config_dir" in binding else None
        if before is None:
            raise SourceUnavailable("source_not_mounted")
        unchanged = same_binding(binding, before)
        home = system is before or same_system_folder(binding, before, system)
        namespace_before = namespace()
        stat_before = stat(path)
        if not stat_mode.S_ISDIR(stat_before.st_mode):
            raise SourceUnavailable("source_not_directory")
        device_before = stat_before.st_dev
        identity = _runtime_identity(before, device_before, namespace_before)
        usage = statvfs(path)
        measured_at = clock()
        after = read_mounts().get(path)
        namespace_after = namespace()
        stat_after = stat(path)
        if not stat_mode.S_ISDIR(stat_after.st_mode):
            raise SourceChanged("source_changed_during_sample")
        device_after = stat_after.st_dev
        if after is None or _runtime_identity(after, device_after, namespace_after) != identity:
            raise SourceChanged("source_changed_during_sample")
        values = (usage.f_blocks, usage.f_bfree, usage.f_bavail, usage.f_frsize)
        if any(type(value) is not int for value in values):
            raise SourceUnavailable("invalid_capacity")
        blocks, free_blocks, available_blocks, block_size = values
        if not (blocks > 0 and block_size > 0
                and 0 <= available_blocks <= free_blocks <= blocks):
            raise SourceUnavailable("invalid_capacity")
        total = blocks * block_size
        used = (blocks - free_blocks) * block_size
        free = available_blocks * block_size
        own_id = getattr(usage, "f_fsid", None) if before["fstype"] in _OWN_ID else None
        own_id = f"{own_id:x}" if type(own_id) is int and own_id else None
        seen = {**before, "total_bytes": total, "filesystem_id": own_id}
        # Another disk must not go on with this history, also when it got the same number.
        if not home and (other_filesystem(binding, seen) or not unchanged and not same_disk(binding, seen)):
            if not_mounted(binding, seen):
                raise SourceUnavailable("source_not_mounted")
            raise SourceReplaced("source_binding_changed")
        return {"timestamp": measured_at, "identity": identity,
                "total_bytes": total, "used_bytes": used, "free_bytes": free,
                "reserved_bytes": total - used - free,
                "free_semantics": "available_to_process",
                "scope": "ha_process_filesystem", "filesystem_id": own_id,
                "binding": {**{key: before[key] for key in _BINDING_KEYS}, **({
                    "with_configuration": before["major_minor"] == system["major_minor"]} if system else {})}}
    except SourceUnavailable:
        raise
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as err:
        raise SourceUnavailable("filesystem_read_failed") from err


def enumerate_sources() -> list[dict]:
    """Discover readable mounts; no arbitrary paths and no guessed entity names."""
    sources = []
    for binding in read_mounts().values():
        try:
            sample = sample_source(binding)
        except SourceUnavailable:
            continue
        sources.append({**binding, "scope": sample["scope"],
                        "identity_quality": "process_mount_namespace",
                        "total_bytes": sample["total_bytes"], "filesystem_id": sample["filesystem_id"]})
    return sorted(sources, key=lambda source: source["mountpoint"])
