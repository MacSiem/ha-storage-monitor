"""Explicit local filesystem selection and optional native forecast exposure."""
from __future__ import annotations

import logging

import voluptuous as vol

from homeassistant.config_entries import ConfigFlow, OptionsFlow
from homeassistant.core import callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.selector import (
    NumberSelector, NumberSelectorConfig, NumberSelectorMode, SelectOptionDict, SelectSelector, SelectSelectorConfig)

from .bindings import MAX_UNSELECTED, NothingSelected, confirm_bindings, unselected_bindings
from .const import CONF_BINDINGS, CONF_NATIVE_FORECAST, CONF_SHOW_PANEL, CONF_UNSELECTED, DOMAIN, NAME
from .disk_reads import async_read
from .filesystem import SourceUnavailable, config_mountpoint, enumerate_sources
from .notifications import (
    CONF_EVENT, CONF_FULL_SOON_DAYS, CONF_NOTIFY_SERVICES, EVENTS, MAX_FULL_SOON_DAYS, MIN_FULL_SOON_DAYS,
    async_send_test, language, notification_config)

_LOGGER = logging.getLogger(__name__)

CONF_SEND_TEST = "send_test_notification"
_NOT_NOW = {"en": "not available now", "pl": "niedostępny teraz"}
# notify.send_message needs a notify entity; persistent_notification is sent anyway.
_NOT_A_PHONE = {"send_message", "persistent_notification"}


def notify_services(hass, saved=()):
    """notify.<name> services an administrator can choose, plus saved ones that are gone now."""
    try:
        available = set(hass.services.async_services().get("notify", {}))
    except Exception:  # noqa: BLE001 - notify not loaded
        available = set()
    return sorted((available - _NOT_A_PHONE) | set(saved))


def notification_options(user_input, previous):
    """Notification settings from the options form; services not offered keep their saved value."""
    config = notification_config(previous)
    result = {CONF_EVENT[event]: bool(user_input.get(CONF_EVENT[event], config["events"][event])) for event in EVENTS}
    days = user_input.get(CONF_FULL_SOON_DAYS, config["full_soon_days"])
    result[CONF_FULL_SOON_DAYS] = int(days) if isinstance(days, (int, float)) and not isinstance(days, bool) else config["full_soon_days"]
    services = user_input.get(CONF_NOTIFY_SERVICES, config["notify_services"])
    result[CONF_NOTIFY_SERVICES] = services if isinstance(services, list) else []
    clean = notification_config(result)
    return {**result, CONF_FULL_SOON_DAYS: clean["full_soon_days"], CONF_NOTIFY_SERVICES: clean["notify_services"]}


def _default_mountpoints(available, config_dir):
    """Preselect the filesystem holding the HA configuration, so setup needs no input.

    Pure path comparison of enumerated mountpoints; no filesystem access.
    """
    if len(available) == 1:
        return list(available)
    holding = config_mountpoint(available, config_dir)
    return [holding] if holding else []


def _remembered(hass, entry, bindings, previous, unselected):
    """The unselected disks to keep; one that is dropped with its measurements or sensors is logged."""
    coordinator = getattr(entry, "runtime_data", None)
    in_use = None
    if coordinator is not None and coordinator.active:
        in_use = coordinator.engine.measured_sources() | {
            entity.unique_id.split("_", 1)[0]
            for entity in er.async_entries_for_config_entry(er.async_get(hass), entry.entry_id)}
    kept = unselected_bindings(bindings, previous, unselected, in_use)
    known = {binding["source_uuid"] for binding in (*bindings, *kept)}
    for binding in (*unselected, *previous):
        if binding["source_uuid"] not in known and (in_use is None or binding["source_uuid"] in in_use):
            _LOGGER.warning("Storage Monitor remembers at most %s unselected disks: %s is forgotten and would get new "
                            "sensors when it is selected again", MAX_UNSELECTED, binding["mountpoint"])
    return kept


