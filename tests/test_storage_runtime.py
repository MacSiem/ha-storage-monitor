"""Persistence and lifecycle regressions for the actual backend engine, no HA stubs."""
import asyncio
import copy
import importlib
import json
from pathlib import Path
import sys
import types
import unittest

PKG = "storage_runtime_test"
package = types.ModuleType(PKG)
package.__path__ = [str(Path(__file__).resolve().parents[1] / "custom_components/ha_storage_monitor")]
package.__spec__ = importlib.machinery.ModuleSpec(PKG, loader=None, is_package=True)
package.__spec__.submodule_search_locations = package.__path__
sys.modules[PKG] = package

BASE = 1780000000.0
BINDING = {"source_uuid": "disk-a", "binding_revision": "1", "mountpoint": "/config"}


class RuntimeTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.m = importlib.import_module(f"{PKG}.runtime")
        self.saved, self.now = [], BASE
        self.calls = 0
        self.used, self.identity = 600, "mount-a"
        self.error = None

    async def sampler(self, binding):
        self.calls += 1
        if self.error:
            raise self.error
        return {"timestamp": self.now, "identity": self.identity,
                "used_bytes": self.used, "total_bytes": 1000,
                "free_bytes": 950-self.used, "reserved_bytes": 50,
                "scope": "ha_process_filesystem", "free_semantics": "available_to_process"}

    async def save(self, payload):
        self.saved.append(copy.deepcopy(payload))

    def engine(self, save=None):
        return self.m.StorageRuntime([BINDING], self.sampler, save or self.save,
                                     clock=lambda: self.now)

    async def test_first_install_persists_actual_sample_and_unknown_forecast(self):
        e = self.engine()
        await e.start(None, file_exists=False)
        await e.refresh()
        status = e.status()["sources"][0]
        self.assertEqual(status["current"]["free_bytes"], 350)
        self.assertIsNone(status["forecast"]["full_in_days"])
        self.assertEqual(status["forecast"]["reason"], "insufficient_samples")
        self.assertEqual(len(self.saved), 1)
        self.assertEqual(len(e.history("disk-a", "1", 30)["rows"]), 1)

    async def test_existing_null_or_corrupt_store_is_never_overwritten_even_unload(self):
        for payload in (None, {}, {"version": 999}, {"version": 1, "history": None, "failures": {}}):
            with self.subTest(payload=payload):
                e = self.engine()
                with self.assertRaises(self.m.RuntimeUnavailable):
                    await e.start(payload, file_exists=True)
                with self.assertRaises(self.m.RuntimeUnavailable):
                    await e.refresh()
                await e.stop()
                self.assertEqual(self.saved, [])
                self.assertEqual(self.calls, 0)

    async def test_read_apis_never_sample_or_save(self):
        e = self.engine()
        await e.start(None, file_exists=False)
        e.status()
        e.history("disk-a", "1", 7)
        self.assertEqual((self.calls, len(self.saved)), (0, 0))

    async def test_repeated_refresh_same_slot_does_not_create_samples(self):
        e = self.engine()
        await e.start(None, file_exists=False)
        await asyncio.gather(e.refresh(), e.refresh(), e.refresh())
        self.assertEqual((self.calls, len(self.saved)), (1, 1))

    async def test_short_restart_keeps_the_segment(self):
        e = self.engine()
        await e.start(None, file_exists=False)
        await e.refresh()
        first = e.history("disk-a", "1", 7)["rows"][0]
        await e.stop()
        self.now += 1800
        other = self.engine()
        await other.start(self.saved[-1], file_exists=True)
        await other.refresh()
        rows = other.history("disk-a", "1", 7)["rows"]
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[0], first)
        self.assertEqual(rows[0]["segment_id"], rows[1]["segment_id"])

    async def _day_then_restart(self, *, pause=1800, total=1000, revision="1", payload_change=None):
        """A day of 30-minute samples, a restart, one sample; returns the forecast and writes made."""
        def grown(save_total):
            async def sampler(binding):
                raw = await self.sampler(binding)
                raw.update(total_bytes=save_total, free_bytes=save_total - 50 - self.used)
                return raw
            return sampler
        e = self.engine()
        await e.start(None, file_exists=False)
        for step in range(49):
            self.now, self.used = BASE + step * 1800, 600 + step
            await e.refresh()
        await e.stop()
        payload = copy.deepcopy(self.saved[-1])
        if payload_change:
            payload_change(payload)
        self.now += pause
        self.used += 1
        writes = len(self.saved)
        other = self.m.StorageRuntime([dict(BINDING, binding_revision=revision)], grown(total), self.save,
                                      clock=lambda: self.now)
        await other.start(payload, file_exists=True)
        await other.refresh()
        await other.refresh()
        return other.status()["sources"][0]["forecast"], len(self.saved) - writes

    async def test_the_first_measurement_after_an_update_from_5_4_6_goes_on_in_its_segment(self):
        # The fixture was written by the v5.4.6 engine: a day of samples in one segment.
        stored = json.loads((Path(__file__).parent / "fixtures/storage_store_5_4_6.json").read_text())
        rows = stored["history"]["sources"]["disk-a"]["samples"]
        self.assertEqual((len(rows), len({row["segment_id"] for row in rows})), (49, 1))
        self.now, self.used = rows[-1]["measured_at"] + 840, rows[-1]["used_bytes"]

        async def sampler(binding):
            # 5.4.6 saved neither the size nor the filesystem ID with the disk; this version reads both.
            mount = {"mountpoint": "/config", "root": "/", "major_minor": "8:1", "fstype": "ext4", "device": "/dev/sda1"}
            return {"timestamp": self.now, "identity": "new-process", "used_bytes": self.used,
                    "total_bytes": 1_000_000, "free_bytes": 950_000 - self.used, "reserved_bytes": 50_000,
                    "filesystem_id": "1234abcd", "binding": mount}

        old = {**BINDING, "root": "/", "major_minor": "8:1", "fstype": "ext4", "device": "/dev/sda1", "label": "/config"}
        e = self.m.StorageRuntime([old], sampler, self.save, clock=lambda: self.now)
        await e.start(copy.deepcopy(stored), file_exists=True)
        await e.refresh()
        after = self.saved[-1]["history"]["sources"]["disk-a"]["samples"]
        self.assertEqual(after[:-1], rows)
        self.assertEqual(after[-1]["segment_id"], rows[-1]["segment_id"])
        self.assertIsNotNone(e.status()["sources"][0]["forecast"]["full_in_days"])

    async def test_forecast_survives_a_short_restart_without_extra_writes(self):
        result, writes = await self._day_then_restart()
        self.assertIsNone(result["reason"])
        self.assertEqual(result["sample_count"], 50)
        self.assertAlmostEqual(result["growth_bytes_per_day"], 48)
        self.assertEqual(writes, 1)

    async def test_forecast_survives_a_second_restart(self):
        await self._day_then_restart()
        self.now += 1800
        self.used += 1
        e = self.engine()
        await e.start(self.saved[-1], file_exists=True)
        await e.refresh()
        self.assertEqual(e.status()["sources"][0]["forecast"]["sample_count"], 51)

    async def test_forecast_starts_again_after_a_long_break_or_a_changed_disk(self):
        for change in ({"pause": 5401}, {"pause": 3 * 86400}, {"total": 2000}, {"revision": "2"}):
            with self.subTest(change=change):
                self.saved, self.now = [], BASE
                result, _ = await self._day_then_restart(**change)
                self.assertEqual((result["reason"], result["sample_count"]), ("insufficient_samples", 1))
        self.saved, self.now = [], BASE
        result, _ = await self._day_then_restart(pause=5400)
        self.assertEqual(result["sample_count"], 50)

    async def test_a_failed_read_before_the_restart_keeps_the_segments_apart(self):
        def failed_after_last_sample(payload):
            payload["failures"]["disk-a"].append({"timestamp": self.now, "reason": "source_unavailable"})
        result, _ = await self._day_then_restart(payload_change=failed_after_last_sample)
        self.assertEqual(result["sample_count"], 1)

    async def test_a_history_older_than_retention_starts_empty(self):
        result, _ = await self._day_then_restart(pause=31 * 86400)
        self.assertEqual(result["sample_count"], 1)
        self.assertEqual(len(self.saved[-1]["history"]["sources"]["disk-a"]["samples"]), 1)

    async def test_source_error_clears_current_and_splits_recovery_segment(self):
        e = self.engine()
        await e.start(None, file_exists=False)
        await e.refresh()
        first = e.history("disk-a", "1", 7)["rows"][0]
        self.now += 1800
        self.error = PermissionError("private path")
        await e.refresh()
        item = e.status()["sources"][0]
        self.assertIsNone(item["current"])
        self.assertEqual(item["forecast"]["reason"], "source_unavailable")
        self.assertNotIn("private path", str(item))
        self.now += 1800
        self.error = None
        await e.refresh()
        rows = e.history("disk-a", "1", 7)["rows"]
        self.assertEqual(len(rows), 2)
        self.assertNotEqual(first["segment_id"], rows[-1]["segment_id"])
        self.assertEqual(len(self.saved[-1]["failures"]["disk-a"]), 1)

    async def test_remount_identity_splits_segment(self):
        e = self.engine()
        await e.start(None, file_exists=False)
        await e.refresh()
        self.now += 1800
        self.identity = "mount-b"
        await e.refresh()
        rows = e.history("disk-a", "1", 7)["rows"]
        self.assertNotEqual(rows[0]["segment_id"], rows[-1]["segment_id"])

    async def test_a_new_device_number_keeps_the_history_and_starts_a_segment(self):
        place = {"mountpoint": "/config", "root": "/", "major_minor": "8:17", "fstype": "ext4", "device": "/dev/sdb1"}
        asked = []
        async def sampler(binding):
            asked.append(binding)
            return {**await RuntimeTests.sampler(self, binding), "binding": dict(place), "filesystem_id": "aa"}
        e = self.m.StorageRuntime([{**BINDING, **place}], sampler, self.save, clock=lambda: self.now)
        await e.start(None, file_exists=False)
        await e.refresh()
        self.assertTrue(e.bindings_changed)
        self.assertEqual((e.bindings[0]["total_bytes"], e.bindings[0]["filesystem_id"]), (1000, "aa"))
        e.bindings_changed = False
        self.now += 1800
        await e.refresh()
        self.assertFalse(e.bindings_changed)
        place.update(major_minor="8:33", device="/dev/sdc1")
        self.now += 1800
        await e.refresh()
        self.assertTrue(e.bindings_changed)
        self.assertEqual((e.bindings[0]["major_minor"], e.bindings[0]["source_uuid"]), ("8:33", "disk-a"))
        self.assertEqual(asked[-1]["total_bytes"], 1000, "the sampler is told the last size")
        segments = [row["segment_id"] for row in e.history("disk-a", "1", 7)["rows"]]
        self.assertEqual((len(segments), segments[0] == segments[1], segments[1] == segments[2]), (3, True, False))

    async def test_a_slow_disk_does_not_cost_the_others_every_second_measurement(self):
        slow = {**BINDING, "source_uuid": "slow", "mountpoint": "/media"}
        delay = [20, 1, 15, 0, 40, 2]
        async def sampler(binding):
            if binding["source_uuid"] == "slow":
                self.now += delay[len(self.saved)]
            return await RuntimeTests.sampler(self, binding)
        e = self.m.StorageRuntime([slow, BINDING], sampler, self.save, clock=lambda: self.now)
        await e.start(None, file_exists=False)
        for tick in range(len(delay)):
            self.now = BASE + tick * 1800 - (0.01 if tick % 2 else 0)
            await e.refresh()
        for source in ("slow", "disk-a"):
            self.assertEqual(len(e.history(source, "1", 7)["rows"]), len(delay), source)
        self.now += 600
        await e.refresh()
        self.assertEqual(len(e.history("disk-a", "1", 7)["rows"]), len(delay), "still once per half hour")

    async def test_the_payload_is_prepared_by_the_executor(self):
        used = []
        async def executor(function, *args):
            used.append(getattr(function, "func", function).__name__)
            return function(*args)
        e = self.m.StorageRuntime([BINDING], self.sampler, self.save, clock=lambda: self.now, executor=executor)
        await e.start(None, file_exists=False)
        await e.refresh()
        other = self.m.StorageRuntime([BINDING], self.sampler, self.save, clock=lambda: self.now, executor=executor)
        await other.start(self.saved[-1], file_exists=True)
        self.assertEqual(used, ["_payload", "load_store"])

    async def test_failed_save_latches_error_without_later_empty_flush(self):
        async def failed(payload):
            self.saved.append(copy.deepcopy(payload))
            raise OSError("disk full")
        e = self.engine(save=failed)
        await e.start(None, file_exists=False)
        with self.assertRaises(self.m.RuntimeUnavailable):
            await e.refresh()
        self.now += 1800
        with self.assertRaises(self.m.RuntimeUnavailable):
            await e.refresh()
        with self.assertRaises(self.m.RuntimeUnavailable):
            e.status()
        await e.stop()
        self.assertEqual((self.calls, len(self.saved)), (1, 1))

    async def test_a_full_disk_keeps_measuring_and_saves_everything_when_there_is_space(self):
        failed = importlib.import_module(f"{PKG}.persistence").StoreWriteFailed
        full = [True]
        async def save(payload):
            if full[0]:
                raise failed("store_write_failed")
            await self.save(payload)
        e = self.engine(save=save)
        await e.start(None, file_exists=False)
        for _ in range(3):
            await e.refresh()
            self.assertTrue(e.unsaved)
            self.assertEqual(e.status()["sources"][0]["current"]["used_bytes"], 600)
            self.now += 1800
        self.now -= 1000  # Refresh soon after: no new sample, but the save is tried again.
        full[0] = False
        await e.refresh()
        self.assertFalse(e.unsaved)
        self.assertEqual(self.calls, 3)
        self.assertEqual(len(self.saved[-1]["history"]["sources"]["disk-a"]["samples"]), 3)

    async def test_a_clock_behind_the_history_at_start_is_not_corruption(self):
        e = self.engine()
        await e.start(None, file_exists=False)
        await e.refresh()
        self.error = OSError()
        self.now += 1800
        await e.refresh()
        saved = self.saved[-1]
        for back in (3600, 900):  # before the last sample, before the last failure
            with self.subTest(back=back):
                later, self.now = self.now, self.now - back
                early = self.engine()
                with self.assertRaises(self.m.RuntimeUnavailable) as caught:
                    await early.start(saved, file_exists=True)
                self.assertEqual(str(caught.exception), "future_clock")
                self.now = later
                await self.engine().start(saved, file_exists=True)
        broken = copy.deepcopy(saved)
        broken["history"]["sources"]["disk-a"]["samples"][0]["total_bytes"] = -1
        self.now -= 3600
        with self.assertRaises(self.m.RuntimeUnavailable) as caught:
            await self.engine().start(broken, file_exists=True)
        self.assertEqual(str(caught.exception), "storage_error", "real damage is still damage")

    async def test_unselected_disks_never_stop_the_start(self):
        e = self.engine()
        await e.start(None, file_exists=False)
        await e.refresh()
        payload = copy.deepcopy(self.saved[-1])
        row = payload["history"]["sources"]["disk-a"]["samples"][0]
        for index in range(70):
            name = f"old-{index}"
            payload["history"]["sources"][name] = {"capped": False, "samples": [
                {**row, "source_uuid": name, "measured_at": BASE - 1000 - index}]}
            payload["failures"][name] = []
        payload["history"]["sources"]["empty"] = {"capped": False, "samples": []}
        self.now += 1800
        again = self.engine()
        await again.start(payload, file_exists=True)
        await again.refresh()
        kept = set(self.saved[-1]["history"]["sources"])
        self.assertEqual(kept, {"disk-a", *(f"old-{index}" for index in range(63))}, "the newest ones stay")
        self.assertEqual(set(self.saved[-1]["failures"]), kept)

    async def test_cancelled_save_propagates_and_latches_without_publishing(self):
        entered = asyncio.Event()
        async def delayed_save(payload):
            entered.set()
            await asyncio.Event().wait()
        e = self.engine(save=delayed_save)
        await e.start(None, file_exists=False)
        task = asyncio.create_task(e.refresh())
        await entered.wait()
        task.cancel()
        with self.assertRaises(asyncio.CancelledError):
            await task
        with self.assertRaises(self.m.RuntimeUnavailable):
            e.status()
        with self.assertRaises(self.m.RuntimeUnavailable):
            await e.refresh()
        await e.stop()

    async def test_stop_during_sample_prevents_late_save(self):
        entered, release = asyncio.Event(), asyncio.Event()
        original = self.sampler
        async def delayed(binding):
            entered.set()
            await release.wait()
            return await original(binding)
        e = self.m.StorageRuntime([BINDING], delayed, self.save, clock=lambda: self.now)
        await e.start(None, file_exists=False)
        pending = asyncio.create_task(e.refresh())
        await entered.wait()
        stop = asyncio.create_task(e.stop())
        await asyncio.sleep(0)
        release.set()
        await asyncio.gather(pending, stop)
        self.assertEqual(self.saved, [])
        with self.assertRaises(self.m.RuntimeUnavailable):
            e.status()

    async def test_wrong_revision_and_unknown_source_rejected(self):
        e = self.engine()
        await e.start(None, file_exists=False)
        for source, revision in (("disk-a", "2"), ("other", "1")):
            with self.assertRaises(self.m.RuntimeUnavailable):
                e.history(source, revision, 7)

    async def test_status_does_not_expose_mutable_runtime_state(self):
        e = self.engine()
        await e.start(None, file_exists=False)
        await e.refresh()
        dto = e.status()
        dto["sources"][0]["current"]["free_bytes"] = 0
        self.assertEqual(e.status()["sources"][0]["current"]["free_bytes"], 350)

    async def test_stale_current_is_not_presented_as_fresh(self):
        e = self.engine()
        await e.start(None, file_exists=False)
        await e.refresh()
        self.now += 3601
        item = e.status()["sources"][0]
        self.assertIsNone(item["current"])
        self.assertEqual(item["forecast"]["reason"], "stale")

    async def test_pending_save_cannot_publish_unacknowledged_current(self):
        entered, release = asyncio.Event(), asyncio.Event()
        async def delayed_save(payload):
            entered.set()
            await release.wait()
            await self.save(payload)
        e = self.engine(save=delayed_save)
        await e.start(None, file_exists=False)
        pending = asyncio.create_task(e.refresh())
        await entered.wait()
        try:
            item = e.status()["sources"][0]
            self.assertIsNone(item["current"])
            self.assertEqual(e.history("disk-a", "1", 7)["rows"], [])
        finally:
            release.set()
            await pending
        self.assertIsNotNone(e.status()["sources"][0]["current"])

    async def test_clock_rollback_is_unknown_without_overwriting_history(self):
        e = self.engine()
        await e.start(None, file_exists=False)
        await e.refresh()
        self.now -= 1
        await e.refresh()
        item = e.status()["sources"][0]
        self.assertIsNone(item["current"])
        self.assertEqual(item["forecast"]["reason"], "future_clock")
        self.assertEqual(len(self.saved), 1)

    async def test_cancelled_sample_separates_recovery_segment(self):
        e = self.engine()
        await e.start(None, file_exists=False)
        await e.refresh()
        first = e.history("disk-a", "1", 7)["rows"][0]
        self.now += 1800
        self.error = asyncio.CancelledError()
        with self.assertRaises(asyncio.CancelledError):
            await e.refresh()
        self.error = None
        self.now += 1800
        await e.refresh()
        rows = e.history("disk-a", "1", 7)["rows"]
        self.assertNotEqual(first["segment_id"], rows[-1]["segment_id"])

    async def test_second_source_cancellation_cannot_restore_failed_first_source(self):
        second = dict(BINDING, source_uuid="disk-b", mountpoint="/media")
        entered = asyncio.Event()
        recovering = False
        async def sampler(binding):
            if recovering:
                if binding["source_uuid"] == "disk-a":
                    raise OSError("source missing")
                entered.set()
                await asyncio.Event().wait()
            return await self.sampler(binding)
        e = self.m.StorageRuntime([BINDING, second], sampler, self.save, clock=lambda: self.now)
        await e.start(None, file_exists=False)
        await e.refresh()
        self.now += 1800
        recovering = True
        task = asyncio.create_task(e.refresh())
        await entered.wait()
        task.cancel()
        with self.assertRaises(asyncio.CancelledError):
            await task
        item = e.status()["sources"][0]
        self.assertIsNone(item["current"])
        self.assertEqual(item["forecast"]["reason"], "source_unavailable")

    async def test_clock_rollback_during_await_preserves_last_ack_store(self):
        for failure in (False, True):
            self.now, self.saved = BASE, []
            rollback = False
            async def sampler(binding):
                raw = await self.sampler(binding)
                if rollback:
                    self.now -= 100
                    if failure:
                        raise OSError("source missing")
                return raw
            e = self.m.StorageRuntime([BINDING], sampler, self.save, clock=lambda: self.now)
            await e.start(None, file_exists=False)
            await e.refresh()
            before = copy.deepcopy(self.saved[-1])
            self.now += 1800
            rollback = True
            await e.refresh()
            self.assertEqual(len(self.saved), 1)
            self.assertEqual(self.saved[-1], before)
            self.assertEqual(e.status()["sources"][0]["forecast"]["reason"], "future_clock")
            restarted = self.engine()
            await restarted.start(self.saved[-1], file_exists=True)


