"""User confirmation binds only currently enumerated, unambiguous sources."""
from __future__ import annotations

from uuid import uuid4

from .filesystem import (config_mountpoint, not_mounted, other_filesystem, same_disk, same_system_folder,
                         same_unselected)

_KEYS = ("mountpoint", "root", "major_minor", "fstype", "device")
# Size and own ID of the filesystem: they tell a returned disk from another one.
_FACTS = ("total_bytes", "filesystem_id")
# About 300 bytes each in the configuration entry.
MAX_UNSELECTED = 128


class NothingSelected(ValueError):
    """The administrator unselected the only place."""


def _one(items):
    items = list(items)
    return items[0] if len(items) == 1 else None


def confirm_bindings(inventory, selected, previous, unselected=(), config_dir=None):
    """Preserve a confirmed logical ID only while its source identity matches.

    A saved disk that is not connected now keeps its binding (and its history)
    for as long as the administrator leaves it selected. ``unselected`` are the
    bindings of disks that were selected before: the same disk gets its ID back.
    A binding that is kept is returned as saved; the runtime notices a new device
    number itself, starts a new segment and saves the number. The disk that holds the
    configuration (``config_dir``) keeps its ID whatever it is now, see sample_source.
    A selected disk whose mount folder is all that is seen now (not_mounted) is not connected.
    """
    if not selected:
        raise NothingSelected("no_source_selected")
    if (not isinstance(selected, (list, tuple)) or len(selected) > 32
            or any(not isinstance(path, str) for path in selected)
            or len(set(selected)) != len(selected)):
        raise ValueError("invalid_source_selection")
    by_path = {}
    for item in inventory:
        path = item["mountpoint"]
        if path in by_path:
            raise ValueError("ambiguous_source_inventory")
        by_path[path] = item
    system = by_path.get(config_mountpoint(by_path, config_dir)) if config_dir else None
    output = []
    for path in selected:
        item = by_path.get(path)
        if item is None:
            absent = [old for old in previous if old.get("mountpoint") == path]
            if len(absent) != 1:
                raise ValueError("source_not_available")
            output.append(dict(absent[0]))
            continue
        identity = tuple(item.get(key) for key in _KEYS)
        if any(not isinstance(value, str) or not value for value in identity):
            raise ValueError("invalid_source_identity")
        if item is system:
            old = next((saved for saved in (*previous, *reversed(unselected)) if saved.get("mountpoint") == path), None)
        else:
            old = (_one(saved for saved in previous if tuple(saved.get(key) for key in _KEYS) == identity
                        and not other_filesystem(saved, item))
                   or _one(saved for saved in previous if same_disk(saved, item))
                   # An unselected folder is taken for the folder of this disk only when that
                   # was measured: without with_configuration it may have been on a USB disk.
                   or next((saved for saved in (*previous, *(old for old in reversed(unselected)
                                                             if old.get("with_configuration")))
                            if same_system_folder(saved, item, system)), None)
                   or next((saved for saved in reversed(unselected) if same_unselected(saved, item)), None)
                   or _one(saved for saved in previous if saved.get("mountpoint") == path
                           and not_mounted(saved, item)))
        output.append({**old, "label": path} if old else {
            **{key: item[key] for key in _KEYS},
            **{key: item[key] for key in _FACTS if item.get(key) is not None},
            "source_uuid": uuid4().hex, "binding_revision": "1", "label": path})
    return output


def unselected_bindings(bindings, previous, unselected, in_use=None):
    """What to remember for the next selection: every disk selected once and not now, the latest last.

    Over the limit the oldest ones go, first those not in ``in_use`` (the IDs that
    still have measurements or sensors; None when that is not known).
    """
    selected = {binding["source_uuid"] for binding in bindings}
    kept = {}
    for binding in (*unselected, *previous):
        if binding["source_uuid"] not in selected:
            kept.pop(binding["source_uuid"], None)
            kept[binding["source_uuid"]] = dict(binding)
    removable = [] if in_use is None else [source for source in kept if source not in in_use]
    order = [*removable, *(source for source in kept if source not in removable)]
    for source in order[:max(0, len(kept) - MAX_UNSELECTED)]:
        del kept[source]
    return list(kept.values())
