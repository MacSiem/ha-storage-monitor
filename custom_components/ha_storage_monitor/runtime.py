"""Serialized backend lifecycle and durable history, independent of HA imports.

HA supplies an executor-backed sampler and Store.async_save. Reads never sample
or save. A write that changed nothing on disk (no free space) keeps measuring in
memory and is tried again; any other Store failure is latched for this runtime.
Stop never flushes an empty replacement. An acknowledged async_save is not a claim of hardware fsync.
"""
from __future__ import annotations

import asyncio
import copy
from functools import partial
import math
import time
from uuid import uuid4

from .filesystem import SourceReplaced, other_filesystem, same_binding
from .model import MAX_GAP_SECONDS, FutureClockError, History, Sample, ValidationError, dump_store, forecast, history_window, load_store
from .persistence import StoreWriteFailed

MAX_SOURCES = 32
MAX_STORED_SOURCES = 64
MAX_FAILURES = 128
SAMPLE_SECONDS = 1800
# The 30 minute timer and the clock do not agree to the millisecond.
TIMER_TOLERANCE = 60


class RuntimeUnavailable(Exception):
    """Sanitized machine-readable failure, safe for API and native sensors."""


async def _here(function, *args):
    return function(*args)


def _payload(histories, failures):
    return {"version": 1, "history": dump_store(histories), "failures": failures}


