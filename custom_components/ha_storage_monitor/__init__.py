"""Storage Monitor: local measured history and conservative disk forecasts."""
from __future__ import annotations

from contextlib import suppress
import logging

from homeassistant.config_entries import SIGNAL_CONFIG_ENTRY_CHANGED
from homeassistant.const import Platform
from homeassistant.core import SupportsResponse, callback
import voluptuous as vol

from homeassistant.exceptions import (ConfigEntryError, ConfigEntryNotReady, HomeAssistantError,
                                    ServiceValidationError, Unauthorized, UnknownUser)
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import issue_registry as ir
from homeassistant.helpers.dispatcher import async_dispatcher_connect

from . import frontend, websocket_api
from .const import DOMAIN, SERVICE_REFRESH, SERVICE_TEST_NOTIFICATION
from .coordinator import StorageCoordinator
from .health import used_percent
from .issues import ISSUE_DATABASE, ISSUE_HISTORY, report_history_unavailable
from .notifications import async_forget, async_send_test, async_withdraw
from .persistence import NewerStoreError, PersistenceError, remove_set_aside
from .runtime import RuntimeUnavailable

_LOGGER = logging.getLogger(__name__)
CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)
PLATFORMS = [Platform.BINARY_SENSOR, Platform.BUTTON, Platform.SENSOR]
# Repairs of 5.3-5.4.4. The card source is now settled automatically, so these
# are removed on start-up after an update instead of staying in Repairs.
_RETIRED_ISSUES = ("legacy_card_resource", "manual_card_resource")


def _delete_retired_issues(hass):
    for issue_id in _RETIRED_ISSUES:
        ir.async_delete_issue(hass, DOMAIN, issue_id)


def _withdraw(hass):
    """Disabled or removed: take back the notifications and Repairs of this entry."""
    async_withdraw(hass)
    for issue_id in (ISSUE_HISTORY, ISSUE_DATABASE):
        ir.async_delete_issue(hass, DOMAIN, issue_id)


async def _require_admin(hass, call):
    """Same check as HA's admin-service helper.

    Home Assistant 2025.2 (the minimum version) has no ``supports_response`` in
    ``async_register_admin_service``, so these actions check the user here.
    Automations and scripts run without a user and are allowed.
    """
    if not call.context.user_id:
        return
    user = await hass.auth.async_get_user(call.context.user_id)
    if user is None:
        raise UnknownUser(context=call.context)
    if not user.is_admin:
        raise Unauthorized(context=call.context)


async def async_setup(hass, config):
    _delete_retired_issues(hass)
    # Like the actions, the API exists with or without a loaded entry and says
    # itself that Storage Monitor is not loaded.
    websocket_api.async_register(hass)
    await frontend.async_serve_assets(hass)

    @callback
    def _entry_changed(_change, entry):
        # Also for an entry that never loaded: then no unload step runs.
        if entry.domain == DOMAIN and entry.disabled_by is not None:
            _withdraw(hass)

    async_dispatcher_connect(hass, SIGNAL_CONFIG_ENTRY_CHANGED, _entry_changed)

    async def refresh(call):
        await _require_admin(hass, call)
        return await _async_refresh_service(hass, call)

    hass.services.async_register(DOMAIN, SERVICE_REFRESH, refresh, schema=vol.Schema({}),
                                 supports_response=SupportsResponse.OPTIONAL)

    async def send_test(call):
        await _require_admin(hass, call)
        return await _async_test_service(hass, call)

    hass.services.async_register(DOMAIN, SERVICE_TEST_NOTIFICATION, send_test, schema=vol.Schema({}),
                                 supports_response=SupportsResponse.OPTIONAL)
    return True


async def _async_test_service(hass, call):
    """Administrator test: the HA notification and every chosen notify service."""
    coordinators = [item for item in hass.data.get(DOMAIN, {}).values() if item.active]
    if not coordinators:
        raise ServiceValidationError("Storage Monitor is not loaded", translation_domain=DOMAIN,
                                     translation_key="not_loaded")
    result = await async_send_test(hass, coordinators[0].notifier.config)
    return result if call.return_response else None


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
    receipt, forwarded = None, False
    try:
        await coordinator.async_start()
        hass.data.setdefault(DOMAIN, {})[entry.entry_id] = coordinator
        forwarded = True
        await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
        receipt = await frontend.async_register(hass, entry)
    except BaseException as err:
        hass.data.get(DOMAIN, {}).pop(entry.entry_id, None)
        await coordinator.async_stop()
        # Also after a half-done forward; ValueError: that platform never got this entry.
        for platform in PLATFORMS if forwarded else ():
            with suppress(ValueError):
                await hass.config_entries.async_forward_entry_unload(entry, platform)
        if receipt:
            await frontend.async_unregister(hass, receipt)
        if isinstance(err, RuntimeUnavailable) and str(err) == "future_clock":
            # Often a device without a clock battery before it gets the time.
            raise ConfigEntryNotReady("The clock is behind the last saved measurement",
                                      translation_domain=DOMAIN, translation_key="clock_behind") from err
        if isinstance(err, (RuntimeUnavailable, PersistenceError)):
            # Cause and what to do in Settings -> System -> Repairs; the file stays untouched.
            report_history_unavailable(hass, entry.entry_id, newer=isinstance(err, NewerStoreError))
            raise ConfigEntryError("Stored history is unavailable", translation_domain=DOMAIN,
                                   translation_key="history_unavailable") from err
        raise
    coordinator.frontend_receipt = receipt
    entry.async_on_unload(entry.add_update_listener(_async_options_updated))
    return True


async def _async_options_updated(hass, entry):
    if entry.runtime_data.applied_options == {**entry.data, **entry.options}:
        return  # our own note of a device number; this run already works with it
    await hass.config_entries.async_reload(entry.entry_id)


async def async_unload_entry(hass, entry):
    coordinator = entry.runtime_data
    if not await hass.config_entries.async_unload_platforms(entry, PLATFORMS):
        return False
    # Invalidate API identity before waiting for a possibly already sent save.
    hass.data.get(DOMAIN, {}).pop(entry.entry_id, None)
    await coordinator.async_stop()
    await frontend.async_unregister(hass, coordinator.frontend_receipt)
    if entry.disabled_by is not None:
        # Disabled: hand the card back to the Dashboard download (if any), as on removal.
        await _async_hand_back_card(hass)
    return True


async def async_remove_entry(hass, entry):
    # Keep the measured Store as a recovery source. Removing/re-adding an entry
    # must never silently erase history, including a corrupt original file.
    _delete_retired_issues(hass)
    # Notifications and Repairs belong to this entry; a new entry starts afresh.
    from homeassistant.helpers.storage import Store  # noqa: PLC0415

    _withdraw(hass)
    async_forget(hass)
    try:
        memory = Store(hass, 1, f"{DOMAIN}.{entry.entry_id}.notifications")
        await memory.async_remove()
        await hass.async_add_executor_job(remove_set_aside, memory.path)
    except Exception:  # noqa: BLE001 - removal must not fail on a small memory file
        _LOGGER.debug("Notification memory could not be removed", exc_info=True)
    await _async_hand_back_card(hass)
    return None


async def _async_hand_back_card(hass):
    try:
        # With the Dashboard download on disk its resource takes over in place;
        # otherwise the integration's resource goes, since its path is gone after a restart.
        await frontend.async_remove_card_resources(hass)
    except Exception:  # noqa: BLE001 - removal must not fail on a resource error
        _LOGGER.warning("Storage Monitor resource could not be handed back", exc_info=True)
