"""5.4.6 problem notifications and Repairs, without a running Home Assistant."""
import asyncio
import copy
import importlib
from pathlib import Path
import sys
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
        hass = self

        class Services:
            def has_service(self, domain, service):
                return domain == "notify" and service in hass.available

            async def async_call(self, domain, service, data, blocking=False):
                hass.calls.append((domain, service, data))
                if service in hass.fail:
                    raise RuntimeError("phone offline")

        self.services = Services()

    def async_create_task(self, coro, name=None):
        return asyncio.get_running_loop().create_task(coro)


class FakeStore:
    def __init__(self, data=None, broken=False):
        self.data, self.broken, self.saves = copy.deepcopy(data), broken, 0

    async def async_load(self):
        if self.broken:
            raise ValueError("corrupt")
        return copy.deepcopy(self.data)

    async def async_save(self, data):
        self.saves += 1
        self.data = copy.deepcopy(data)


def ha_modules(hass):
    def create(h, message, title=None, notification_id=None):
        h.notifications[notification_id] = (title, message)
        h.created.append(notification_id)

    def dismiss(h, notification_id):
        h.notifications.pop(notification_id, None)

    persistent = SimpleNamespace(async_create=create, async_dismiss=dismiss)
    return {"homeassistant": SimpleNamespace(), "homeassistant.components": SimpleNamespace(persistent_notification=persistent)}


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
    def test_disk_critical_by_percent_or_by_days_with_the_worst_filesystem(self):
        result = n.evaluate(status(source(91, label="/config"), source(95, label="/media", uuid="b")), None, {}, 60)
        self.assertEqual(result["disk_critical"]["label"], "/media")
        self.assertEqual(n.evaluate(status(source(40, days=12)), None, {}, 60)["disk_critical"]["days"], 12)

    def test_cleared_only_when_every_filesystem_is_measured(self):
        self.assertIs(n.evaluate(status(source(89, days=31)), None, {}, 60)["disk_critical"], False)
        unknown = n.evaluate(status(source(40), source(measured=False, uuid="b")), None, {}, 60)
        self.assertIsNone(unknown["disk_critical"], "a missing sample never clears a notification")
        self.assertIsNone(n.evaluate(None, None, {}, 60)["disk_critical"])

    def test_backup_failed_running_and_recovered(self):
        self.assertEqual(n.evaluate(None, BACKUP_FAILED, {}, 60)["backup_failed"]["attempted"], BACKUP_FAILED["last_attempted"])
        self.assertIsNone(n.evaluate(None, BACKUP_RUNNING, {}, 60)["backup_failed"],
                          "a running backup is neither a failure nor a recovery")
        self.assertIs(n.evaluate(None, BACKUP_OK, {}, 60)["backup_failed"], False)
        self.assertIsNone(n.evaluate(None, {"available": False}, {}, 60)["backup_failed"])

    def test_full_soon_between_the_error_level_and_the_chosen_days(self):
        self.assertEqual(n.evaluate(status(source(50, days=45)), None, {}, 60)["full_soon"]["days"], 45)
        self.assertIs(n.evaluate(status(source(50, days=70)), None, {}, 60)["full_soon"], False)
        self.assertIs(n.evaluate(status(source(50, reason="nonpositive_growth")), None, {}, 60)["full_soon"], False)
        self.assertIsNone(n.evaluate(status(source(50, reason="insufficient_span")), None, {}, 60)["full_soon"])
        self.assertIs(n.evaluate(status(source(50, days=20)), None, {}, 60)["full_soon"], False,
                      "under 30 days it is the critical notification instead")


