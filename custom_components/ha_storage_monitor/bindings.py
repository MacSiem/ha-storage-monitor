"""User confirmation binds only currently enumerated, unambiguous sources."""
from __future__ import annotations

from uuid import uuid4

from .filesystem import other_filesystem, same_disk, same_unselected

_KEYS = ("mountpoint", "root", "major_minor", "fstype", "device")
# Size and own ID of the filesystem: they tell a returned disk from another one.
_FACTS = ("total_bytes", "filesystem_id")
MAX_UNSELECTED = 32


def _one(items):
    items = list(items)
    return items[0] if len(items) == 1 else None


def confirm_bindings(inventory, selected, previous, unselected=()):
    """Preserve a confirmed logical ID only while its source identity matches.

    A saved disk that is not connected now keeps its binding (and its history)
    for as long as the administrator leaves it selected. ``unselected`` are the
    bindings of disks that were selected before: the same disk gets its ID back.
    A binding that is kept is returned as saved; the runtime notices a new device
    number itself, starts a new segment and saves the number.
    """
    if (not isinstance(selected, (list, tuple)) or not 1 <= len(selected) <= 32
            or any(not isinstance(path, str) for path in selected)
            or len(set(selected)) != len(selected)):
        raise ValueError("invalid_source_selection")
    by_path = {}
    for item in inventory:
        path = item["mountpoint"]
        if path in by_path:
            raise ValueError("ambiguous_source_inventory")
        by_path[path] = item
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
        old = (_one(saved for saved in previous if tuple(saved.get(key) for key in _KEYS) == identity
                    and not other_filesystem(saved, item))
               or _one(saved for saved in previous if same_disk(saved, item))
               or next((saved for saved in reversed(unselected) if same_unselected(saved, item)), None))
        output.append({**old, "label": path} if old else {
            **{key: item[key] for key in _KEYS},
            **{key: item[key] for key in _FACTS if item.get(key) is not None},
            "source_uuid": uuid4().hex, "binding_revision": "1", "label": path})
    return output


def unselected_bindings(bindings, previous, unselected):
    """What to remember for the next selection: every disk selected once and not now, the latest last."""
    selected = {binding["source_uuid"] for binding in bindings}
    kept = {}
    for binding in (*unselected, *previous):
        if binding["source_uuid"] not in selected:
            kept.pop(binding["source_uuid"], None)
            kept[binding["source_uuid"]] = dict(binding)
    return list(kept.values())[-MAX_UNSELECTED:]
