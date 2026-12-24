"""5.4.6 problem notifications and Repairs, without a running Home Assistant."""
import asyncio
import copy
from datetime import timedelta, timezone
import importlib
import json
from pathlib import Path
import sys
import tempfile
import threading
from types import SimpleNamespace
import types
import unittest
from unittest.mock import patch

PKG = "storage_notifications_test"
package = types.ModuleType(PKG)
package.__path__ = [str(Path(__file__).resolve().parents[1] / "custom_components/ha_storage_monitor")]
package.__spec__ = importlib.machinery.ModuleSpec(PKG, loader=None, is_package=True)
package.__spec__.submodule_search_locations = package.__path__
sys.modules[PKG] = package
n = importlib.import_module(f"{PKG}.notifications")
issues = importlib.import_module(f"{PKG}.issues")

GIB = 2**30


def source(used=50, total=100, days=None, reason=None, measured=True, label="/config", uuid="a"):
    current = {"used_bytes": used * GIB, "total_bytes": total * GIB, "free_bytes": (total - used) * GIB,
               "measured_at": 1.0} if measured else None
    return {"source": {"source_uuid": uuid, "label": label}, "current": current,
            "forecast": {"full_in_days": days, "reason": reason}}


def status(*sources):
    return {"sources": list(sources)}


BACKUP_OK = {"available": True, "last_completed": "2026-12-07T04:34:00+00:00",
             "last_attempted": "2026-12-07T04:25:00+00:00", "last_attempt_failed": False}
BACKUP_FAILED = {"available": True, "last_completed": "2026-12-06T04:34:00+00:00",
                 "last_attempted": "2026-12-07T04:25:00+00:00", "last_attempt_failed": True}
BACKUP_RUNNING = {"available": True, "last_completed": "2026-12-06T04:34:00+00:00",
                  "last_attempted": "2026-12-07T04:25:00+00:00", "last_attempt_failed": False}


class FakeHass:
    def __init__(self, language="en", services=()):
        self.config = SimpleNamespace(language=language)
        self.notifications = {}
        self.created = []
        self.calls = []
        self.fail = set()
        self.available = set(services)
        self.data, self.is_stopping = {}, False
        self.callbacks, self.listeners, self.later = [], [], []
        hass = self
        self.bus = SimpleNamespace(async_listen=lambda _event, listener: hass._add(hass.listeners, listener))

        class Services:
            def has_service(self, domain, service):
                return domain == "notify" and service in hass.available

            async def async_call(self, domain, service, data, blocking=False):
                hass.calls.append((domain, service, data))
                if service in hass.fail:
                    raise RuntimeError("phone offline")

        self.services = Services()

    @staticmethod
    def _add(items, item):
        items.append(item)
        return lambda: items.remove(item) if item in items else None

    def close(self, *ids):
        """The user closes notifications; Home Assistant tells the listeners."""
        gone = {item: self.notifications.pop(item) for item in ids}
        for listener in list(self.callbacks):
            listener(SimpleNamespace(value="removed"), gone)

    def restart(self):
        """Home Assistant keeps neither notifications nor hass.data in a restart."""
        self.notifications, self.data, self.callbacks = {}, {}, []

    async def async_add_executor_job(self, function, *args):
        return await asyncio.get_running_loop().run_in_executor(None, function, *args)

    def async_create_task(self, coro, name=None):
        return asyncio.get_running_loop().create_task(coro)

    async_create_background_task = async_create_task


class HungStore:
    """Another Store of the same file, whose writing thread stays in the write until it is let go."""

    def __init__(self, store):
        self.store, self.path, self.key, self.go = store, store.path, store.key, None
        self.async_remove = store.async_remove
        self.done = threading.Event()

    async def async_save(self, data):
        if self.go is None:
            return await self.store.async_save(data)
        text = json.dumps({"version": 1, "minor_version": 1, "key": self.key, "data": data})
        go, self.go = self.go, None

        def write():
            go.wait(5)
            Path(self.path).write_text(text)
            self.done.set()
        await asyncio.get_running_loop().run_in_executor(None, write)


class FakeStore:
    def __init__(self, data=None, broken=False):
        self.data, self.broken, self.saves, self.full = copy.deepcopy(data), broken, 0, None
        self.folder, self.key = tempfile.TemporaryDirectory(), "ha_storage_monitor.x.notifications"
        self.path = str(Path(self.folder.name) / self.key)
        # The memory is read from the file itself.
        if broken:
            Path(self.path).write_text("{broken")
        elif data is not None:
            Path(self.path).write_text(json.dumps({"version": 1, "minor_version": 1, "key": self.key, "data": data}))

    async def async_remove(self):
        Path(self.path).unlink(missing_ok=True)

    async def async_save(self, data):
        self.saves += 1
        if self.full == "raises":
            raise OSError(28, "No space left on device")
        if self.full == "silent":
            return  # Home Assistant logs a failed write and tells nobody
        self.data = copy.deepcopy(data)
        Path(self.path).write_text(json.dumps({"version": 1, "minor_version": 1, "key": self.key, "data": data}))


def ha_modules(hass):
    def create(h, message, title=None, notification_id=None):
        h.notifications[notification_id] = (title, message)
        h.created.append(notification_id)

    def dismiss(h, notification_id):
        if notification_id in h.notifications:
            h.close(notification_id)

    def later(h, delay, action):
        return h._add(h.later, (delay, action))

    persistent = SimpleNamespace(
        async_create=create, async_dismiss=dismiss, _async_get_or_create_notifications=lambda h: h.notifications,
        async_register_callback=lambda h, listener: h._add(h.callbacks, listener))
    return {"homeassistant": SimpleNamespace(), "homeassistant.components": SimpleNamespace(persistent_notification=persistent),
            "homeassistant.core": SimpleNamespace(callback=lambda func: func), "homeassistant.helpers": SimpleNamespace(),
            "homeassistant.helpers.event": SimpleNamespace(async_call_later=later)}


DISK, DISK_B, BACKUP = "ha_storage_monitor_disk_critical_a", "ha_storage_monitor_disk_critical_b", "ha_storage_monitor_backup_failed"
SOON = "ha_storage_monitor_full_soon_a"


class ConfigTest(unittest.TestCase):
    def test_both_problems_are_on_out_of_the_box_and_the_early_warning_is_off(self):
        config = n.notification_config({})
        self.assertEqual(config, {"events": {"disk_critical": True, "backup_failed": True, "full_soon": False},
                                  "full_soon_days": 60, "notify_services": []})

    def test_invalid_options_fall_back_to_safe_values(self):
        config = n.notification_config({"notify_disk_critical": "yes", "notify_full_soon": True,
                                        "full_soon_days": 12, "notify_services": ["b", "a", "a", 3, ""]})
        self.assertTrue(config["events"]["disk_critical"])
        self.assertTrue(config["events"]["full_soon"])
        self.assertEqual(config["full_soon_days"], 60, "below the 30-day error level")
        self.assertEqual(config["notify_services"], ["a", "b"])
        self.assertEqual(n.notification_config({"full_soon_days": 90.0})["full_soon_days"], 90)


