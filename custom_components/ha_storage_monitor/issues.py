"""Repairs only where the administrator has to act (5.4.6).

A notification is enough for a full disk or a failed backup. A Repair is kept
for problems that do not go away by themselves: the saved history cannot be
read or saved, or the Recorder database size cannot be measured at all. Each
Repair says the cause and what to do, in the translations' issues section.
"""
from __future__ import annotations

from .const import DOMAIN

ISSUE_HISTORY = "stored_history_unavailable"
ISSUE_DATABASE = "database_size_unmeasured"
# One Repair about the history file, with the text of its cause.
HISTORY_REASONS = (ISSUE_HISTORY, "stored_history_newer", "stored_history_not_saved")
# Reasons from health._unmeasured that need the administrator. recorder_starting
# and no_data pass by themselves; without the Recorder the card explains it.
DATABASE_REASONS = {"engine_unsupported": "database_engine_unsupported", "query_failed": "database_query_failed"}
# A single failed query can be a busy database: report it from the second one on.
QUERY_FAILURES_BEFORE_REPAIR = 2
# After a reload a Repair of the previous run can still be listed: the first
# result always settles it.
_UNSET = "unset"


def _ir():
    from homeassistant.helpers import issue_registry as ir  # noqa: PLC0415

    return ir


def store_file(entry_id):
    return f".storage/{DOMAIN}.{entry_id}"


def _report_history(hass, entry_id, translation_key, severity="ERROR"):
    ir = _ir()
    ir.async_create_issue(hass, DOMAIN, ISSUE_HISTORY, is_fixable=False, is_persistent=False,
                          severity=getattr(ir.IssueSeverity, severity), translation_key=translation_key,
                          translation_placeholders={"file": store_file(entry_id)})


def report_history_unavailable(hass, entry_id, *, newer=False):
    _report_history(hass, entry_id, "stored_history_newer" if newer else ISSUE_HISTORY)


def report_history_not_saved(hass, entry_id):
    """Measuring goes on in memory; the same Repair entry with its own cause and advice."""
    _report_history(hass, entry_id, "stored_history_not_saved", "WARNING")


def clear_history_unavailable(hass):
    _ir().async_delete_issue(hass, DOMAIN, ISSUE_HISTORY)


class DatabaseIssue:
    """Creates or removes the database Repair after every measurement."""

    def __init__(self, hass):
        self.hass = hass
        self._failures = 0
        self._shown = _UNSET

    def update(self, database):
        reason = (database or {}).get("reason")
        if (database or {}).get("bytes") is not None:
            reason = None
        self._failures = self._failures + 1 if reason == "query_failed" else 0
        wanted = DATABASE_REASONS.get(reason)
        if reason == "query_failed" and self._failures < QUERY_FAILURES_BEFORE_REPAIR:
            # Not yet a Repair, but an earlier one for the same reason stays.
            wanted = self._shown if self._shown == DATABASE_REASONS["query_failed"] else None
        if reason in ("recorder_starting", "not_measured") or (reason == "query_failed" and wanted is None
                                                               and self._shown == _UNSET):
            return  # unknown for a moment: keep what is shown
        if wanted == self._shown:
            return
        ir = _ir()
        if wanted is None:
            ir.async_delete_issue(self.hass, DOMAIN, ISSUE_DATABASE)
        else:
            ir.async_create_issue(self.hass, DOMAIN, ISSUE_DATABASE, is_fixable=False, is_persistent=False,
                                  severity=ir.IssueSeverity.WARNING, translation_key=wanted,
                                  translation_placeholders={"engine": str((database or {}).get("engine") or "?")})
        self._shown = wanted

    def clear(self):
        if self._shown is not None:
            _ir().async_delete_issue(self.hass, DOMAIN, ISSUE_DATABASE)
        self._shown = None