class TextTest(unittest.TestCase):
    def test_messages_carry_the_measured_values_in_both_languages(self):
        details = {"label": "/config", "percent": 91.3, "free": 8.7 * GIB, "days": 12.4}
        title, message = n.texts("disk_critical", details, "en")
        self.assertEqual(title, "Disk almost full: /config")
        self.assertIn("91.3% full, 8.7 GiB free, expected to be full in about 12 days", message)
        title, message = n.texts("disk_critical", details, "pl")
        self.assertEqual(title, "Dysk prawie pełny: /config")
        self.assertIn("91,3%, wolne 8,7 GiB, zapełni się za około 12 dni", message)
        _, message = n.texts("backup_failed", {"attempted": "2026-12-07T04:25:00+00:00", "completed": None}, "en")
        self.assertIn("2026-12-07", message)
        self.assertIn("none yet", message)
        self.assertIn("Settings → System → Backups", message)
        _, message = n.texts("full_soon", {"label": "/config", "percent": 70.0, "days": 45.2}, "pl",
                             n.notification_config({"full_soon_days": 90}))
        self.assertIn("za około 45 dni", message)
        self.assertIn("90 dni", message)
        for lang in ("en", "pl"):
            for event in n.EVENTS:
                self.assertNotIn("{", "".join(n.texts(event, {}, lang)), (lang, event))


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
        # The noun follows the shown, rounded value.
        self.assertEqual(n.days_text(1.4, "pl"), "1 dzień")
        self.assertEqual(n.days_text(0.6, "pl"), "1 dzień")
        self.assertEqual(n.days_text(2.0, "pl", 1), "2 dni")

    def test_notifications_use_the_forms(self):
        _, message = n.texts("disk_critical", {"label": "/config", "percent": 95.0, "free": GIB, "days": 1.2}, "pl")
        self.assertIn("zapełni się za około 1 dzień", message)
        self.assertNotIn("1 dni", message)
        _, message = n.texts("disk_critical", {"label": "/config", "percent": 95.0, "free": GIB, "days": 1.2}, "en")
        self.assertIn("expected to be full in about 1 day.", message)
        _, message = n.texts("full_soon", {"label": "/config", "percent": 70.0, "days": 22}, "pl",
                             n.notification_config({"full_soon_days": 31}))
        self.assertIn("za około 22 dni", message)
        self.assertIn("31 dni lub więcej", message)
        self.assertIn("w ciągu 30 dni", n.texts("disk_critical", {}, "pl")[1])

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

    async def test_one_notification_per_problem_replaced_not_duplicated_and_dismissed_when_gone(self):
        hass, store = FakeHass(), FakeStore()
        with patch.dict(sys.modules, ha_modules(hass)):
            notifier = self.make(hass, store)
            await notifier.async_load()
            await notifier.async_evaluate(status(source(92)), BACKUP_FAILED, {})
            self.assertEqual(set(hass.notifications), {"ha_storage_monitor_disk_critical", "ha_storage_monitor_backup_failed"})
            await notifier.async_evaluate(status(source(93)), BACKUP_FAILED, {})
            self.assertEqual(len(hass.created), 2, "the same ongoing problem is not announced again")
            await notifier.async_evaluate(status(source(93)), BACKUP_RUNNING, {})
            self.assertIn("ha_storage_monitor_backup_failed", hass.notifications, "kept while the next backup runs")
            await notifier.async_evaluate(status(source(70)), BACKUP_OK, {})
            self.assertEqual(hass.notifications, {})
            self.assertEqual(store.data, {"version": 1, "active": {}})
            await notifier.async_evaluate(status(source(95)), BACKUP_OK, {})
            self.assertEqual(hass.created.count("ha_storage_monitor_disk_critical"), 2, "a new occurrence is announced")

    async def test_a_restart_does_not_announce_the_same_ongoing_problem(self):
        hass, store = FakeHass(), FakeStore()
        with patch.dict(sys.modules, ha_modules(hass)):
            first = self.make(hass, store)
            await first.async_load()
            await first.async_evaluate(status(source(92)), None, {})
            restarted = self.make(hass, store)
            await restarted.async_load()
            await restarted.async_evaluate(status(source(92)), None, {})
            self.assertEqual(hass.created, ["ha_storage_monitor_disk_critical"])
            self.assertEqual(restarted.active["disk_critical"]["sent"], True)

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
            self.assertEqual(hass.created, ["ha_storage_monitor_disk_critical"])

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
            self.assertEqual(hass.created, ["ha_storage_monitor_full_soon"])

    async def test_phones_missing_ones_skipped_and_errors_caught_per_service(self):
        hass = FakeHass(services=("mobile_app_a", "mobile_app_b"))
        hass.fail.add("mobile_app_a")
        options = {"notify_services": ["mobile_app_a", "mobile_app_b", "mobile_app_gone"]}
        with patch.dict(sys.modules, ha_modules(hass)), self.assertLogs(n._LOGGER, "WARNING") as logs:
            notifier = self.make(hass, FakeStore(), options)
            await notifier.async_load()
            await notifier.async_evaluate(None, BACKUP_FAILED, {})
        self.assertEqual([call[1] for call in hass.calls], ["mobile_app_a", "mobile_app_b"])
        self.assertEqual(hass.calls[1][2]["title"], "Automatic backup failed")
        self.assertTrue(any("mobile_app_gone" in line for line in logs.output))
        self.assertTrue(any("mobile_app_a" in line for line in logs.output))

    async def test_test_notification_reports_what_was_delivered_in_the_ha_language(self):
        hass = FakeHass("pl", services=("mobile_app_a",))
        with patch.dict(sys.modules, ha_modules(hass)), self.assertLogs(n._LOGGER, "WARNING"):
            result = await n.async_send_test(hass, n.notification_config({"notify_services": ["mobile_app_a", "gone"]}))
        self.assertEqual(result, {"delivered": ["persistent_notification", "notify.mobile_app_a"], "skipped": ["notify.gone"]})
        self.assertEqual(hass.notifications["ha_storage_monitor_notification_test"][0], "Storage Monitor: powiadomienie testowe")

    async def test_schedule_runs_one_check_at_a_time_and_never_raises(self):
        hass = FakeHass()
        with patch.dict(sys.modules, ha_modules(hass)):
            notifier = self.make(hass, FakeStore())
            await notifier.async_load()
            notifier.schedule(lambda: (status(source(92)), None, {}))
            notifier.schedule(lambda: (status(source(92)), None, {}))
            await notifier._task
            self.assertEqual(hass.created, ["ha_storage_monitor_disk_critical"])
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

    def test_every_repair_and_option_is_translated_in_english_and_polish(self):
        import json
        root = Path(__file__).resolve().parents[1] / "custom_components/ha_storage_monitor"
        keys = {"stored_history_unavailable", *issues.DATABASE_REASONS.values()}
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