if __name__ == "__main__":
    unittest.main()


class ForecastPerMeasurementTests(unittest.IsolatedAsyncioTestCase):
    """One estimate per measurement, however many sensors read it."""

    async def test_reads_reuse_the_estimate_of_the_latest_measurement(self):
        runtime = importlib.import_module(f"{PKG}.runtime")
        now = [BASE]
        bindings = [{"source_uuid": name, "binding_revision": "1", "mountpoint": "/" + name} for name in ("a", "b")]

        async def sampler(binding):
            used = 100 + int((now[0]-BASE)//1800)
            return {"timestamp": now[0], "identity": binding["mountpoint"], "used_bytes": used,
                    "total_bytes": 1000, "free_bytes": 1000-used, "reserved_bytes": 0}

        async def save(payload):
            pass

        engine = runtime.StorageRuntime(bindings, sampler, save, clock=lambda: now[0])
        await engine.start(None, file_exists=False)
        calls, original = [], runtime.forecast

        def counted(samples, *, now):
            calls.append(now)
            return original(samples, now=now)

        runtime.forecast = counted
        try:
            for step in range(50):
                now[0] = BASE+step*1800
                await engine.refresh()
            self.assertEqual(len(calls), 100, "one per disk and measurement")
            calls.clear()
            measured = now[0]
            for later in range(0, 1800, 60):
                now[0] = measured+later
                first = engine.status("a")["sources"]
                both = engine.status()["sources"]
                self.assertEqual([item["source"]["source_uuid"] for item in first], ["a"])
                self.assertEqual(both[0], first[0])
                self.assertEqual(both[0]["forecast"]["calculated_at"], measured)
                self.assertGreater(both[0]["forecast"]["full_in_days"], 0)
            self.assertEqual(calls, [])
            # A caller's copy is its own, and an old or future reading is still told apart.
            both[0]["forecast"]["full_in_days"] = -1
            self.assertGreater(engine.status()["sources"][0]["forecast"]["full_in_days"], 0)
            now[0] = measured+3601
            self.assertEqual(engine.status()["sources"][0]["forecast"]["reason"], "stale")
            now[0] = measured-1
            self.assertEqual(engine.status()["sources"][0]["forecast"]["reason"], "future_clock")
            now[0] = measured+60
            self.assertGreater(engine.status()["sources"][0]["forecast"]["full_in_days"], 0)
        finally:
            runtime.forecast = original
