"""Diagnostics for Storage Monitor: counts, codes and option flags only.

No mount points, labels, device names, database URLs, file names or backup
names leave Home Assistant through this file.
"""
from __future__ import annotations

from collections import Counter

from .const import CONF_NATIVE_FORECAST, CONF_SHOW_PANEL, VERSION
from .runtime import RuntimeUnavailable


async def async_get_config_entry_diagnostics(hass, entry):
    coordinator = entry.runtime_data
    options = {**entry.data, **entry.options}
    try:
        sources = coordinator.engine.status()["sources"]
        runtime = "active"
    except RuntimeUnavailable as err:
        sources, runtime = [], str(err)
    database, backup = coordinator.database, coordinator.backup
    return {
        "version": VERSION,
        "runtime": runtime,
        "options": {"show_panel": bool(options.get(CONF_SHOW_PANEL, True)),
                    "native_forecast": bool(options.get(CONF_NATIVE_FORECAST, False))},
        "sources": {
            "bound": len(coordinator.engine.bindings),
            "with_current_sample": sum(1 for item in sources if item["current"]),
            "errors": dict(Counter(item["error"] for item in sources if item["error"])),
            "forecast_quality": dict(Counter(item["forecast"]["quality"] for item in sources)),
        },
        "database": {"engine": database.get("engine"), "measured": database.get("bytes") is not None,
                     "reason": database.get("reason")},
        "backup": {"available": backup.get("available") is True,
                   "has_completed": backup.get("last_completed") is not None,
                   "last_attempt_failed": backup.get("last_attempt_failed") is True},
        "notifications": {"events": coordinator.notifier.config["events"],
                          "full_soon_days": coordinator.notifier.config["full_soon_days"],
                          "notify_services": len(coordinator.notifier.config["notify_services"]),
                          "active": sorted(coordinator.notifier.active)},
        "last_update_success": coordinator.last_update_success,
    }
