"""One problem sensor: a critically full filesystem or a failed automatic backup."""
from __future__ import annotations

from homeassistant.components.binary_sensor import BinarySensorDeviceClass, BinarySensorEntity

from .entity import StorageEntity
from .health import critical_sources, problems


async def async_setup_entry(hass, entry, async_add_entities):
    async_add_entities([StorageProblemSensor(entry.runtime_data)])


class StorageProblemSensor(StorageEntity, BinarySensorEntity):
    """On at the card's error level: used >= 90 %, full in < 30 days, or backup failed."""

    _attr_device_class = BinarySensorDeviceClass.PROBLEM

    def __init__(self, coordinator):
        super().__init__(coordinator, "problem", "binary_sensor")

    def _reasons(self):
        return problems(self._status(), self.coordinator.backup)

    @property
    def is_on(self):
        return bool(self._reasons())

    @property
    def extra_state_attributes(self):
        # A card set to one disk marks only that disk.
        return {"reasons": self._reasons(), "disk_critical_sources": critical_sources(self._status())}
