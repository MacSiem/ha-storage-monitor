"""Shared base for Storage Monitor entities on the single service device."""
from __future__ import annotations

from homeassistant.helpers.device_registry import DeviceEntryType, DeviceInfo
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN, NAME, VERSION
from .runtime import RuntimeUnavailable


def device_info(coordinator):
    return DeviceInfo(
        identifiers={(DOMAIN, coordinator.entry.entry_id)}, entry_type=DeviceEntryType.SERVICE,
        name=NAME, manufacturer="MacSiem", model=NAME, sw_version=VERSION)


class StorageEntity(CoordinatorEntity):
    """has_entity_name, translation_key and a language-independent entity ID.

    unique_id is {entry_id}_{key}; entity_id is <platform>.storage_monitor_<key>.
    """

    _attr_has_entity_name = True

    def __init__(self, coordinator, key, platform):
        super().__init__(coordinator)
        self._attr_translation_key = key
        self._attr_unique_id = f"{coordinator.entry.entry_id}_{key}"
        self.entity_id = f"{platform}.storage_monitor_{key}"
        self._attr_device_info = device_info(coordinator)

    def _status(self):
        try:
            return self.coordinator.engine.status()
        except RuntimeUnavailable:
            return None

    @property
    def available(self):
        return super().available and self.coordinator.active
