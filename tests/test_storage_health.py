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
        self.assertIsNone(health.used_percent(None))
        self.assertIsNone(health.used_percent({"used_bytes": 1, "total_bytes": 0}))

    def test_problem_codes_use_the_card_error_level(self):
        ok = {"sources": [source(89), source(10, days=30)]}
        self.assertEqual(health.problems(ok, {"last_attempt_failed": False}), [])
        self.assertEqual(health.problems({"sources": [source(90)]}, None), ["disk_critical"])
        self.assertEqual(health.problems({"sources": [source(10, days=29.9)]}, None), ["disk_critical"])
        self.assertEqual(health.problems({"sources": [{"current": None, "forecast": {"full_in_days": None}}]},
                                         {"last_attempt_failed": True}), ["backup_failed"])
        self.assertEqual((health.DISK_ERROR_PERCENT, health.DISK_WARN_PERCENT,
                          health.FULL_ERROR_DAYS, health.FULL_WARN_DAYS), (90, 80, 30, 60))

    def test_without_recorder_or_backup_nothing_is_measured(self):
        hass = SimpleNamespace(config=SimpleNamespace(components=set()))
        result = asyncio.run(health.async_measure_database(hass))
        self.assertEqual(result, {"bytes": None, "engine": None, "reason": "recorder_not_loaded", "measured_at": None})
        self.assertEqual(health.backup_status(hass), {"available": False, "last_completed": None,
                                                      "last_attempted": None, "last_attempt_failed": False})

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