class EvaluateTest(unittest.TestCase):
    def test_disk_critical_by_percent_or_by_days_for_every_filesystem(self):
        result = n.evaluate(status(source(91, label="/config"), source(95, label="/media", uuid="b")), None, {}, 60)
        self.assertEqual(result["disk_critical:a"]["label"], "/config")
        self.assertEqual(result["disk_critical:b"]["label"], "/media")
        self.assertEqual(n.evaluate(status(source(40, days=12)), None, {}, 60)["disk_critical:a"]["days"], 12)

    def test_a_problem_starts_at_the_measured_limit_not_at_a_rounded_one(self):
        at = lambda used: n.evaluate(status(source(used)), None, {}, 60)["disk_critical:a"]
        self.assertIs(at(89.96), False, "89.96% is not 90%")
        self.assertEqual(at(90)["percent"], 90)

    def test_unmeasured_is_unknown_and_other_filesystems_do_not_depend_on_it(self):
        result = n.evaluate(status(source(40), source(measured=False, uuid="b")), None, {}, 60)
        self.assertIs(result["disk_critical:a"], False)
        self.assertIsNone(result["disk_critical:b"], "a missing sample never clears a notification")
        self.assertEqual(n.evaluate(None, None, {}, 60), {"backup_failed": None})

    def test_a_problem_ends_only_past_the_margins(self):
        by_percent, by_days = {"disk_critical:a": {"causes": ["percent"]}}, {"disk_critical:a": {"causes": ["days"]}}
        at = lambda records, *args, **kwargs: n.evaluate(status(source(*args, **kwargs)), None, {}, 60, records)["disk_critical:a"]
        self.assertTrue(at(by_percent, 88))
        self.assertIs(at(by_percent, 87.9), False)
        self.assertTrue(at(by_days, 50, days=32.9))
        self.assertIs(at(by_days, 50, days=33), False)
        self.assertTrue(at(by_days, 50, reason="insufficient_span"), "an unknown estimate is not the end")
        self.assertIs(at(by_days, 50, reason="nonpositive_growth"), False)
        self.assertIs(at(by_percent, 50, reason="insufficient_span"), False, "the estimate was not the cause")
        soon = {"full_soon:a": {"causes": ["days"]}}
        self.assertTrue(n.evaluate(status(source(50, days=62)), None, {}, 60, soon)["full_soon:a"])
        self.assertIs(n.evaluate(status(source(50, days=63)), None, {}, 60, soon)["full_soon:a"], False)

    def test_backup_failed_running_and_recovered(self):
        self.assertEqual(n.evaluate(None, BACKUP_FAILED, {}, 60)["backup_failed"]["attempted"], BACKUP_FAILED["last_attempted"])
        self.assertIsNone(n.evaluate(None, BACKUP_RUNNING, {}, 60)["backup_failed"],
                          "a running backup is neither a failure nor a recovery")
        self.assertIs(n.evaluate(None, BACKUP_OK, {}, 60)["backup_failed"], False)
        self.assertIsNone(n.evaluate(None, {"available": False}, {}, 60)["backup_failed"])

    def test_full_soon_between_the_error_level_and_the_chosen_days(self):
        soon = lambda **kwargs: n.evaluate(status(source(50, **kwargs)), None, {}, 60)["full_soon:a"]
        self.assertEqual(soon(days=45)["days"], 45)
        self.assertIs(soon(days=70), False)
        self.assertIs(soon(reason="nonpositive_growth"), False)
        self.assertIsNone(soon(reason="insufficient_span"))
        self.assertTrue(soon(days=20)["covered"], "under 30 days it is the critical notification instead")
        off = n.evaluate(status(source(92, days=20)), None, {}, 60, critical_on=False)["full_soon:a"]
        self.assertEqual((off["covered"], off["days"]), (False, 20), "nothing else tells about this disk")

    def test_an_unknown_estimate_follows_the_free_space(self):
        record = {"causes": ["days"], "details": {"days": 12, "free": 23 * GIB}}
        at = lambda key, days, *args, **kwargs: n.evaluate(
            status(source(*args, reason="insufficient_samples", **kwargs)), None, {}, days, {key: record})[key]
        self.assertTrue(at("disk_critical:a", 60, 77), "the same space: still a problem")
        self.assertIs(at("disk_critical:a", 60, 77, total=1000), False, "the disk was enlarged")
        self.assertTrue(at("disk_critical:a", 60, 38), "62 GiB free: 32 days")
        self.assertIs(at("disk_critical:a", 60, 36), False, "64 GiB free: 33 days")
        self.assertTrue(at("full_soon:a", 60, 36))
        self.assertIs(at("full_soon:a", 60, 77, total=1000), False)
        full = {"disk_critical:a": {"causes": ["days"], "details": {"days": 0, "free": 0}}}
        self.assertIs(n.evaluate(status(source(50, reason="insufficient_samples")), None, {}, 60, full)["disk_critical:a"], False)


