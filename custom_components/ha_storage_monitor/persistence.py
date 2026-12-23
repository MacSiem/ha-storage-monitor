"""Strict Store adapter with disk readback; never asks HA to repair corruption.

HA Store.async_save can log a WriteError without raising. async_load may rename a
corrupt file and return None. We therefore load strictly ourselves and verify the
physical envelope after each supported HA write. All disk I/O uses the executor.
This detects pre-existing conflicts, not an atomic CAS against external editors.
"""
from __future__ import annotations

import asyncio
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import stat

MAX_BYTES = 64 * 1024 * 1024


class PersistenceError(Exception):
    """A sanitized failure; preserve disk and prohibit this runtime's later saves."""


class NewerStoreError(PersistenceError):
    """The file was written by a newer version; it is kept as it is."""


class StoreWriteFailed(PersistenceError):
    """Nothing was written (for example no free space): the previous file is intact, try again later."""


def _pairs(items):
    result = {}
    for key, value in items:
        if key in result:
            raise ValueError("duplicate_key")
        result[key] = value
    return result


def _constant(value):
    raise ValueError("nonfinite_number")


def _versions(parsed):
    data = parsed.get("data")
    return (parsed.get("version"), parsed.get("minor_version"), data.get("version") if isinstance(data, dict) else None)


def _snapshot(path: Path, key: str):
    try:
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    except FileNotFoundError:
        return None, None
    try:
        with os.fdopen(fd, "rb") as handle:
            before = os.fstat(handle.fileno())
            if not stat.S_ISREG(before.st_mode) or before.st_size > MAX_BYTES:
                raise ValueError("invalid_store_file")
            raw = handle.read(MAX_BYTES+1)
            after = os.fstat(handle.fileno())
            if (len(raw) > MAX_BYTES or before.st_size != after.st_size
                    or before.st_mtime_ns != after.st_mtime_ns):
                raise ValueError("store_changed_during_read")
        parsed = json.loads(raw, object_pairs_hook=_pairs, parse_constant=_constant)
        if isinstance(parsed, dict) and parsed.get("key") == key and any(
                type(value) is int and value > 1 for value in _versions(parsed)):
            raise NewerStoreError("stored_file_newer")
        if (not isinstance(parsed, dict)
                or set(parsed) != {"version", "minor_version", "key", "data"}
                or type(parsed["version"]) is not int or parsed["version"] != 1
                or type(parsed["minor_version"]) is not int or parsed["minor_version"] != 1
                or parsed["key"] != key or not isinstance(parsed["data"], dict)):
            raise ValueError("invalid_store_envelope")
        identity = (after.st_dev, after.st_ino, hashlib.sha256(raw).hexdigest())
        return parsed["data"], identity
    except (OSError, ValueError, UnicodeError, TypeError, RecursionError) as err:
        raise PersistenceError("stored_file_rejected") from err


def read_payload(path, key):
    """(data, reason) of a small Store file of ours, whatever the version of its data.

    (None, None) without a file; a reason says why an existing one cannot be used,
    an OSError when it could not even be read. Read here and not with Store.async_load:
    Home Assistant lists .storage only when it starts, so for a file restored since
    then its Store says that there is none.
    """
    try:
        raw = Path(path).read_bytes()
    except FileNotFoundError:
        return None, None
    except OSError as err:
        return None, err
    try:
        stored = json.loads(raw, parse_constant=_constant)
    except (ValueError, RecursionError):
        return None, "it is not valid JSON"
    if not isinstance(stored, dict) or stored.get("key") != key or not isinstance(stored.get("data"), dict):
        return None, "it is not the file of this integration entry"
    return stored["data"], None


def set_aside(path):
    """Keep an unusable file next to the new one, like Home Assistant does; returns its path."""
    kept = f"{path}.corrupt.{datetime.now(timezone.utc):%Y-%m-%dT%H%M%S.%f}"
    os.rename(path, kept)
    return kept


def remove_set_aside(path):
    """Remove the copies that set_aside (or Home Assistant's own Store) kept of this file."""
    path = Path(path)
    for kept in path.parent.iterdir():
        if kept.name.startswith(f"{path.name}.corrupt."):
            kept.unlink(missing_ok=True)


def _json(value, depth=3):
    """One disk at a time: a single call for the whole history would stop every other thread."""
    if depth and type(value) is dict and all(type(key) is str for key in value):
        return "{" + ",".join(f"{json.dumps(key)}:{_json(item, depth-1)}" for key, item in value.items()) + "}"
    return json.dumps(value, allow_nan=False)


def _prepared(payload):
    """Validate the serialization and return a copy that nobody else holds."""
    raw = _json(payload)
    if len(raw.encode()) > MAX_BYTES-1024:
        raise ValueError("store_limit")
    return json.loads(raw, object_pairs_hook=_pairs)


def _compared(path, key, expected):
    actual, identity = _snapshot(path, key)
    return actual == expected, identity


class VerifiedStore:
    """Own one fixed integration Store path and serialize acknowledged writes."""

    def __init__(self, path, key, writer, executor):
        self._path, self._key = Path(path), key
        self._writer, self._executor = writer, executor
        self._identity = None
        self._loaded = self._failed = False
        self._lock = asyncio.Lock()

    async def load(self):
        if self._loaded or self._failed:
            raise PersistenceError("store_already_initialized")
        try:
            payload, self._identity = await self._executor(_snapshot, self._path, self._key)
            self._loaded = True
            return payload, self._identity is not None
        except NewerStoreError:
            self._failed = True
            raise
        except Exception as err:
            self._failed = True
            raise PersistenceError("stored_file_rejected") from err

    async def save(self, payload):
        if not self._loaded or self._failed:
            raise PersistenceError("store_unavailable")
        async with self._lock:
            if self._failed:
                raise PersistenceError("store_unavailable")
            try:
                # All of it outside the event loop. The caller hands the payload over
                # and must not change it any more; HA gets a copy of our own.
                expected = await self._executor(_prepared, payload)
                _, observed = await self._executor(_snapshot, self._path, self._key)
                if observed != self._identity:
                    raise PersistenceError("store_external_change")

                async def write_and_readback():
                    try:
                        await self._writer(expected)
                    except Exception as err:
                        # Only a file that is still the previous one may be tried again.
                        _, identity = await self._executor(_snapshot, self._path, self._key)
                        if identity == self._identity:
                            raise StoreWriteFailed("store_write_failed") from err
                        raise
                    same, identity = await self._executor(_compared, self._path, self._key, expected)
                    if identity == self._identity and not same:
                        # Home Assistant only logs a failed write (no space, read-only disk).
                        raise StoreWriteFailed("store_write_failed")
                    if not same or identity is None:
                        raise PersistenceError("store_write_not_confirmed")
                    self._identity = identity

                task = asyncio.create_task(write_and_readback())
                cancelled = False
                while not task.done():
                    try:
                        await asyncio.shield(task)
                    except asyncio.CancelledError:
                        # Every drain await stays shielded, including after a
                        # second cancellation. A running executor write must
                        # finish/read back before this owner releases its lock.
                        cancelled = True
                task.result()
                if cancelled:
                    raise asyncio.CancelledError
            except StoreWriteFailed:
                raise
            except BaseException:
                self._failed = True
                raise