class StorageRuntime:
    """Owns source segments, bounded histories and the single persistence writer."""

    def __init__(self, bindings, sampler, save, *, clock=time.time, executor=_here):
        if not isinstance(bindings, (tuple, list)) or not 1 <= len(bindings) <= MAX_SOURCES:
            raise ValueError("invalid_source_bindings")
        self.bindings = copy.deepcopy(bindings)
        identifiers = set()
        for binding in self.bindings:
            for key in ("source_uuid", "binding_revision", "mountpoint"):
                if not isinstance(binding.get(key), str) or not 0 < len(binding[key]) <= 512:
                    raise ValueError("invalid_source_binding")
            if binding["source_uuid"] in identifiers or not binding["mountpoint"].startswith("/"):
                raise ValueError("ambiguous_source_binding")
            identifiers.add(binding["source_uuid"])
        self._sampler, self._save, self._clock = sampler, save, clock
        # Checking and preparing a long history takes a while: not in the event loop.
        self._executor = executor
        self._lock = asyncio.Lock()
        self._active = False
        self._storage_error = False
        # The last measurements are in memory only: the next refresh saves them.
        self.unsaved = False
        # A device number, size or filesystem ID in self.bindings is newer than the saved one.
        self.bindings_changed = False
        self._histories = {}
        self._failures = {}
        self._current, self._errors, self._identities, self._attempts = {}, {}, {}, {}
        # Per source: (history, calculated at, valid until, forecast).
        self._forecasts = {}
        self._segments = {source: uuid4().hex for source in identifiers}
        # Last stored sample per source whose segment the first new sample may continue.
        self._resume = {}

    def _require_active(self):
        if self._storage_error:
            raise RuntimeUnavailable("storage_error")
        if not self._active:
            raise RuntimeUnavailable("integration_unloaded")

    async def start(self, payload, *, file_exists):
        """Validate the complete existing file before allowing any samples/writes."""
        if self._active or self._storage_error:
            raise RuntimeUnavailable("already_initialized")
        try:
            now = self._clock()
            if file_exists:
                if (not isinstance(payload, dict) or set(payload) != {"version", "history", "failures"}
                        or type(payload["version"]) is not int or payload["version"] != 1):
                    raise ValidationError("invalid_store_envelope")
                histories = await self._executor(partial(load_store, payload["history"], now=now))
                failures = payload["failures"]
                if not isinstance(failures, dict):
                    raise ValidationError("invalid_failures")
                future = False
                for source, rows in failures.items():
                    if not isinstance(source, str) or source not in histories or not isinstance(rows, list) or len(rows) > MAX_FAILURES:
                        raise ValidationError("invalid_failures")
                    previous = -1
                    for row in rows:
                        if not isinstance(row, dict) or set(row) != {"timestamp", "reason"}:
                            raise ValidationError("invalid_failure_row")
                        stamp = row["timestamp"]
                        if (type(stamp) not in (int, float) or not math.isfinite(stamp)
                                or stamp < 0 or stamp < previous
                                or row["reason"] not in ("source_unavailable", "invalid_sample")):
                            raise ValidationError("invalid_failure_row")
                        previous = stamp
                    future = future or previous > now
                if future:
                    raise FutureClockError("stored failures are newer than the clock")
                self._histories, self._failures = histories, copy.deepcopy(failures)
            elif payload is not None:
                raise ValidationError("unexpected_store_payload")
            for binding in self.bindings:
                source = binding["source_uuid"]
                self._histories.setdefault(source, History(source))
                self._failures.setdefault(source, [])
                self._errors[source] = "awaiting_sample"
                rows = self._histories[source].samples
                # A failed read after the last sample already ended its segment.
                if rows and not any(f["timestamp"] >= rows[-1].measured_at for f in self._failures[source]):
                    self._resume[source] = rows[-1]
            self._prune_unselected(identifiers={binding["source_uuid"] for binding in self.bindings})
            self._active = True
        except FutureClockError as err:
            # Nothing is wrong with the file: a later start, with the right time, goes on.
            raise RuntimeUnavailable("future_clock") from err
        except (ValidationError, TypeError, ValueError, OverflowError) as err:
            self._storage_error = True
            raise RuntimeUnavailable("storage_error") from err

    def _prune_unselected(self, identifiers):
        """Disks no longer selected must never stop the start: expired ones and the oldest go."""
        others = sorted((source for source in self._histories if source not in identifiers),
                        key=lambda source: self._histories[source].samples[-1].measured_at
                        if self._histories[source].samples else -1)
        excess = len(self._histories) - MAX_STORED_SOURCES
        for index, source in enumerate(others):
            if index < excess or not self._histories[source].samples:
                del self._histories[source]
                self._failures.pop(source, None)

    def _split(self, source, reason, current=None, errors=None):
        self._segments[source] = uuid4().hex
        self._resume.pop(source, None)
        self._identities.pop(source, None)
        # Observed negative evidence invalidates the public snapshot at once.
        # A later cancellation of another source must not restore old health.
        self._current.pop(source, None)
        self._errors[source] = reason
        if current is not None:
            current.pop(source, None)
        if errors is not None:
            errors[source] = reason

    def _continue_segment(self, source, binding, raw):
        """A restart is not a new disk: keep the stored segment, so the forecast goes on.

        Only for the first sample of this run, with the same binding and sizes and a
        gap no longer than one forecast may span. Writes nothing by itself.
        """
        last = self._resume.pop(source, None)
        if (last is not None and last.binding_revision == binding["binding_revision"]
                and last.total_bytes == raw["total_bytes"] and last.reserved_bytes == raw["reserved_bytes"]
                and 0 < raw["timestamp"] - last.measured_at <= MAX_GAP_SECONDS):
            self._segments[source] = last.segment_id

    def _with_last_size(self, binding):
        rows = self._histories[binding["source_uuid"]].samples
        return {**copy.deepcopy(binding), **({"total_bytes": rows[-1].total_bytes} if rows else {})}

    def last_sizes(self):
        """{source: size in bytes} of the latest measurement of each selected disk."""
        return {binding["source_uuid"]: binding["total_bytes"] for binding in map(self._with_last_size, self.bindings)
                if "total_bytes" in binding}

    def measured_sources(self):
        """IDs of all disks that still have saved measurements, selected or not."""
        return {source for source, history in self._histories.items() if history.samples}

    @staticmethod
    def _seen(raw):
        """What is mounted now, as far as the sampler says."""
        facts = {**(raw.get("binding") or {}), "total_bytes": raw["total_bytes"], "filesystem_id": raw.get("filesystem_id")}
        return {key: value for key, value in facts.items() if value is not None}

    def _remember_device(self, binding, seen):
        """Keep the number under which the disk is mounted now, and what it is recognised by."""
        saved = {key: binding.get(key) for key in seen if key != "total_bytes"}
        if "mountpoint" not in seen or (saved == {key: seen[key] for key in saved} and "total_bytes" in binding):
            return
        binding.update(seen)
        self.bindings_changed = True

    def _clock_rollback(self):
        for binding in self.bindings:
            self._split(binding["source_uuid"], "future_clock")

    async def refresh(self):
        """One scheduled sample per source per interval; serialized with stop/save."""
        self._require_active()
        async with self._lock:
            self._require_active()
            # Copy already validated memory without treating a live clock
            # rollback as corruption of the acknowledged file.
            histories = {source: History(source, history.samples, capped=history.capped)
                         for source, history in self._histories.items()}
            failures = copy.deepcopy(self._failures)
            current, errors = copy.deepcopy(self._current), dict(self._errors)
            changed, seen = False, {}
            # One time for the whole round: a disk that answers slowly must not move the turn
            # of the next ones past the timer, which would skip every second measurement.
            started = self._clock()
            for binding in self.bindings:
                if not self._active:
                    return
                source = binding["source_uuid"]
                now = self._clock()
                last_attempt = self._attempts.get(source)
                if last_attempt is not None:
                    if now < last_attempt:
                        self._split(source, "future_clock", current, errors)
                        continue
                    if started-last_attempt < SAMPLE_SECONDS-TIMER_TOLERANCE:
                        continue
                self._attempts[source] = started
                try:
                    raw = await self._sampler(self._with_last_size(binding))
                    if not self._active:
                        return
                    if self._clock() < now:
                        self._clock_rollback()
                        return
                except asyncio.CancelledError:
                    self._split(source, "source_unavailable")
                    raise
                except Exception as err:
                    if not self._active:
                        return
                    if self._clock() < now:
                        self._clock_rollback()
                        return
                    # The saved reason stays the one that every version of the file knows.
                    self._split(source, "source_replaced" if isinstance(err, SourceReplaced) else "source_unavailable",
                                current, errors)
                    failures[source] = (failures.get(source, []) + [
                        {"timestamp": now, "reason": "source_unavailable"}])[-MAX_FAILURES:]
                    changed = True
                    continue
                try:
                    identity = raw["identity"]
                    if not isinstance(identity, str) or not identity or len(identity) > 512:
                        raise ValidationError("invalid_identity")
                    seen[source] = self._seen(raw)
                    # Another number, or the system was installed again on the same disk.
                    moved = "mountpoint" in seen[source] and (
                        not same_binding(binding, seen[source]) or other_filesystem(binding, seen[source]))
                    if moved or self._identities.get(source, identity) != identity:
                        self._split(source, "source_identity_changed", current, errors)
                    self._continue_segment(source, binding, raw)
                    sample = Sample(
                        source, binding["binding_revision"], self._segments[source], uuid4().hex,
                        raw["timestamp"], raw["used_bytes"], raw["total_bytes"],
                        raw["free_bytes"], raw["reserved_bytes"], "strong")
                    histories[source].append(sample, now=self._clock())
                    self._identities[source] = identity
                    current[source] = {
                        "used_bytes": sample.used_bytes, "total_bytes": sample.total_bytes,
                        "free_bytes": sample.free_bytes, "reserved_bytes": sample.reserved_bytes,
                        "measured_at": sample.measured_at,
                        "free_semantics": "available_to_process", "free_computed": False,
                    }
                    errors.pop(source, None)
                except (ValidationError, KeyError, TypeError, ValueError, OverflowError):
                    seen.pop(source, None)
                    self._split(source, "invalid_sample", current, errors)
                    failures[source] = (failures.get(source, []) + [
                        {"timestamp": now, "reason": "invalid_sample"}])[-MAX_FAILURES:]
                changed = True
            if not self._active:
                return
            if not changed and not self.unsaved:
                self._current, self._errors = current, errors
                return
            checked_now = self._clock()
            if (any(history.samples and history.samples[-1].measured_at > checked_now
                    for history in histories.values()) or
                    any(rows and rows[-1]["timestamp"] > checked_now for rows in failures.values())):
                self._clock_rollback()
                return
            # Nothing changes these two any more: the next round works on copies of its own.
            payload = await self._executor(_payload, histories, failures)
            if not self._active:
                return
            try:
                await self._save(payload)
                self.unsaved = False
            except StoreWriteFailed:
                # The previous file is intact. A full disk is what this measures:
                # keep going in memory and save everything at the next refresh.
                self.unsaved = True
            except BaseException as err:
                # Cancellation after an uncertain save cannot cause an automatic
                # retry or a final flush. Preserve the file for readback on reload.
                self._storage_error = True
                self._current.clear()
                # Preserve cancellation semantics for HA's setup/unload tasks.
                # The store adapter drains an in-flight write before returning;
                # this runtime still cannot publish or retry the uncertain result.
                if isinstance(err, asyncio.CancelledError):
                    raise
                raise RuntimeUnavailable("storage_error") from err
            self._histories, self._failures = histories, failures
            self._current, self._errors = current, errors
            for binding in self.bindings:
                if binding["source_uuid"] in seen:
                    self._remember_device(binding, seen[binding["source_uuid"]])
            # Estimate the new measurements here, one disk per turn of the event
            # loop, so the reads that follow only look the results up.
            for binding in self.bindings:
                await asyncio.sleep(0)
                if not self._active:
                    return
                self._forecast(binding["source_uuid"], self._clock())

    def _forecast(self, source, now):
        """One estimate per measurement: every read of every sensor shares it.

        It stays as calculated until there are new samples, the latest one is
        more than an hour old, or the clock went back.
        """
        history = self._histories[source]
        cached = self._forecasts.get(source)
        if cached and cached[0] is history and cached[1] <= now <= cached[2]:
            return dict(cached[3])
        result = forecast(history.samples, now=now)
        latest = history.samples[-1].measured_at if history.samples else None
        if latest is None or latest <= now:
            until = latest+3600 if latest is not None and now <= latest+3600 else now+3600
            self._forecasts[source] = (history, now, until, result)
        return dict(result)

    def status(self, source_uuid=None):
        """Fresh DTO from acknowledged state. Caller applies current admin ACL.

        With ``source_uuid`` only that disk is in ``sources``.
        """
        self._require_active()
        now = self._clock()
        sources = []
        for binding in self.bindings:
            source = binding["source_uuid"]
            if source_uuid is not None and source != source_uuid:
                continue
            result = self._forecast(source, now)
            current = self._current.get(source)
            reason = self._errors.get(source)
            if current and now-current["measured_at"] > 3600:
                reason = "stale"
            if current and now < current["measured_at"]:
                reason = "future_clock"
            if reason:
                current = None
                result.update(full_in_days=None, quality="unknown", reason=reason)
            sources.append({"source": {
                "kind": "local_fs_samples", "source_uuid": source,
                "binding_revision": binding["binding_revision"],
                "label": binding.get("label", binding["mountpoint"]),
                "scope": "ha_process_filesystem",
                "identity_quality": "process_mount_namespace",
            }, "current": current, "forecast": result, "error": reason})
        return copy.deepcopy({"schema_version": 1, "read_at": now, "sources": sources,
                              "permissions": {"admin_only": True}})

    def history(self, source_uuid, binding_revision, days):
        self._require_active()
        if not any(b["source_uuid"] == source_uuid and b["binding_revision"] == binding_revision for b in self.bindings):
            raise RuntimeUnavailable("source_binding_changed")
        return history_window(self._histories[source_uuid], now=self._clock(), days=days)

    async def stop(self):
        """Invalidate before waiting, then finish any already sent save. No flush."""
        self._active = False
        async with self._lock:
            self._current.clear()
