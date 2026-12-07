"""Storage Monitor: local measured history and conservative disk forecasts."""
from __future__ import annotations

import logging

from homeassistant.const import Platform
from homeassistant.core import SupportsResponse
from homeassistant.exceptions import ConfigEntryError, HomeAssistantError, ServiceValidationError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import issue_registry as ir
from homeassistant.helpers.service import async_register_admin_service

from . import frontend, websocket_api
from .const import CARD_URL, DOMAIN, SERVICE_REFRESH
from .coordinator import StorageCoordinator
from .health import used_percent
from .persistence import PersistenceError
from .runtime import RuntimeUnavailable

_LOGGER = logging.getLogger(__name__)
CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)
PLATFORMS = [Platform.BINARY_SENSOR, Platform.BUTTON, Platform.SENSOR]


async def async_setup(hass, config):
    async def refresh(call):
        return await _async_refresh_service(hass, call)

    async_register_admin_service(hass, DOMAIN, SERVICE_REFRESH, refresh,
                                 supports_response=SupportsResponse.OPTIONAL)
    return True


async def _async_refresh_service(hass, call):
    """Administrator refresh. Filesystems keep the 30 minute sample interval:
    a source sampled less than 30 minutes ago is not sampled again."""
    coordinators = [item for item in hass.data.get(DOMAIN, {}).values() if item.active]
    if not coordinators:
        raise ServiceValidationError("Storage Monitor is not loaded", translation_domain=DOMAIN,
                                     translation_key="not_loaded")
    result = []
    for coordinator in coordinators:
        try:
            await coordinator.async_refresh_now()
            status = coordinator.engine.status()
        except RuntimeUnavailable as err:
            raise HomeAssistantError("Storage history is unavailable", translation_domain=DOMAIN,
                                     translation_key="refresh_failed") from err
        database, backup = coordinator.database, coordinator.backup
        # Codes, numbers and timestamps only: no labels, paths or file names.
        result.append({
            "entry_id": coordinator.entry.entry_id,
            "sources": [{"source_uuid": item["source"]["source_uuid"],
                         "used_percent": used_percent(item["current"]),
                         "measured_at": item["current"]["measured_at"] if item["current"] else None,
                         "full_in_days": item["forecast"]["full_in_days"],
                         "quality": item["forecast"]["quality"], "error": item["error"]}
                        for item in status["sources"]],
            "database": {"bytes": database.get("bytes"), "engine": database.get("engine"),
                         "reason": database.get("reason")},
            "backup": {"last_completed": backup.get("last_completed"),
                       "last_attempt_failed": backup.get("last_attempt_failed") is True},
        })
    return {"entries": result} if call.return_response else None


async def async_setup_entry(hass, entry):
    coordinator = StorageCoordinator(hass, entry)
    entry.runtime_data = coordinator
    receipt = None
    forwarded = False
    try:
        await coordinator.async_start()
        if not hass.data.get(f"{DOMAIN}_ws_registered"):
            websocket_api.async_register(hass)
            hass.data[f"{DOMAIN}_ws_registered"] = True
        hass.data.setdefault(DOMAIN, {})[entry.entry_id] = coordinator
        await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
        forwarded = True
        receipt = await frontend.async_register(hass, entry)
    except BaseException as err:
        hass.data.get(DOMAIN, {}).pop(entry.entry_id, None)
        await coordinator.async_stop()
        if forwarded:
            await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
        if receipt:
            await frontend.async_unregister(hass, receipt)
        if isinstance(err, (RuntimeUnavailable, PersistenceError)):
            raise ConfigEntryError("Stored history is unavailable; preserve it and restore a verified backup") from err
        raise
    coordinator.frontend_receipt = receipt
    if receipt["result"] == "migration_required":
        ir.async_create_issue(hass, DOMAIN, "legacy_card_resource", is_fixable=True,
                              severity=ir.IssueSeverity.WARNING,
                              translation_key="legacy_card_resource")
    else:
        ir.async_delete_issue(hass, DOMAIN, "legacy_card_resource")
    if receipt["result"] == "manual_required":
        # YAML-managed resources: the card is not loaded until the administrator
        # adds it, so say so instead of failing silently.
        ir.async_create_issue(hass, DOMAIN, "manual_card_resource", is_fixable=False,
                              severity=ir.IssueSeverity.WARNING,
                              translation_key="manual_card_resource",
                              translation_placeholders={"url": CARD_URL})
    else:
        ir.async_delete_issue(hass, DOMAIN, "manual_card_resource")
    entry.async_on_unload(entry.add_update_listener(_async_options_updated))
    return True


async def _async_options_updated(hass, entry):
    await hass.config_entries.async_reload(entry.entry_id)


async def async_unload_entry(hass, entry):
    coordinator = entry.runtime_data
    if not await hass.config_entries.async_unload_platforms(entry, PLATFORMS):
        return False
    # Invalidate API identity before waiting for a possibly already sent save.
    hass.data.get(DOMAIN, {}).pop(entry.entry_id, None)
    await coordinator.async_stop()
    await frontend.async_unregister(hass, coordinator.frontend_receipt)
    return True


async def async_remove_entry(hass, entry):
    # Keep the measured Store as a recovery source. Removing/re-adding an entry
    # must never silently erase history, including a corrupt original file.
    ir.async_delete_issue(hass, DOMAIN, "legacy_card_resource")
    ir.async_delete_issue(hass, DOMAIN, "manual_card_resource")
    try:
        # Its static path is gone after the next restart, so a resource on it
        # (for example the one the repair switched) would only show an error.
        await frontend.async_remove_card_resources(hass)
    except Exception:  # noqa: BLE001 - removal must not fail on a resource error
        _LOGGER.warning("Storage Monitor resource could not be removed with the integration", exc_info=True)
    return None
