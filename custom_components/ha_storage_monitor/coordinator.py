"""HA scheduling and executor glue for the tested Storage engine."""
from __future__ import annotations

import asyncio
from datetime import timedelta
import inspect
import logging

from homeassistant.const import EVENT_HOMEASSISTANT_STOP
from homeassistant.core import CoreState, callback
from homeassistant.helpers.event import async_track_time_interval
from homeassistant.helpers.storage import Store
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed

from .const import CONF_BINDINGS, DOMAIN
from .disk_reads import async_read
from .filesystem import sample_source
from .health import async_measure_database, backup_status
from .issues import DatabaseIssue, clear_history_unavailable, report_history_not_saved, report_history_unavailable
from .notifications import ProblemNotifier
from .persistence import VerifiedStore
from .runtime import RuntimeUnavailable, StorageRuntime

_LOGGER = logging.getLogger(__name__)


def _store(hass, key):
    options = {"private": True, "atomic_writes": True}
    # Newer Home Assistant versions serialize in the event loop unless told otherwise; 2025.2 never does.
    if "serialize_in_event_loop" in inspect.signature(Store.__init__).parameters:
        options["serialize_in_event_loop"] = False
    return Store(hass, 1, key, **options)


def _with_devices(bindings, measured):
    """The saved bindings with the device numbers, sizes and IDs that were measured."""
    return [dict(measured.get(binding["source_uuid"], binding)) for binding in bindings]