class TextTest(unittest.TestCase):
    def test_messages_carry_the_measured_values_in_both_languages(self):
        details = {"label": "/config", "percent": 91.3, "free": 8.7 * GIB, "days": 12.4}
        title, message = n.texts("disk_critical", details, "en")
        self.assertEqual(title, "Disk almost full: /config")
        self.assertIn("91.3% full, 8.7 GiB free, expected to be full in about 12 days", message)
        title, message = n.texts("disk_critical", details, "pl")
        self.assertEqual(title, "Dysk prawie pełny: /config")
        self.assertIn("91,3%, wolne 8,7 GiB, zapełni się za około 12 dni", message)
        # The time is shown in the time zone of Home Assistant, whatever that is here.
        for hours, shown in ((0, "2026-12-07 04:25"), (-8, "2026-12-06 20:25"), (13, "2026-12-07 17:25")):
            zone = timezone(timedelta(hours=hours))
            dt = SimpleNamespace(as_local=lambda moment, zone=zone: moment.astimezone(zone))
            with patch.dict(sys.modules, {"homeassistant": SimpleNamespace(), "homeassistant.util": SimpleNamespace(dt=dt)}):
                _, message = n.texts("backup_failed", {"attempted": "2026-12-07T04:25:00+00:00", "completed": None}, "en")
            self.assertIn(shown, message)
        self.assertIn("none yet", message)
        self.assertIn("Settings → System → Backups", message)
        _, message = n.texts("full_soon", {"label": "/config", "percent": 70.0, "free": GIB, "days": 45.2}, "pl",
                             n.notification_config({"full_soon_days": 90}))
        self.assertIn("za około 45 dni", message)
        self.assertIn("93 dni", message)
        _, message = n.texts("disk_critical", {**details, "days": 29.7}, "en")
        self.assertIn("in about 29 days", message, "below the 30-day limit never reads 30")
        self.assertIn("below 88% and not expected to be full within 33 days", message, "when it really disappears")
        unknown = {**details, "days": None, "last_days": 12.4, "projected": 6.2}
        self.assertIn("(teraz brak nowej prognozy; przy ostatnim zmierzonym przyroście zapełni się za około 6 dni)",
                      n.texts("disk_critical", unknown, "pl")[1])
        self.assertIn("(no new estimate at the moment; at the last measured growth full in about 6 days)",
                      n.texts("disk_critical", unknown, "en")[1])
        # Below a tenth of a day there is no number to show.
        for days, last in ((0.05, {}), (None, {"last_days": 3.0, "projected": 0.0})):
            soon = {**details, "days": days, **last}
            self.assertIn("lada chwila", n.texts("disk_critical", soon, "pl")[1])
            self.assertIn("full any moment", n.texts("disk_critical", soon, "en")[1])
            self.assertIn("zapełni się lada chwila (teraz", n.texts("full_soon", soon, "pl")[1])
            self.assertIn("will be full any moment (", n.texts("full_soon", soon, "en")[1])
            full = n.texts("disk_critical", {**soon, "free": 0, "percent": 100.0}, "pl")[1]
            self.assertIn("wolne 0 B. Zwolnij", full, "already full: no forecast")
        for event in ("disk_critical", "backup_failed"):
            self.assertIn("w menu Ustawienia → System → Kopie zapasowe", n.texts(event, details, "pl")[1].replace("W menu", "w menu"))

    def test_a_message_never_has_a_question_mark_for_a_value(self):
        numbers = {"percent": 60.0, "free": GIB}
        for lang in ("en", "pl"):
            for event in n.EVENTS:
                for details in ({}, None, {"label": None}, numbers, {**numbers, "days": 40}, {**numbers, "last_days": 40},
                                {**numbers, "percent": None}, {**numbers, "free": None}, {"days": 40}):
                    text = n.texts(event, details, lang)
                    self.assertNotRegex("".join(text or ()), r"[?{}]", (lang, event, details))
            self.assertIsNone(n.texts("full_soon", numbers, lang), "no days, no message")
            self.assertIsNone(n.texts("disk_critical", {"days": 3}, lang))
            self.assertTrue(n.texts("disk_critical", numbers, lang))


class DaysTextTest(unittest.TestCase):
    """5.4.6: counts of days agree with the number ("za około 1 dni" was wrong)."""

    def test_polish_and_english_forms(self):
        cases = {1: ("1 dzień", "1 day"), 2: ("2 dni", "2 days"), 5: ("5 dni", "5 days"),
                 12: ("12 dni", "12 days"), 22: ("22 dni", "22 days")}
        for value, (pl, en) in cases.items():
            self.assertEqual(n.days_text(value, "pl"), pl)
            self.assertEqual(n.days_text(value, "en"), en)
        self.assertEqual(n.days_text(1.5, "pl", 1), "1,5 dnia")
        self.assertEqual(n.days_text(1.5, "en", 1), "1.5 days")
        # The noun follows the shown value, rounded down.
        self.assertEqual(n.days_text(1.4, "pl"), "1 dzień")
        self.assertEqual(n.days_text(0.6, "pl"), "0,6 dnia")
        self.assertEqual(n.days_text(2.0, "pl", 1), "2 dni")

    def test_notifications_use_the_forms(self):
        _, message = n.texts("disk_critical", {"label": "/config", "percent": 95.0, "free": GIB, "days": 1.2}, "pl")
        self.assertIn("zapełni się za około 1 dzień", message)
        self.assertNotIn("1 dni", message)
        _, message = n.texts("disk_critical", {"label": "/config", "percent": 95.0, "free": GIB, "days": 1.2}, "en")
        self.assertIn("expected to be full in about 1 day.", message)
        _, message = n.texts("full_soon", {"label": "/config", "percent": 70.0, "free": GIB, "days": 22}, "pl",
                             n.notification_config({"full_soon_days": 31}))
        self.assertIn("za około 22 dni", message)
        self.assertIn("34 dni lub więcej", message)
        self.assertIn("w ciągu 33 dni", n.texts("disk_critical", {"percent": 95.0, "free": GIB}, "pl")[1])

    def test_placeholders_are_the_same_in_every_language(self):
        import string
        def fields(text):
            return sorted(name for _, name, _, _ in string.Formatter().parse(text) if name)
        languages = list(n.TEXT)
        self.assertEqual(sorted(languages), ["en", "pl"])
        for key in n.TEXT["en"]:
            for lang in languages:
                self.assertIn(key, n.TEXT[lang], (lang, key))
                en, other = n.TEXT["en"][key], n.TEXT[lang][key]
                if isinstance(en, tuple):
                    for part_en, part_other in zip(en, other, strict=True):
                        self.assertEqual(fields(part_other), fields(part_en), (lang, key))
                else:
                    self.assertEqual(fields(other), fields(en), (lang, key))
        for text in ("".join(n.TEXT[lang][key]) if isinstance(n.TEXT[lang][key], tuple) else n.TEXT[lang][key]
                     for lang in languages for key in n.TEXT[lang]):
            self.assertNotRegex(text, r"\{(days_value|error_days|warn_days)\}")

    def test_integration_translations_have_the_same_placeholders(self):
        import json, re
        from pathlib import Path
        base = Path(__file__).resolve().parents[1] / "custom_components" / "ha_storage_monitor"
        def flat(node, path=""):
            if isinstance(node, dict):
                for key, value in node.items():
                    yield from flat(value, f"{path}/{key}")
            elif isinstance(node, str):
                yield path, sorted(re.findall(r"\{(\w+)\}", node))
        reference = dict(flat(json.loads((base / "strings.json").read_text(encoding="utf-8"))))
        for name in ("en.json", "pl.json"):
            other = dict(flat(json.loads((base / "translations" / name).read_text(encoding="utf-8"))))
            for path, fields in other.items():
                if path in reference:
                    self.assertEqual(fields, reference[path], (name, path))