async def _form(handler, step_id, user_input, previous, options):
    errors = {}
    try:
        inventory = await async_read(handler.hass, "enumerate", enumerate_sources)
    except SourceUnavailable:
        inventory = []
    if not inventory and not previous:
        return handler.async_abort(reason="no_readable_sources")
    if user_input is not None:
        unselected = options.get(CONF_UNSELECTED, [])
        try:
            bindings = confirm_bindings(inventory, user_input.get("mountpoints"), previous, unselected,
                                        handler.hass.config.config_dir)
        except NothingSelected:
            errors["base"] = "nothing_selected"
        except ValueError:
            errors["base"] = "source_changed"
        else:
            data = {CONF_BINDINGS: bindings,
                    CONF_NATIVE_FORECAST: user_input.get(CONF_NATIVE_FORECAST, False),
                    CONF_SHOW_PANEL: user_input.get(CONF_SHOW_PANEL, True)}
            if step_id == "init":
                data.update(notification_options(user_input, options))
                if remembered := _remembered(handler.hass, handler.config_entry, bindings, previous, unselected):
                    data[CONF_UNSELECTED] = remembered
                if user_input.get(CONF_SEND_TEST):
                    await async_send_test(handler.hass, notification_config(data))
            return handler.async_create_entry(title=NAME if step_id == "user" else "", data=data)
    available = [item["mountpoint"] for item in inventory]
    # A saved disk that is unplugged now stays selected; only unselecting removes it.
    selected = list(dict.fromkeys(b["mountpoint"] for b in previous))
    if not selected:
        selected = _default_mountpoints(available, handler.hass.config.config_dir)
    absent = [path for path in selected if path not in available]
    choices = [SelectOptionDict(value=path, label=path) for path in available]
    choices += [SelectOptionDict(value=path, label=f"{path} ({_NOT_NOW[language(handler.hass)]})") for path in absent]
    schema = {
        vol.Required("mountpoints", default=selected): SelectSelector(SelectSelectorConfig(
            options=choices, multiple=True, custom_value=False)),
        vol.Required(CONF_SHOW_PANEL, default=options.get(CONF_SHOW_PANEL, True)): bool,
        vol.Required(CONF_NATIVE_FORECAST, default=options.get(CONF_NATIVE_FORECAST, False)): bool,
    }
    if step_id == "init":
        # 5.4.6: notifications, administrator only (options need an administrator).
        config = notification_config(options)
        for event in EVENTS:
            schema[vol.Required(CONF_EVENT[event], default=config["events"][event])] = bool
        schema[vol.Required(CONF_FULL_SOON_DAYS, default=config["full_soon_days"])] = NumberSelector(
            NumberSelectorConfig(min=MIN_FULL_SOON_DAYS, max=MAX_FULL_SOON_DAYS, step=1,
                                 mode=NumberSelectorMode.BOX, unit_of_measurement="d"))
        choices = notify_services(handler.hass, config["notify_services"])
        if choices:
            schema[vol.Optional(CONF_NOTIFY_SERVICES, default=config["notify_services"])] = SelectSelector(
                SelectSelectorConfig(options=choices, multiple=True, custom_value=False))
        schema[vol.Optional(CONF_SEND_TEST, default=False)] = bool
    return handler.async_show_form(step_id=step_id, errors=errors, data_schema=vol.Schema(schema))


class StorageConfigFlow(ConfigFlow, domain=DOMAIN):
    """One integration; several explicitly confirmed readable filesystems."""
    VERSION = 1

    async def async_step_user(self, user_input=None):
        await self.async_set_unique_id(DOMAIN)
        self._abort_if_unique_id_configured()
        return await _form(self, "user", user_input, [], {})

    @staticmethod
    @callback
    def async_get_options_flow(config_entry):
        return StorageOptionsFlow()


class StorageOptionsFlow(OptionsFlow):
    async def async_step_init(self, user_input=None):
        options = {**self.config_entry.data, **self.config_entry.options}
        return await _form(self, "init", user_input, self._bindings(options), options)

    def _bindings(self, options):
        """The saved disks with the size last measured, which can be newer than the saved one."""
        coordinator = getattr(self.config_entry, "runtime_data", None)
        sizes = coordinator.engine.last_sizes() if coordinator is not None and coordinator.active else {}
        return [{**binding, "total_bytes": sizes[binding["source_uuid"]]} if binding["source_uuid"] in sizes else binding
                for binding in options.get(CONF_BINDINGS, [])]
