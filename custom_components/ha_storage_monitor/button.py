"""Refresh now: forwards to the administrator-only ha_storage_monitor.refresh action."""
from __future__ import annotations

from homeassistant.components.button import ButtonEntity
from homeassistant.const import EntityCategory

from .const import DOMAIN, SERVICE_REFRESH
from .entity import StorageEntity


async def async_setup_entry(hass, entry, async_add_entities):
    async_add_entities([StorageRefreshButton(entry.runtime_data)])


class StorageRefreshButton(StorageEntity, ButtonEntity):
    _attr_entity_category = EntityCategory.DIAGNOSTIC

    def __init__(self, coordinator):
        super().__init__(coordinator, "refresh", "button")

    async def async_press(self):
        # The press context carries the user who pressed: the action itself
        # rejects anyone who is not an administrator.
        await self.hass.services.async_call(DOMAIN, SERVICE_REFRESH, {}, blocking=True, context=self._context)