class StorageCoordinator(DataUpdateCoordinator):
    """Explicit timer samples even when the optional native entity is disabled."""

    def __init__(self, hass, entry):
        super().__init__(hass, _LOGGER, name=DOMAIN, config_entry=entry)
        self.entry = entry
        self._store = _store(hass, f"{DOMAIN}.{entry.entry_id}")
        self._verified = VerifiedStore(self._store.path, self._store.key,
                                       self._async_save, hass.async_add_executor_job)
        bindings = entry.options.get(CONF_BINDINGS, entry.data.get(CONF_BINDINGS, []))
        self.engine = StorageRuntime(bindings, self._async_sample, self._verified.save,
                                     executor=hass.async_add_executor_job)
        # The options this run works with; a change of anything else in them needs a reload.
        self.applied_options = {**entry.data, **entry.options}
        self._cancel_timer = None
        self._cancel_stop = None
        self._cancel_backup = None
        self._cancel_listener = None
        self._database_task = None
        self.active = False
        self._stopped = asyncio.Event()
        # 5.4.6: problem notifications (own small Store) and the database Repair.
        self.notifier = ProblemNotifier(
            hass, _store(hass, f"{DOMAIN}.{entry.entry_id}.notifications"),
            {**entry.data, **entry.options})
        self.database_issue = DatabaseIssue(hass)
        # Recorder size and backup results; refreshed with every sample tick.
        self.database = {"bytes": None, "engine": None, "reason": "not_measured", "measured_at": None}
        self.backup = {"available": False, "last_completed": None, "last_attempted": None, "last_attempt_failed": False}

    async def _async_sample(self, binding):
        return await async_read(self.hass, binding["mountpoint"], sample_source,
                                {**binding, "config_dir": self.hass.config.config_dir}, stopped=self._stopped)

    async def _async_save(self, payload):
        # Config entries also set up during boot, before HA reaches running.
        # Only shutdown states forbid persistence; first boot must save its sample.
        if self.hass.state in (CoreState.stopping, CoreState.final_write, CoreState.stopped):
            raise RuntimeUnavailable("home_assistant_stopping")
        await self._store.async_save(payload)

    async def async_start(self):
        payload, exists = await self._verified.load()
        await self.engine.start(payload, file_exists=exists)
        await self.notifier.async_load()
        self.active = True
        await self.async_refresh()
        # A source can be unavailable; the UI should explain it. A failed
        # history write must stop setup instead of starting an automatic retry.
        self.engine.status()
        self._cancel_timer = async_track_time_interval(
            self.hass, self._async_tick, timedelta(minutes=30))
        self._cancel_stop = self.hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STOP, self._async_hass_stop)
        self._subscribe_backup_events()
        self._cancel_listener = self.async_add_listener(self._async_on_update)
        self._async_on_update()
        if self.database["reason"] == "recorder_starting":
            self._database_task = self.entry.async_create_background_task(
                self.hass, self._async_measure_when_recorder_ready(), f"{DOMAIN} database size")

    @callback
    def _async_on_update(self):
        """After every result: settle the database Repair and check the notifications."""
        if not self.active:
            return
        self.database_issue.update(self.database)
        self.notifier.schedule(self._notification_source)

    def _notification_source(self):
        try:
            status = self.engine.status() if self.active else None
        except RuntimeUnavailable:
            status = None
        return status, self.backup, {}

    def _subscribe_backup_events(self):
        """Backup results change at the end of a backup, not on the sample tick."""
        if "backup" not in self.hass.config.components:
            return
        try:
            from homeassistant.components.backup import async_get_manager  # noqa: PLC0415

            subscribe = async_get_manager(self.hass).async_subscribe_events
        except Exception:  # noqa: BLE001 - optional dependency
            return

        def _on_event(_event):
            if not self.active:
                return
            backup = backup_status(self.hass)
            if backup != self.backup:
                self.backup = backup
                self.async_update_listeners()

        self._cancel_backup = subscribe(_on_event)

    async def _async_measure_when_recorder_ready(self):
        from homeassistant.helpers.recorder import get_instance  # noqa: PLC0415

        try:
            await get_instance(self.hass).async_db_ready
        except Exception:  # noqa: BLE001 - the next tick reports the reason
            return
        if self.active:
            self.database = await async_measure_database(self.hass)
            self.async_update_listeners()

    async def async_refresh_now(self):
        """Service/button refresh: same throttled sampling as the 30 minute tick."""
        if not self.active:
            raise RuntimeUnavailable("integration_unloaded")
        await self.async_refresh()
        if not self.last_update_success:
            raise RuntimeUnavailable("refresh_failed")

    async def _async_hass_stop(self, _event):
        # The event bus removes a once-listener before invoking it.
        self._cancel_stop = None
        await self.async_stop()

    async def _async_tick(self, _now):
        if self.active:
            await self.async_refresh()

    async def _async_update_data(self):
        try:
            await self.engine.refresh()
            self._save_devices()
            status = self.engine.status()
        except RuntimeUnavailable as err:
            if str(err) == "storage_error":
                report_history_unavailable(self.hass, self.entry.entry_id)
            raise UpdateFailed(str(err)) from err
        if not self.engine.unsaved:
            # The history is readable and saved: an earlier Repair is settled.
            clear_history_unavailable(self.hass)
        elif not self.hass.is_stopping:
            report_history_not_saved(self.hass, self.entry.entry_id)
        self.database = await async_measure_database(self.hass)
        self.backup = backup_status(self.hass)
        return status

    @callback
    def _save_devices(self):
        """A disk is back under another device number: keep it for the next start. No reload."""
        if not self.active or not self.engine.bindings_changed:
            return
        self.engine.bindings_changed = False
        measured = {binding["source_uuid"]: binding for binding in self.engine.bindings}
        self.applied_options[CONF_BINDINGS] = _with_devices(self.applied_options.get(CONF_BINDINGS, []), measured)
        place = "options" if CONF_BINDINGS in self.entry.options else "data"
        saved = getattr(self.entry, place)
        self.hass.config_entries.async_update_entry(self.entry, **{
            place: {**saved, CONF_BINDINGS: _with_devices(saved.get(CONF_BINDINGS, []), measured)}})

    async def async_stop(self):
        self.active = False
        # Nothing measures the database any more, so its Repair would never go.
        self.database_issue.clear()
        if self._cancel_timer:
            self._cancel_timer()
            self._cancel_timer = None
        if self._cancel_stop:
            self._cancel_stop()
            self._cancel_stop = None
        if self._cancel_backup:
            self._cancel_backup()
            self._cancel_backup = None
        if self._cancel_listener:
            self._cancel_listener()
            self._cancel_listener = None
        # Home Assistant does not release these after a setup that raised (2025.2),
        # so this does it itself: the pending database task and the coordinator.
        if self._database_task:
            self._database_task.cancel()
            self._database_task = None
        await self.async_shutdown()
        await self.notifier.async_stop()
        # A disk that does not answer must not hold up the unload. The engine is
        # inactive before its waiting read ends, so nothing is recorded as a failure.
        stopping = asyncio.ensure_future(self.engine.stop())
        await asyncio.sleep(0)
        self._stopped.set()
        await stopping
