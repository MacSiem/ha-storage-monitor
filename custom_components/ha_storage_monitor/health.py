"""Recorder database size and backup status for the Storage Monitor entities.

Both reads are cheap and never touch the measured filesystem history. Results
carry codes and numbers only: no database URL, file name, path or backup name.
"""
from __future__ import annotations

from datetime import datetime
import logging
import math
import time
from urllib.parse import urlparse

_LOGGER = logging.getLogger(__name__)

# Same estimate as Settings -> System -> Repairs -> System information
# ("Estimated database size"): SQLite pages, MySQL tables, PostgreSQL database.
_SIZE_QUERIES = {
    "sqlite": ("SELECT page_count * page_size FROM pragma_page_count(), pragma_page_size()", False),
    "mysql": ("SELECT SUM(DATA_LENGTH + INDEX_LENGTH) FROM information_schema.TABLES "
              "WHERE TABLE_SCHEMA=:database_name", True),
    "postgresql": ("SELECT pg_database_size(:database_name)", True),
}
# Problem and warning thresholds shared with the card (used percent and days until full).
DISK_ERROR_PERCENT = 90
DISK_WARN_PERCENT = 80
FULL_ERROR_DAYS = 30
FULL_WARN_DAYS = 60


def _unmeasured(reason, engine=None):
    return {"bytes": None, "engine": engine, "reason": reason, "measured_at": None}


def query_database_size(session, dialect, database_name):
    """Executor side: one read-only size query. Returns bytes or None."""
    from sqlalchemy import text  # noqa: PLC0415 - recorder dependency, loaded lazily

    sql, named = _SIZE_QUERIES[dialect]
    value = session.execute(text(sql), {"database_name": database_name} if named else {}).scalar()
    if value is None:
        return None
    value = float(value)
    return int(value) if value > 0 else None


def _measure(instance, dialect, database_name):
    session = instance.get_session()
    try:
        return query_database_size(session, dialect, database_name)
    finally:
        session.close()


async def async_measure_database(hass, *, clock=time.time):
    """Measure the Recorder database through the Recorder's own executor."""
    if "recorder" not in hass.config.components:
        return _unmeasured("recorder_not_loaded")
    try:
        from homeassistant.helpers.recorder import get_instance  # noqa: PLC0415

        instance = get_instance(hass)
    except (ImportError, KeyError):
        return _unmeasured("recorder_not_loaded")
    dialect = getattr(getattr(instance, "dialect_name", None), "value", getattr(instance, "dialect_name", None))
    dialect = str(dialect).lower() if dialect else None
    if dialect not in _SIZE_QUERIES:
        return _unmeasured("engine_unsupported" if dialect else "recorder_starting", dialect)
    ready = getattr(instance, "async_db_ready", None)
    if ready is None or not ready.done() or ready.cancelled() or ready.exception() is not None or ready.result() is not True:
        return _unmeasured("recorder_starting", dialect)
    database_name = urlparse(getattr(instance, "db_url", "") or "").path.lstrip("/")
    try:
        size = await instance.async_add_executor_job(_measure, instance, dialect, database_name)
    except Exception:  # noqa: BLE001 - never fail the storage refresh for an estimate
        _LOGGER.debug("Recorder database size query failed", exc_info=True)
        return _unmeasured("query_failed", dialect)
    if size is None:
        return _unmeasured("no_data", dialect)
    return {"bytes": size, "engine": dialect, "reason": None, "measured_at": clock()}


def _iso(value):
    return value.isoformat() if isinstance(value, datetime) else None


def _creating_backup(manager):
    """True while the core backup manager creates a backup that has not failed.

    BackupManagerState and CreateBackupState are StrEnums ("create_backup",
    "failed"); managers without a state keep the attempt/completion rule.
    """
    if getattr(manager, "state", None) != "create_backup":
        return False
    return getattr(getattr(manager, "last_event", None), "state", None) != "failed"


def backup_status(hass):
    """Automatic backup results from the core backup manager (no I/O)."""
    if "backup" not in hass.config.components:
        return {"available": False, "last_completed": None, "last_attempted": None, "last_attempt_failed": False}
    try:
        from homeassistant.components.backup import async_get_manager  # noqa: PLC0415

        manager = async_get_manager(hass)
        data = manager.config.data
    except Exception:  # noqa: BLE001 - backup integration not ready or changed
        return {"available": False, "last_completed": None, "last_attempted": None, "last_attempt_failed": False}
    completed = getattr(data, "last_completed_automatic_backup", None)
    attempted = getattr(data, "last_attempted_automatic_backup", None)
    # An automatic backup marks its attempt when it starts and its completion
    # when it ends; while it runs the attempt is newer than the completion
    # without having failed. Only a finished attempt counts as failed.
    failed = (isinstance(attempted, datetime) and (not isinstance(completed, datetime) or attempted > completed)
              and not _creating_backup(manager))
    return {"available": True, "last_completed": _iso(completed), "last_attempted": _iso(attempted),
            "last_attempt_failed": failed}


def round_down(value, digits=0):
    """Rounded down, so a shown value never reaches a limit the measured one has not reached."""
    return math.floor(value * 10**digits + 1e-9) / 10**digits


def used_percent(current):
    """Used share of the filesystem total, one decimal (rounded down), or None without a sample.

    89.96% is 89.9, not 90.0: what is shown and what counts as a problem agree.
    """
    if not current or not current.get("total_bytes"):
        return None
    return round_down(current["used_bytes"] * 100 / current["total_bytes"], 1)


def critical_sources(status):
    """The IDs of the disks at the error level."""
    result = []
    for item in (status or {}).get("sources", []):
        percent = used_percent(item.get("current"))
        days = (item.get("forecast") or {}).get("full_in_days")
        if ((percent is not None and percent >= DISK_ERROR_PERCENT)
                or (isinstance(days, (int, float)) and days < FULL_ERROR_DAYS)):
            result.append((item.get("source") or {}).get("source_uuid"))
    return result


def problems(status, backup):
    """Machine-readable problem codes (error level only, same thresholds as the card)."""
    reasons = ["disk_critical"] if critical_sources(status) else []
    if backup and backup.get("last_attempt_failed"):
        reasons.append("backup_failed")
    return reasons