class NotifierTest(unittest.IsolatedAsyncioTestCase):
    def make(self, hass, store, options=None):
        notifier = n.ProblemNotifier(hass, store, options or {}, clock=lambda: 1000.0)
        return notifier

    async def started(self, hass, store, options=None):
        notifier = self.make(hass, store, options)
        await notifier.async_load()
        return notifier

    async def test_one_notification_per_problem_with_a_current_text_and_dismissed_when_gone(self):
        hass, store = FakeHass(services=("phone",)), FakeStore()
        with patch.dict(sys.modules, ha_modules(hass)):
            notifier = await self.started(hass, store, {"notify_services": ["phone"]})
            await notifier.async_evaluate(status(source(92)), BACKUP_FAILED, {})
            self.assertEqual(set(hass.notifications), {DISK, BACKUP})
            self.assertEqual(len(hass.calls), 2)
            await notifier.async_evaluate(status(source(93)), BACKUP_FAILED, {})
            self.assertIn("93% full", hass.notifications[DISK][1], "the text follows the measurement")
            self.assertEqual(hass.created.count(BACKUP), 1, "an unchanged text is left alone")
            self.assertEqual(len(hass.calls), 2, "the same ongoing problem does not ring again")
            await notifier.async_evaluate(status(source(93)), BACKUP_RUNNING, {})
            self.assertIn(BACKUP, hass.notifications, "kept while the next backup runs")
            await notifier.async_evaluate(status(source(70)), BACKUP_OK, {})
            self.assertEqual(hass.notifications, {})
            self.assertEqual(store.data, {"version": 2, "active": {}})
            await notifier.async_evaluate(status(source(95)), BACKUP_OK, {})
            self.assertEqual(len(hass.calls), 3, "a new occurrence is announced")

    async def test_a_second_full_disk_has_its_own_notification_and_rings_once(self):
        hass = FakeHass(services=("phone",))
        with patch.dict(sys.modules, ha_modules(hass)):
            notifier = await self.started(hass, FakeStore(), {"notify_services": ["phone"]})
            await notifier.async_evaluate(status(source(92), source(50, uuid="b", label="/media")), None, {})
            await notifier.async_evaluate(status(source(92), source(95, uuid="b", label="/media")), None, {})
            self.assertEqual(set(hass.notifications), {DISK, DISK_B})
            self.assertEqual([call[2]["title"] for call in hass.calls], ["Disk almost full: /config", "Disk almost full: /media"])
            await notifier.async_evaluate(status(source(50), source(measured=False, uuid="b")), None, {})
            self.assertEqual(set(hass.notifications), {DISK_B}, "an unplugged disk is not a repaired one")
            await notifier.async_evaluate(status(source(50)), None, {})
            self.assertEqual(hass.notifications, {}, "no longer measured")

    async def test_values_around_the_limit_and_a_lost_estimate_do_not_ring_again(self):
        hass = FakeHass(services=("phone",))
        with patch.dict(sys.modules, ha_modules(hass)):
            notifier = await self.started(hass, FakeStore(), {"notify_services": ["phone"]})
            for used in (90, 89, 90, 88.5, 91):
                await notifier.async_evaluate(status(source(used)), None, {})
            self.assertEqual(len(hass.calls), 1)
            await notifier.async_evaluate(status(source(60)), None, {})
            for forecast in ({"days": 29}, {"days": 31}, {"reason": "insufficient_span"}, {"days": 28}):
                await notifier.async_evaluate(status(source(60, **forecast)), None, {})
                self.assertIn(DISK, hass.notifications)
            self.assertEqual(len(hass.calls), 2)

    async def test_after_a_restart_a_lasting_problem_comes_back_without_phones(self):
        hass, store, options = FakeHass(services=("phone",)), FakeStore(), {"notify_services": ["phone"]}
        with patch.dict(sys.modules, ha_modules(hass)):
            first = await self.started(hass, store, options)
            await first.async_evaluate(status(source(92)), None, {})
            hass.restart()
            restarted = await self.started(hass, store, options)
            await restarted.async_evaluate(status(source(measured=False)), None, {})
            self.assertIn("92% full", hass.notifications[DISK][1], "not read yet: the last known values")
            await restarted.async_evaluate(status(source(94)), None, {})
            self.assertIn("94% full", hass.notifications[DISK][1])
            self.assertEqual(len(hass.calls), 1)
            self.assertEqual(restarted.active, {"disk_critical": 1})

    async def test_closed_by_the_user_stays_closed_also_after_a_restart(self):
        hass, store = FakeHass(), FakeStore()
        with patch.dict(sys.modules, ha_modules(hass)):
            first = await self.started(hass, store)
            await first.async_evaluate(status(source(92)), None, {})
            hass.close(DISK)
            await asyncio.gather(*asyncio.all_tasks() - {asyncio.current_task()})  # the save, which checks the file in a thread
            self.assertTrue(store.data["active"]["disk_critical:a"]["dismissed"], "saved at once")
            await first.async_evaluate(status(source(93)), None, {})
            hass.restart()
            restarted = await self.started(hass, store)
            await restarted.async_evaluate(status(source(94)), None, {})
            self.assertEqual(hass.notifications, {})
            await restarted.async_evaluate(status(source(50)), None, {})
            await restarted.async_evaluate(status(source(94)), None, {})
            self.assertIn(DISK, hass.notifications, "a new occurrence is a new notification")

    async def test_home_assistant_clearing_up_while_stopping_is_not_the_user(self):
        hass, store = FakeHass(), FakeStore()
        with patch.dict(sys.modules, ha_modules(hass)):
            first = await self.started(hass, store)
            await first.async_evaluate(status(source(92)), None, {})
            hass.is_stopping = True
            hass.close(DISK)
            await asyncio.sleep(0)
            hass.restart()
            hass.is_stopping = False
            restarted = await self.started(hass, store)
            await restarted.async_evaluate(status(source(92)), None, {})
            self.assertIn(DISK, hass.notifications)

    async def test_closed_during_a_reload_stays_closed(self):
        hass, store = FakeHass(), FakeStore()
        with patch.dict(sys.modules, ha_modules(hass)):
            first = await self.started(hass, store)
            await first.async_evaluate(status(source(92)), None, {})
            await first.async_stop()
            self.assertEqual(hass.callbacks, [], "nothing listens during the reload")
            self.assertIn(DISK, hass.notifications, "a reload leaves it on screen")
            hass.close(DISK)
            again = await self.started(hass, store)
            await again.async_evaluate(status(source(93)), None, {})
            self.assertEqual(hass.notifications, {})

    async def test_a_full_disk_and_a_reload_neither_send_again_nor_bring_back_a_closed_notification(self):
        for full in ("raises", "silent"):
            hass, store, options = FakeHass(services=("phone",)), FakeStore(), {"notify_services": ["phone"]}
            store.full = full
            with patch.dict(sys.modules, ha_modules(hass)), self.assertLogs(n._LOGGER, "WARNING") as logs:
                n._LOGGER.warning("assertLogs needs one line")
                first = await self.started(hass, store, options)
                await first.async_evaluate(status(source(99)), BACKUP_FAILED, {})
                self.assertEqual(set(hass.notifications), {DISK, BACKUP}, "shown although nothing can be saved")
                self.assertEqual(len(hass.calls), 2, full)
                hass.close(DISK)
                await first.async_stop()  # before the save of the closing had a turn
                again = await self.started(hass, store, options)
                await again.async_evaluate(status(source(99)), BACKUP_FAILED, {})
                self.assertEqual((set(hass.notifications), len(hass.calls)), ({BACKUP}, 2), full)
                self.assertIsNone(store.data)
                store.full = None
                await again.async_evaluate(status(source(99)), BACKUP_FAILED, {})
                self.assertTrue(store.data["active"]["disk_critical:a"]["dismissed"], "saved when there is space")
                saves = store.saves
                await again.async_evaluate(status(source(99)), BACKUP_FAILED, {})
                self.assertEqual(store.saves, saves, "and then not without a change")
                await again.async_stop()
                hass.restart()
                restarted = await self.started(hass, store, options)
                await restarted.async_evaluate(status(source(99)), BACKUP_FAILED, {})
                self.assertEqual((set(hass.notifications), len(hass.calls)), ({BACKUP}, 2), full)
            self.assertEqual(len([line for line in logs.output if "could not be saved" in line]), 2, "once per run, not with every try")

    async def test_a_memory_that_did_not_reach_the_disk_is_saved_again_without_a_change(self):
        hass, store, options = FakeHass(services=("phone",)), FakeStore(), {"notify_services": ["phone"]}
        reading = lambda: (status(source(50)), BACKUP_FAILED, {})
        store.full = "silent"
        with patch.dict(sys.modules, ha_modules(hass)), self.assertLogs(n._LOGGER, "WARNING"):
            first = await self.started(hass, store, options)
            first.schedule(reading)
            await first._task
            hass.close(BACKUP)
            await asyncio.sleep(0.05)
            self.assertEqual([delay for delay, _action in hass.later], [n.SAVE_AGAIN_AFTER], "one timer, no loop")
            hass.later.pop()[1](None)
            await first._task
            self.assertEqual([delay for delay, _action in hass.later], [n.SAVE_AGAIN_AFTER], "still full")
            store.full = None
            hass.later.pop()[1](None)
            await first._task
            self.assertEqual(hass.later, [], "saved, so no more")
            hass.restart()
            restarted = await self.started(hass, store, options)
            await restarted.async_evaluate(*reading())
        self.assertEqual((hass.notifications, len(hass.calls)), ({}, 1))

    async def test_space_back_just_before_a_restart_is_used_by_the_last_save(self):
        hass, store = FakeHass(), FakeStore()
        store.full = "silent"
        with patch.dict(sys.modules, ha_modules(hass)), self.assertLogs(n._LOGGER, "WARNING"):
            first = await self.started(hass, store)
            await first.async_evaluate(status(source(99)), None, {})
            hass.close(DISK)
            store.full = None
            await first.async_stop()
            self.assertTrue(store.data["active"]["disk_critical:a"]["dismissed"])
            saves = store.saves
            await asyncio.sleep(0.01)
            self.assertEqual(store.saves, saves, "a stopped run writes nothing over the next one")

    async def test_a_reload_during_a_slow_save_counts_a_failed_try_once(self):
        hass, store, options = FakeHass(services=("phone",)), FakeStore(), {"notify_services": ["phone"]}
        hass.fail.add("phone")
        save, gate = store.async_save, asyncio.Event()

        async def slow(data):
            if data["active"]["disk_critical:a"]["pending"]["phone"]["failures"]:
                await gate.wait()
            await save(data)

        store.async_save = slow
        with patch.dict(sys.modules, ha_modules(hass)), self.assertLogs(n._LOGGER, "WARNING"), patch.object(n, "SAVE_TIMEOUT", 0.01):
            first = await self.started(hass, store, options)
            first.schedule(lambda: (status(source(92)), None, {}))
            await asyncio.sleep(0.05)
            await first.async_stop()
            gate.set()
            again = await self.started(hass, store, options)
            await again.async_evaluate(status(source(92)), None, {})
        self.assertEqual(len(hass.calls), 1)
        self.assertEqual(store.data["active"]["disk_critical:a"]["pending"]["phone"]["failures"], 1)

    async def test_a_removed_integration_leaves_no_memory(self):
        hass = FakeHass()
        with patch.dict(sys.modules, ha_modules(hass)):
            first = await self.started(hass, FakeStore())
            await first.async_evaluate(status(source(99)), None, {})
            hass.close(DISK)
            await asyncio.sleep(0)
            await first.async_stop()
            n.async_withdraw(hass)
            n.async_forget(hass)
            added = await self.started(hass, FakeStore())
            await added.async_evaluate(status(source(99)), None, {})
            self.assertEqual(set(hass.notifications), {DISK})

    async def test_the_critical_text_recalculates_a_lost_estimate_for_the_free_space(self):
        hass = FakeHass()
        with patch.dict(sys.modules, ha_modules(hass)):
            notifier = await self.started(hass, FakeStore())
            await notifier.async_evaluate(status(source(80, days=20)), None, {})
            await notifier.async_evaluate(status(source(90, reason="insufficient_samples")), None, {})
            self.assertIn("at the last measured growth full in about 10 days", hass.notifications[DISK][1])

    async def test_disabling_or_removing_takes_everything_down_and_is_not_the_user(self):
        hass, store = FakeHass(), FakeStore()
        with patch.dict(sys.modules, ha_modules(hass)):
            notifier = await self.started(hass, store)
            await notifier.async_evaluate(status(source(92)), BACKUP_FAILED, {})
            n.async_withdraw(hass)
            await asyncio.sleep(0)
            self.assertEqual(hass.notifications, {})
            again = await self.started(hass, store)
            await again.async_evaluate(status(source(92)), BACKUP_FAILED, {})
            self.assertEqual(set(hass.notifications), {DISK, BACKUP})

    async def test_memory_of_5_4_6_does_not_ring_again_and_a_second_disk_does(self):
        hass = FakeHass(services=("phone",))
        store = FakeStore({"version": 1, "active": {"disk_critical": {"since": 5.0, "sent": True}}})
        with patch.dict(sys.modules, ha_modules(hass)):
            notifier = await self.started(hass, store, {"notify_services": ["phone"]})
            await notifier.async_evaluate(None, BACKUP_FAILED, {})
            notifier = await self.started(hass, store, {"notify_services": ["phone"]})
            hass.calls.clear()
            await notifier.async_evaluate(status(source(92), source(95, uuid="b", label="/media")), BACKUP_FAILED, {})
            self.assertEqual([call[2]["title"] for call in hass.calls], ["Disk almost full: /config"],
                             "5.4.6 told about the fuller disk only")

    async def test_unreadable_memory_starts_empty(self):
        hass = FakeHass()
        with patch.dict(sys.modules, ha_modules(hass)):
            for store in (FakeStore(broken=True), FakeStore({"version": 9, "active": {"disk_critical": {}}}),
                          FakeStore({"version": 1, "active": {"x": {"since": 1, "sent": True},
                                                              "disk_critical": {"since": "a", "sent": True}}})):
                notifier = self.make(hass, store)
                await notifier.async_load()
                self.assertEqual(notifier.active, {})

    async def test_switched_off_events_are_not_sent_and_are_sent_when_switched_on_again(self):
        hass, store = FakeHass(), FakeStore()
        with patch.dict(sys.modules, ha_modules(hass)):
            off = self.make(hass, store, {"notify_disk_critical": False})
            await off.async_load()
            await off.async_evaluate(status(source(92)), None, {})
            self.assertEqual(hass.created, [])
            on = self.make(hass, store, {"notify_disk_critical": True})
            await on.async_load()
            await on.async_evaluate(status(source(92)), None, {})
            self.assertEqual(hass.created, [DISK])
            off = self.make(hass, store, {"notify_disk_critical": False})
            await off.async_load()
            await off.async_evaluate(None, None, {})
            self.assertEqual(hass.notifications, {}, "switched off: gone, also without a reading")

    async def test_early_warning_is_off_by_default_and_on_when_chosen(self):
        hass = FakeHass()
        with patch.dict(sys.modules, ha_modules(hass)):
            notifier = self.make(hass, FakeStore())
            await notifier.async_load()
            await notifier.async_evaluate(status(source(60, days=40)), None, {})
            self.assertEqual(hass.created, [])
            notifier = self.make(hass, FakeStore(), {"notify_full_soon": True})
            await notifier.async_load()
            await notifier.async_evaluate(status(source(60, days=40)), None, {})
            self.assertEqual(hass.created, [SOON])

    async def test_early_warning_gives_way_to_the_critical_one_and_does_not_ring_on_the_way_back(self):
        hass = FakeHass(services=("phone",))
        with patch.dict(sys.modules, ha_modules(hass)):
            notifier = await self.started(hass, FakeStore(), {"notify_full_soon": True, "notify_services": ["phone"]})
            for days, shown in ((40, {SOON}), (20, {DISK}), (40, {SOON}), (80, set())):
                await notifier.async_evaluate(status(source(60, days=days)), None, {})
                self.assertEqual(set(hass.notifications), shown, days)
            self.assertEqual(len(hass.calls), 2)

    async def test_a_disk_enlarged_or_cleaned_without_an_estimate_takes_the_notification_down(self):
        for after, stays in ((source(77, total=1000, reason="insufficient_samples"), False),
                             (source(20, reason="insufficient_samples"), False),
                             (source(77, reason="insufficient_samples"), True)):
            hass = FakeHass()
            with patch.dict(sys.modules, ha_modules(hass)):
                notifier = await self.started(hass, FakeStore())
                await notifier.async_evaluate(status(source(77, days=12)), None, {})
                self.assertEqual(set(hass.notifications), {DISK})
                for _ in range(3):
                    await notifier.async_evaluate(status(after), None, {})
                self.assertEqual(set(hass.notifications), {DISK} if stays else set())

    async def test_without_the_critical_notification_the_early_warning_stays(self):
        options = {"notify_disk_critical": False, "notify_full_soon": True, "notify_services": ["phone"]}
        hass = FakeHass(services=("phone",))
        with patch.dict(sys.modules, ha_modules(hass)):
            notifier = await self.started(hass, FakeStore(), options)
            for days in (40, 20):
                await notifier.async_evaluate(status(source(60, days=days)), None, {})
                self.assertIn(f"in about {days} days", hass.notifications[SOON][1])
            self.assertEqual(len(hass.calls), 1)
        hass = FakeHass(services=("phone",))
        with patch.dict(sys.modules, ha_modules(hass)):
            notifier = await self.started(hass, FakeStore(), options)
            await notifier.async_evaluate(status(source(92, days=20)), None, {})
            self.assertEqual((set(hass.notifications), len(hass.calls)), ({SOON}, 1), "the first reading already")

    async def test_switching_the_critical_notification_during_a_problem(self):
        hass, store = FakeHass(services=("phone",)), FakeStore()
        with patch.dict(sys.modules, ha_modules(hass)):
            for critical, shown, calls in ((True, DISK, 1), (False, SOON, 1), (True, DISK, 2)):
                notifier = await self.started(hass, store, {
                    "notify_disk_critical": critical, "notify_full_soon": True, "notify_services": ["phone"]})
                await notifier.async_evaluate(status(source(92, days=20)), None, {})
                await notifier.async_stop()
                self.assertEqual((set(hass.notifications), len(hass.calls)), ({shown}, calls))

    async def test_a_covered_warning_keeps_its_values_for_later(self):
        hass = FakeHass("pl")
        with patch.dict(sys.modules, ha_modules(hass)):
            notifier = await self.started(hass, FakeStore(), {"notify_full_soon": True})
            await notifier.async_evaluate(status(source(90, days=45)), None, {})
            self.assertEqual(set(hass.notifications), {DISK})
            await notifier.async_evaluate(status(source(87.5, reason="insufficient_span")), None, {})
            self.assertEqual(set(hass.notifications), {SOON})
            self.assertIn("zapełni się za około 56 dni", hass.notifications[SOON][1], "45 days at 10 GiB free")

    async def test_a_closed_backup_notification_stays_closed_when_the_next_backup_fails_too(self):
        hass = FakeHass()
        with patch.dict(sys.modules, ha_modules(hass)):
            notifier = await self.started(hass, FakeStore())
            await notifier.async_evaluate(None, BACKUP_FAILED, {})
            hass.close(BACKUP)
            await notifier.async_evaluate(None, {**BACKUP_FAILED, "last_attempted": "2026-12-08T04:25:00+00:00"}, {})
            self.assertEqual(hass.notifications, {})

    async def test_a_phone_that_keeps_failing_is_left_alone_until_its_service_returns(self):
        hass, store, now = FakeHass(services=("a",)), FakeStore(), [1000.0]
        hass.fail.add("a")
        with patch.dict(sys.modules, ha_modules(hass)), self.assertLogs(n._LOGGER, "WARNING") as logs:
            async def run(hours=24, reading=(status(source(95)), None, {})):
                sent = []
                for _ in range(hours * 12):
                    before = len(hass.calls)
                    await notifier.async_evaluate(*reading)
                    sent += [now[0]] * (len(hass.calls) - before)
                    now[0] += 300
                return [int(at - sent[0]) for at in sent]

            async def start():
                started = await self.started(hass, store, {"notify_services": ["a"]})
                started._clock = lambda: now[0]
                return started

            tries = [0, 300, 1200, 4800]
            notifier = await start()
            self.assertEqual(await run(), tries)
            await notifier.async_stop()
            notifier = await start()
            self.assertEqual(await run(), [], "a reload is not a returned service")
            hass.available.clear()
            hass.listeners[1](SimpleNamespace(data={"domain": "notify", "service": "a"}))
            hass.available.add("a")
            self.assertEqual(await run(), tries, "removed and registered again")
            await run(1, (status(source(50)), None, {}))
            self.assertEqual(await run(), tries, "a new problem")
            await notifier.async_stop()
            hass.restart()
            notifier = await start()
            self.assertEqual(await run(), tries, "Home Assistant started again")
        self.assertEqual(sum("not trying again" in line for line in logs.output), 4)

    async def test_a_write_that_ends_after_a_reload_does_not_bring_the_older_memory_back(self):
        for removed in (False, True, "and added again"):
            hass, store, go = FakeHass(), FakeStore(), threading.Event()
            hung = HungStore(store)
            with (patch.dict(sys.modules, ha_modules(hass)), patch.object(n, "SAVE_TIMEOUT", 0.05),
                  self.assertLogs(n._LOGGER, "WARNING")):
                first = await self.started(hass, hung)
                await first.async_evaluate(status(source(95)), None, {})
                hung.go = go
                first._records["disk_critical:a"]["since"] = 1.0
                first._unsaved = True
                await first.async_stop()
                if removed:
                    n.async_forget(hass)
                    await store.async_remove()
                    if removed is not True:
                        added = FakeStore()
                        added.key = "ha_storage_monitor.y.notifications"
                        added.path = str(Path(added.folder.name) / added.key)
                        second = await self.started(hass, added)
                        await second.async_evaluate(status(source(97)), None, {})
                else:
                    second = await self.started(hass, store)
                    await second.async_evaluate(status(source(97)), None, {})
                    newest = json.loads(Path(store.path).read_text())["data"]
                go.set()
                self.assertTrue(await asyncio.to_thread(hung.done.wait, 5), "the old write ended")
                # And what runs after a write that nobody waited for.
                await asyncio.wait_for(asyncio.gather(*(task for task in asyncio.all_tasks()
                                                        if getattr(task.get_coro(), "__name__", None) == "_after_late_write")), 5)
                if removed:
                    self.assertFalse(Path(store.path).exists(), "removed stays removed")
                    if removed is not True:
                        saved = json.loads(Path(added.path).read_text())["data"]
                        self.assertEqual(saved["active"]["disk_critical:a"]["details"]["percent"], 97)
                else:
                    self.assertEqual(json.loads(Path(store.path).read_text())["data"], newest)
                    self.assertEqual(newest["active"]["disk_critical:a"]["details"]["percent"], 97)

    async def test_a_reload_while_a_message_is_on_its_way_does_not_send_it_twice(self):
        for fails, moment in ((False, "during"), (False, "before"), (True, "before")):
            hass, store, gate = FakeHass(services=("slow",)), FakeStore(), asyncio.Event()
            call = hass.services.async_call

            started = []

            async def slow(*args, **kwargs):
                started.append(args)
                await gate.wait()
                await call(*args, **kwargs)

            hass.services.async_call = slow
            if fails:
                hass.fail.add("slow")
            options, reading = {"notify_services": ["slow"]}, lambda: (status(source(92)), None, {})
            with patch.dict(sys.modules, ha_modules(hass)), self.assertLogs(n._LOGGER, "WARNING") as logs:
                n._LOGGER.warning("assertLogs needs one line")
                first = await self.started(hass, store, options)
                first.schedule(reading)
                await asyncio.sleep(0.01)
                await asyncio.wait_for(first.async_stop(), 1)
                if moment == "before":
                    gate.set()
                    await asyncio.sleep(0.01)
                second = await self.started(hass, store, options)
                second.schedule(reading)
                await asyncio.sleep(0.01)
                gate.set()
                await second._task
                await second.async_evaluate(*reading())
                self.assertEqual((len(started), len(hass.calls)), (1, 1), (fails, moment))
                pending = store.data["active"]["disk_critical:a"]["pending"]
                self.assertEqual({name: state["failures"] for name, state in pending.items()}, {"slow": 1} if fails else {})
                self.assertEqual(hass.data[n.SENDING], {})

    async def test_only_the_phone_that_missed_the_message_is_tried_again(self):
        hass, store, now = FakeHass(services=("a", "b")), FakeStore(), [1000.0]
        hass.fail.add("a")
        options = {"notify_services": ["a", "b", "late"]}
        with patch.dict(sys.modules, ha_modules(hass)), self.assertLogs(n._LOGGER, "WARNING") as logs:
            notifier = await self.started(hass, store, options)
            notifier._clock = lambda: now[0]
            reading = lambda: (None, BACKUP_FAILED, {})
            notifier.schedule(reading)
            await notifier._task
            self.assertEqual([call[1] for call in hass.calls], ["a", "b"])
            self.assertEqual(hass.calls[1][2]["title"], "Automatic backup failed")
            self.assertEqual(set(store.data["active"]["backup_failed"]["pending"]), {"a", "late"}, "saved for a restart")
            self.assertEqual(hass.later[-1][0], 300)
            await notifier.async_evaluate(*reading())
            self.assertEqual(len(hass.calls), 2, "not before its time")
            now[0] += 300
            hass.fail.clear()
            hass.later[-1][1](None)
            await notifier._task
            self.assertEqual([call[1] for call in hass.calls], ["a", "b", "a"])
            # The late phone registers its service and only it gets the message.
            hass.available.add("late")
            hass.listeners[0](SimpleNamespace(data={"domain": "notify", "service": "late"}))
            await notifier._task
            self.assertEqual([call[1] for call in hass.calls], ["a", "b", "a", "late"])
            self.assertEqual(store.data["active"]["backup_failed"]["pending"], {})
            await notifier.async_stop()
            self.assertEqual((hass.listeners, hass.callbacks), ([], []))
        self.assertTrue(any("notify.late" in line for line in logs.output))
        self.assertTrue(any("notify.a " in line for line in logs.output))

    async def test_a_phone_missed_before_a_restart_gets_the_message_after_it(self):
        hass, store, options = FakeHass(), FakeStore(), {"notify_services": ["phone"]}
        with patch.dict(sys.modules, ha_modules(hass)), self.assertLogs(n._LOGGER, "WARNING"):
            first = await self.started(hass, store, options)
            await first.async_evaluate(status(source(92)), None, {})
            hass.restart()
            hass.available.add("phone")
            again = await self.started(hass, store, options)
            await again.async_evaluate(status(source(93)), None, {})
            await again.async_evaluate(status(source(93)), None, {})
        self.assertEqual([call[1] for call in hass.calls], ["phone"])

    async def test_test_notification_reports_what_was_delivered_in_the_ha_language(self):
        hass = FakeHass("pl", services=("mobile_app_a",))
        with patch.dict(sys.modules, ha_modules(hass)), self.assertLogs(n._LOGGER, "WARNING"):
            result = await n.async_send_test(hass, n.notification_config({"notify_services": ["mobile_app_a", "gone"]}))
        self.assertEqual(result, {"delivered": ["persistent_notification", "notify.mobile_app_a"], "skipped": ["notify.gone"]})
        self.assertEqual(hass.notifications["ha_storage_monitor_notification_test"][0], "Storage Monitor: powiadomienie testowe")

    async def test_test_notification_gives_up_on_a_phone_that_never_answers(self):
        hass = FakeHass(services=("hangs", "works"))
        call = hass.services.async_call

        async def async_call(domain, service, data, **kwargs):
            if service == "hangs":
                await asyncio.Event().wait()
            return await call(domain, service, data, **kwargs)

        hass.services.async_call = async_call
        with patch.dict(sys.modules, ha_modules(hass)), patch.object(n, "SEND_TIMEOUT", 0.05), \
                self.assertLogs(n._LOGGER, "WARNING") as logs:
            result = await asyncio.wait_for(
                n.async_send_test(hass, n.notification_config({"notify_services": ["hangs", "works"]})), 5)
        self.assertEqual(result, {"delivered": ["persistent_notification", "notify.works"], "skipped": ["notify.hangs"]})
        self.assertIn("notify.hangs: TimeoutError", logs.output[0])

    async def test_schedule_runs_one_check_at_a_time_and_never_raises(self):
        hass = FakeHass()
        with patch.dict(sys.modules, ha_modules(hass)):
            notifier = self.make(hass, FakeStore())
            await notifier.async_load()
            notifier.schedule(lambda: (status(source(92)), None, {}))
            notifier.schedule(lambda: (status(source(92)), None, {}))
            await notifier._task
            self.assertEqual(hass.created, [DISK])
            notifier.schedule(lambda: 1 / 0)
            with self.assertLogs(n._LOGGER, "ERROR"):
                await notifier._task
            await notifier.async_stop()


