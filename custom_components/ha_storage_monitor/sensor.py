"""Storage Monitor sensors: used share and optional forecast per filesystem,
Recorder database size and the last automatic backup.

Attributes hold codes, numbers and timestamps only: no paths or file names.
"""
from __future__ import annotations

from datetime import datetime

from homeassistant.components.sensor import SensorDeviceClass, SensorEntity, SensorStateClass
from homeassistant.const import PERCENTAGE, EntityCategory, UnitOfInformation, UnitOfTime
from homeassistant.helpers.update_coordinator import CoordinatorEntity
from homeassistant.util import slugify

from .const import CONF_NATIVE_FORECAST
from .entity import StorageEntity, device_info
from .health import used_percent
from .runtime import RuntimeUnavailable


async def async_setup_entry(hass, entry, async_add_entities):
    coordinator = entry.runtime_data
    entities = [StorageUsedSensor(coordinator, binding) for binding in coordinator.engine.bindings]
    entities += [StorageDatabaseSensor(coordinator), StorageLastBackupSensor(coordinator)]
    if entry.options.get(CONF_NATIVE_FORECAST, entry.data.get(CONF_NATIVE_FORECAST, False)):
        entities += [StorageForecastSensor(coordinator, binding) for binding in coordinator.engine.bindings]
    async_add_entities(entities)


class _SourceSensor(CoordinatorEntity, SensorEntity):
    """One bound filesystem. unique_id and entity_id keep the 5.3 per-source form."""

    _attr_has_entity_name = True
    _key = ""

    def __init__(self, coordinator, binding):
        super().__init__(coordinator)
        self._source_uuid = binding["source_uuid"]
        self._attr_unique_id = f"{self._source_uuid}_{self._key}"
        self._attr_translation_key = self._key
        self._attr_translation_placeholders = {"filesystem": binding.get("label", binding["mountpoint"])}
        # Same entity ID in every language, e.g. sensor.storage_monitor_config_full_in_days.
        mount = slugify(binding["mountpoint"]) or "root"
        self.entity_id = f"sensor.storage_monitor_{mount}_{self._key}"
        self._attr_device_info = device_info(coordinator)

    def _item(self):
        try:
            return next(item for item in self.coordinator.engine.status()["sources"]
                        if item["source"]["source_uuid"] == self._source_uuid)
        except (RuntimeUnavailable, StopIteration):
            return None

    @property
    def available(self):
        item = self._item()
        return super().available and self.coordinator.active and bool(item and item["current"])


class StorageUsedSensor(_SourceSensor):
    _key = "used_percent"
    _attr_native_unit_of_measurement = PERCENTAGE
    _attr_state_class = SensorStateClass.MEASUREMENT
    _attr_suggested_display_precision = 0

    @property
    def native_value(self):
        item = self._item()
        return used_percent(item["current"]) if item else None

    @property
    def extra_state_attributes(self):
        item = self._item()
        current = item["current"] if item else None
        return {"measured_at": current["measured_at"] if current else None}


class StorageForecastSensor(_SourceSensor):
    _key = "full_in_days"
    _attr_device_class = SensorDeviceClass.DURATION
    _attr_native_unit_of_measurement = UnitOfTime.DAYS
    _attr_state_class = SensorStateClass.MEASUREMENT

    @property
    def native_value(self):
        item = self._item()
        return item["forecast"]["full_in_days"] if item else None

    @property
    def extra_state_attributes(self):
        item = self._item()
        if item is None:
            return {"quality": "unknown", "reason": "source_unavailable"}
        result = item["forecast"]
        return {key: result[key] for key in
                ("quality", "reason", "sample_count", "method", "measured_at")}


class StorageDatabaseSensor(StorageEntity, SensorEntity):
    """Recorder database size, the same estimate as HA's System information."""

    _attr_device_class = SensorDeviceClass.DATA_SIZE
    _attr_native_unit_of_measurement = UnitOfInformation.BYTES
    _attr_suggested_unit_of_measurement = UnitOfInformation.MEBIBYTES
    _attr_suggested_display_precision = 1
    _attr_state_class = SensorStateClass.MEASUREMENT
    _attr_entity_category = EntityCategory.DIAGNOSTIC

    def __init__(self, coordinator):
        super().__init__(coordinator, "database_size", "sensor")

    @property
    def native_value(self):
        return self.coordinator.database.get("bytes")

    @property
    def extra_state_attributes(self):
        database = self.coordinator.database
        return {"engine": database.get("engine"), "reason": database.get("reason"),
                "measured_at": database.get("measured_at")}


class StorageLastBackupSensor(StorageEntity, SensorEntity):
    """Last successful automatic backup from Home Assistant's backup manager."""

    _attr_device_class = SensorDeviceClass.TIMESTAMP

    def __init__(self, coordinator):
        super().__init__(coordinator, "last_backup", "sensor")

    @property
    def available(self):
        return super().available and self.coordinator.backup.get("available") is True

    @property
    def native_value(self):
        value = self.coordinator.backup.get("last_completed")
        return datetime.fromisoformat(value) if value else None

    @property
    def extra_state_attributes(self):
        backup = self.coordinator.backup
        return {"last_attempted": backup.get("last_attempted"),
                "last_attempt_failed": backup.get("last_attempt_failed") is True}
