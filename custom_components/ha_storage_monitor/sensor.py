"""Storage Monitor sensors: used share and optional forecast per filesystem,
Recorder database size and the last automatic backup.

Attributes hold codes, numbers and timestamps only: no paths or file names.
"""
from __future__ import annotations

from datetime import datetime

from homeassistant.components.sensor import RestoreSensor, SensorDeviceClass, SensorEntity, SensorStateClass
from homeassistant.const import PERCENTAGE, EntityCategory, UnitOfInformation, UnitOfTime
from homeassistant.helpers.update_coordinator import CoordinatorEntity
from homeassistant.util import slugify

from .const import CONF_NATIVE_FORECAST
from .entity import StorageEntity, device_info
from .health import round_down, used_percent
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
    _attr_suggested_display_precision = 1

    @property
    def native_value(self):
        item = self._item()
        return used_percent(item["current"]) if item else None

    @property
    def extra_state_attributes(self):
        item = self._item()
        current = item["current"] if item else None
        # The card of a household member finds the disk it is set to by this id.
        return {"measured_at": current["measured_at"] if current else None, "source_uuid": self._source_uuid}


class StorageForecastSensor(_SourceSensor):
    _key = "full_in_days"
    _attr_suggested_display_precision = 1
    _attr_device_class = SensorDeviceClass.DURATION
    _attr_native_unit_of_measurement = UnitOfTime.DAYS
    _attr_state_class = SensorStateClass.MEASUREMENT

    @property
    def native_value(self):
        item = self._item()
        # Rounded down like the card and the notification: 29.97 days never reads 30.
        days = item["forecast"]["full_in_days"] if item else None
        return None if days is None else round_down(days, 1)

    @property
    def extra_state_attributes(self):
        item = self._item()
        if item is None:
            return {"quality": "unknown", "reason": "source_unavailable", "source_uuid": self._source_uuid}
        result = item["forecast"]
        attributes = {key: result[key] for key in
                      ("quality", "reason", "sample_count", "method", "measured_at")}
        # 5.4.6: while samples are still collected the card says since when and
        # when the first estimate can come (24 hours after this time).
        window = result.get("window") or {}
        attributes["collecting_since"] = window.get("start") if result.get("full_in_days") is None else None
        attributes["source_uuid"] = self._source_uuid
        return attributes


class StorageDatabaseSensor(StorageEntity, RestoreSensor):
    """Recorder database size, the same estimate as HA's System information.

    The Recorder starts after Home Assistant; until its first measurement the
    last known size is kept (reason recorder_starting), never "unknown".
    """

    _attr_device_class = SensorDeviceClass.DATA_SIZE
    _attr_native_unit_of_measurement = UnitOfInformation.BYTES
    _attr_suggested_unit_of_measurement = UnitOfInformation.MEBIBYTES
    _attr_suggested_display_precision = 1
    _attr_state_class = SensorStateClass.MEASUREMENT
    _attr_entity_category = EntityCategory.DIAGNOSTIC

    def __init__(self, coordinator):
        super().__init__(coordinator, "database_size", "sensor")
        self._restored = None

    async def async_added_to_hass(self):
        await super().async_added_to_hass()
        data = await self.async_get_last_sensor_data()
        last = await self.async_get_last_state()
        value = data.native_value if data else None
        if isinstance(value, (int, float)) and not isinstance(value, bool) and value > 0 and last is not None:
            measured = last.attributes.get("measured_at")
            engine = last.attributes.get("engine")
            self._restored = {"bytes": int(value), "engine": engine if isinstance(engine, str) else None,
                              "measured_at": measured if isinstance(measured, (int, float)) else None}

    def _value(self):
        database = self.coordinator.database
        if database.get("bytes") is None and database.get("reason") == "recorder_starting" and self._restored:
            return {**self._restored, "reason": "recorder_starting"}
        return database

    @property
    def native_value(self):
        return self._value().get("bytes")

    @property
    def extra_state_attributes(self):
        database = self._value()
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