class FakeIr:
    class IssueSeverity:
        ERROR, WARNING = "error", "warning"

    def __init__(self):
        self.issues = {}

    def async_create_issue(self, hass, domain, issue_id, **kwargs):
        self.issues[issue_id] = kwargs

    def async_delete_issue(self, hass, domain, issue_id):
        self.issues.pop(issue_id, None)


class IssueTest(unittest.TestCase):
    def setUp(self):
        self.ir = FakeIr()
        patcher = patch.object(issues, "_ir", lambda: self.ir)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_history_repair_names_the_file_and_is_an_error(self):
        issues.report_history_unavailable(None, "abc")
        issue = self.ir.issues["stored_history_unavailable"]
        self.assertEqual(issue["severity"], "error")
        self.assertEqual(issue["translation_placeholders"], {"file": ".storage/ha_storage_monitor.abc"})
        issues.report_history_unavailable(None, "abc", newer=True)
        self.assertEqual(self.ir.issues["stored_history_unavailable"]["translation_key"], "stored_history_newer")
        issues.report_history_not_saved(None, "abc")
        self.assertEqual(list(self.ir.issues), ["stored_history_unavailable"], "one entry in Repairs")
        self.assertEqual(self.ir.issues["stored_history_unavailable"]["translation_key"], "stored_history_not_saved")
        issues.clear_history_unavailable(None)
        self.assertEqual(self.ir.issues, {})

    def test_database_repair_only_where_the_administrator_must_act(self):
        db = issues.DatabaseIssue(None)
        db.update({"bytes": None, "engine": None, "reason": "recorder_not_loaded"})
        self.assertEqual(self.ir.issues, {}, "without the Recorder the card explains it")
        db.update({"bytes": None, "engine": "oracle", "reason": "engine_unsupported"})
        self.assertEqual(self.ir.issues["database_size_unmeasured"]["translation_key"], "database_engine_unsupported")
        self.assertEqual(self.ir.issues["database_size_unmeasured"]["translation_placeholders"], {"engine": "oracle"})
        db.update({"bytes": 5, "engine": "sqlite", "reason": None})
        self.assertEqual(self.ir.issues, {})

    def test_a_failed_query_becomes_a_repair_from_the_second_one_and_goes_when_measured(self):
        db = issues.DatabaseIssue(None)
        failed = {"bytes": None, "engine": "sqlite", "reason": "query_failed"}
        db.update({"bytes": 5, "engine": "sqlite", "reason": None})
        db.update(failed)
        self.assertEqual(self.ir.issues, {}, "one failure can be a busy database")
        db.update(failed)
        self.assertEqual(self.ir.issues["database_size_unmeasured"]["translation_key"], "database_query_failed")
        db.update({"bytes": None, "engine": "sqlite", "reason": "recorder_starting"})
        self.assertIn("database_size_unmeasured", self.ir.issues, "starting is not a recovery")
        db.update({"bytes": 5, "engine": "sqlite", "reason": None})
        self.assertEqual(self.ir.issues, {})

    def test_after_a_reload_the_first_measurement_settles_an_old_repair(self):
        self.ir.issues["database_size_unmeasured"] = {"translation_key": "database_query_failed"}
        issues.DatabaseIssue(None).update({"bytes": 5, "engine": "sqlite", "reason": None})
        self.assertEqual(self.ir.issues, {})

    def test_unload_takes_the_database_repair_back(self):
        db = issues.DatabaseIssue(None)
        db.update({"bytes": None, "engine": "oracle", "reason": "engine_unsupported"})
        db.clear()
        self.assertEqual(self.ir.issues, {})

    def test_every_repair_and_option_is_translated_in_english_and_polish(self):
        import json
        root = Path(__file__).resolve().parents[1] / "custom_components/ha_storage_monitor"
        keys = {*issues.HISTORY_REASONS, *issues.DATABASE_REASONS.values()}
        options = {*n.CONF_EVENT.values(), n.CONF_FULL_SOON_DAYS, n.CONF_NOTIFY_SERVICES, "send_test_notification"}
        for name in ("strings.json", "translations/en.json", "translations/pl.json"):
            data = json.loads((root / name).read_text(encoding="utf-8"))
            self.assertEqual(set(data["issues"]), keys, name)
            for key in keys:
                self.assertIn("What to do" if "pl" not in name else "Co zrobić", data["issues"][key]["description"])
            self.assertTrue(options <= set(data["options"]["step"]["init"]["data"]), name)
            self.assertTrue(options <= set(data["options"]["step"]["init"]["data_description"]), name)
            self.assertIn("send_test_notification", data["services"])


if __name__ == "__main__":
    unittest.main()
