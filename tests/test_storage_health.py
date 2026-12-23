"""Problem codes, used share and the database size query without a running HA."""
import asyncio
import importlib.util
from pathlib import Path
import sqlite3
import sys
from types import SimpleNamespace
import unittest

_path = Path(__file__).resolve().parents[1] / "custom_components/ha_storage_monitor/health.py"
_spec = importlib.util.spec_from_file_location("storage_health", _path)
health = importlib.util.module_from_spec(_spec)
sys.modules[_spec.name] = health
_spec.loader.exec_module(health)


def source(used, total=100, days=None):
    return {"current": {"used_bytes": used, "total_bytes": total}, "forecast": {"full_in_days": days}}


class HealthTest(unittest.TestCase):
    def test_used_percent_has_one_decimal_and_needs_a_sample(self):
        self.assertEqual(health.used_percent({"used_bytes": 72_345, "total_bytes": 100_000}), 72.3)
        self.assertEqual(health.used_percent({"used_bytes": 89_960, "total_bytes": 100_000}), 89.9, "not 90.0")
        self.assertEqual(health.used_percent({"used_bytes": 9 * 10**12, "total_bytes": 10**13}), 90)
        self.assertIsNone(health.used_percent(None))
        self.assertIsNone(health.used_percent({"used_bytes": 1, "total_bytes": 0}))

    def test_problem_codes_use_the_card_error_level(self):
        ok = {"sources": [source(89), source(10, days=30)]}
        self.assertEqual(health.problems(ok, {"last_attempt_failed": False}), [])
        self.assertEqual(health.problems({"sources": [source(90)]}, None), ["disk_critical"])
        self.assertEqual(health.problems({"sources": [source(10, days=29.9)]}, None), ["disk_critical"])
        self.assertEqual(health.problems({"sources": [{"current": None, "forecast": {"full_in_days": None}}]},
                                         {"last_attempt_failed": True}), ["backup_failed"])
        two = {"sources": [{**source(50, days=20), "source": {"source_uuid": "a"}}, {**source(50), "source": {"source_uuid": "b"}}]}
        self.assertEqual((health.problems(two, None), health.critical_sources(two)), (["disk_critical"], ["a"]))
        self.assertEqual(health.critical_sources(None), [])
        self.assertEqual((health.DISK_ERROR_PERCENT, health.DISK_WARN_PERCENT,
                          health.FULL_ERROR_DAYS, health.FULL_WARN_DAYS), (90, 80, 30, 60))

    def test_without_recorder_or_backup_nothing_is_measured(self):
        hass = SimpleNamespace(config=SimpleNamespace(components=set()))
        result = asyncio.run(health.async_measure_database(hass))
        self.assertEqual(result, {"bytes": None, "engine": None, "reason": "recorder_not_loaded", "measured_at": None})
        self.assertEqual(health.backup_status(hass), {"available": False, "last_completed": None,
                                                      "last_attempted": None, "last_attempt_failed": False})

    def _backup(self, attempted, completed, state=None, event_state=None, has_state=True):
        """backup_status with a stand-in core backup manager (no HA needed)."""
        from datetime import datetime, timezone
        from unittest.mock import patch
        at = lambda hour: None if hour is None else datetime(2026, 12, 7, hour, tzinfo=timezone.utc)
        manager = SimpleNamespace(config=SimpleNamespace(data=SimpleNamespace(
            last_attempted_automatic_backup=at(attempted), last_completed_automatic_backup=at(completed))))
        if has_state:
            manager.state = state
            manager.last_event = SimpleNamespace(manager_state=state, state=event_state)
        backup = SimpleNamespace(async_get_manager=lambda hass: manager)
        modules = {"homeassistant": SimpleNamespace(), "homeassistant.components": SimpleNamespace(),
                   "homeassistant.components.backup": backup}
        hass = SimpleNamespace(config=SimpleNamespace(components={"backup"}))
        with patch.dict(sys.modules, modules):
            return health.backup_status(hass)["last_attempt_failed"]

    def test_a_running_automatic_backup_is_not_a_failed_one(self):
        # P-HOME 5.4.2: problem was on with backup_failed for the ~9 minutes of every automatic backup.
        self.assertFalse(self._backup(5, 4, "create_backup", "in_progress"))
        self.assertFalse(self._backup(5, 4, "create_backup", "completed"), "Finished, the manager not idle yet")
        self.assertFalse(self._backup(5, None, "create_backup", "in_progress"), "The first automatic backup")

    def test_a_finished_failed_automatic_backup_is_still_reported(self):
        self.assertTrue(self._backup(5, 4, "create_backup", "failed"))
        self.assertTrue(self._backup(5, 4, "idle"))
        self.assertTrue(self._backup(5, 4, "blocked"))
        self.assertTrue(self._backup(5, None, "idle"))
        self.assertTrue(self._backup(5, 4, has_state=False), "Older backup managers keep the old rule")

    def test_a_finished_successful_automatic_backup_is_ok(self):
        self.assertFalse(self._backup(5, 5, "idle"))
        self.assertFalse(self._backup(4, 5, "idle"))
        self.assertFalse(self._backup(None, None, "idle"))

    def test_sqlite_size_matches_the_page_count(self):
        try:
            import sqlalchemy  # noqa: F401
        except ImportError:
            self.skipTest("SQLAlchemy is installed with Home Assistant only")
        from sqlalchemy import create_engine
        from sqlalchemy.orm import Session
        engine = create_engine("sqlite://")
        with Session(engine) as session:
            session.connection().exec_driver_sql("CREATE TABLE states (value TEXT)")
            session.connection().exec_driver_sql("INSERT INTO states VALUES ('" + "x" * 50_000 + "')")
            size = health.query_database_size(session, "sqlite", "")
            pages = session.connection().exec_driver_sql("PRAGMA page_count").scalar()
            page = session.connection().exec_driver_sql("PRAGMA page_size").scalar()
        self.assertEqual(size, pages * page)
        self.assertGreater(size, 50_000)
        self.assertTrue(sqlite3.sqlite_version)


if __name__ == "__main__":
    unittest.main()
