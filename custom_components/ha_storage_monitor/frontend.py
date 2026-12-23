"""Serve the card and keep exactly one source of it, without asking anyone.

The card can come from two places: the integration's own copy and a Dashboard
(HACS plugin) download in ``www/community/ha-storage-monitor``. The newer copy
serves the card; with the same version the integration's copy does. Only
resources at three exact paths are ever changed: the integration's own path,
``/hacsfiles/ha-storage-monitor/ha-storage-monitor.js`` and
``/local/community/ha-storage-monitor/ha-storage-monitor.js``. A copy anywhere
else belongs to the administrator and is left alone. YAML-managed resources are
never edited; there the integration only adds its module when no listed copy
can load.
"""
from __future__ import annotations

import asyncio
from copy import deepcopy
from datetime import timedelta
import logging
import os
from pathlib import Path
import re
from uuid import uuid4

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig
from homeassistant.core import callback
from homeassistant.helpers.event import async_track_time_interval

from .const import CARD_URL, CONF_SHOW_PANEL, DOMAIN, NAME, PANEL_PATH, PANEL_URL, STATIC_BASE, VERSION

_LOGGER = logging.getLogger(__name__)

CARD_FILENAME = "ha-storage-monitor.js"
PLUGIN_DIRECTORY = "ha-storage-monitor"
OWN_PATH = CARD_URL.split("?", 1)[0]
HACS_PATH = f"/hacsfiles/{PLUGIN_DIRECTORY}/{CARD_FILENAME}"
COMMUNITY_PATH = f"/local/community/{PLUGIN_DIRECTORY}/{CARD_FILENAME}"
PLUGIN_PATHS = (HACS_PATH, COMMUNITY_PATH)
MANAGED_PATHS = (OWN_PATH, *PLUGIN_PATHS)
# Resource changes come in short bursts; one pass after the burst is enough,
# and it never runs inside the caller's own resource change.
RECONCILE_DELAY = 1.0
# YAML resources do not change at runtime, but the Dashboard download can be
# removed or downloaded again; its file is checked this often.
YAML_RECHECK_INTERVAL = timedelta(seconds=15)
_HEADER = re.compile(rb"ha-storage-monitor v(\d+)\.(\d+)\.(\d+)\b")
_OWN_VERSION = tuple(int(part) for part in VERSION.split("."))

INTEGRATION = "integration"
PLUGIN = "plugin"


def _path(url):
    return url.split("?", 1)[0] if isinstance(url, str) else ""


def _is_copy(url):
    return _path(url).rsplit("/", 1)[-1] == CARD_FILENAME


def _lovelace_resources(hass):
    lovelace = hass.data.get("lovelace")
    resources = (getattr(lovelace, "resources", None) if lovelace is not None else None)
    if resources is None and isinstance(lovelace, dict):
        resources = lovelace.get("resources")
    mode = getattr(lovelace, "resource_mode", None) or getattr(lovelace, "mode", None)
    if isinstance(lovelace, dict):
        mode = mode or lovelace.get("resource_mode") or lovelace.get("mode")
    return resources, mode


async def _async_ensure_loaded(resources):
    if not getattr(resources, "loaded", True):
        await resources.async_load()
        resources.loaded = True


def _components(hass):
    return getattr(getattr(hass, "config", None), "components", None) or ()


def _plugin_file(hass):
    return hass.config.path("www", "community", PLUGIN_DIRECTORY, CARD_FILENAME)


def _read_plugin_version(path):
    """None when the Dashboard download is absent, () when its version is unknown."""
    try:
        with open(path, "rb") as file:
            first = file.readline(512)
    except OSError:
        return None
    match = _HEADER.search(first)
    return tuple(int(part) for part in match.groups()) if match else ()


async def async_plugin_version(hass):
    """Version in the first line of the Dashboard download's card file."""
    return await hass.async_add_executor_job(_read_plugin_version, _plugin_file(hass))


def _winner(plugin_version):
    """The newer copy wins; the same (or an unreadable) version goes to the integration."""
    if plugin_version and plugin_version > _OWN_VERSION:
        return PLUGIN
    return INTEGRATION


def _plugin_url(hass, plugin_version):
    # HACS serves /hacsfiles; Home Assistant's own catalog uses /local/community.
    # Either keeps managing a resource under its path on its next update.
    base = HACS_PATH if "hacs" in _components(hass) else COMMUNITY_PATH
    version = ".".join(str(part) for part in plugin_version) if plugin_version else VERSION
    return f"{base}?v={version}"


def _foreign_copies(hass, items, receipt):
    """Copies the integration never changes: other paths and frontend extra modules."""
    extra_modules = hass.data.get(frontend.DATA_EXTRA_MODULE_URL)
    urls = [url for url in (getattr(extra_modules, "urls", extra_modules) or ())
            if url != receipt.get("extra_url")]
    urls.extend(item.get("url", "") for item in items if _path(item.get("url", "")) not in MANAGED_PATHS)
    return [url for url in urls if _is_copy(url)]


def _served_file(hass, path):
    """The file behind a /local or /hacsfiles path, or None for any other path."""
    for prefix, base in (("/hacsfiles/", ("www", "community")), ("/local/", ("www",))):
        if path.startswith(prefix):
            return hass.config.path(*base, *path[len(prefix):].split("/"))
    return None


async def async_reconcile_card(hass, receipt):
    """Make the card load from exactly one source; safe to call any number of times."""
    async with receipt["lock"]:
        if receipt["closed"]:
            return "unavailable"
        resources, mode = _lovelace_resources(hass)
        if resources is None:
            result = _set_extra(hass, receipt, True)
        elif mode == "yaml":
            result = await _async_reconcile_yaml(hass, receipt, resources)
        else:
            await _async_ensure_loaded(resources)
            if receipt["closed"]:
                return "unavailable"
            result = await _async_reconcile_storage(hass, receipt, resources)
        if result != "unavailable":
            _sync_panel(hass, receipt)
        return result


def _set_extra(hass, receipt, wanted):
    """Add or remove only the module URL this runtime owns (YAML, or no resources)."""
    if wanted and not receipt["extra_url"]:
        receipt["extra_url"] = f"{CARD_URL}&storage_owner={uuid4().hex}"
        frontend.add_extra_js_url(hass, receipt["extra_url"])
    elif not wanted and receipt["extra_url"]:
        extra_modules = hass.data.get(frontend.DATA_EXTRA_MODULE_URL)
        if receipt["extra_url"] in (getattr(extra_modules, "urls", extra_modules) or ()):
            frontend.remove_extra_js_url(hass, receipt["extra_url"])
        receipt["extra_url"] = None
    receipt["card_url"] = receipt["extra_url"] or CARD_URL
    return "extra_module" if receipt["extra_url"] else "existing_resource"


def _listed_copy_loads(url, files):
    """A YAML copy loads when it is the integration's or its file is on disk."""
    if _path(url) == OWN_PATH:
        return True
    path = files.get(url)
    return path is None or os.path.isfile(path)


async def _async_reconcile_yaml(hass, receipt, resources):
    """Never edit YAML; add the module only when no listed copy can load."""
    copies = [item.get("url", "") for item in resources.async_items() or ()
              if _is_copy(item.get("url", ""))]
    copies += _foreign_copies(hass, [], receipt)
    files = {url: _served_file(hass, _path(url)) for url in copies}
    working = await hass.async_add_executor_job(
        lambda: [url for url in copies if _listed_copy_loads(url, files)])
    if receipt["closed"]:
        return "unavailable"
    result = _set_extra(hass, receipt, not working)
    managed = [url for url in working if _path(url) in MANAGED_PATHS]
    if managed:
        receipt["card_url"] = managed[0]
    if len(working) > 1:
        _LOGGER.debug("Storage Monitor card is listed more than once: %s", working)
    return result


async def _async_reconcile_storage(hass, receipt, resources):
    plugin_version = await async_plugin_version(hass)
    if receipt["closed"]:
        return "unavailable"
    # 5.3-5.4.4 could add a transient module; in storage mode one resource serves the card.
    _set_extra(hass, receipt, False)
    items = list(resources.async_items())
    managed = [item for item in items if _path(item.get("url", "")) in MANAGED_PATHS]
    foreign = _foreign_copies(hass, items, receipt)
    if foreign:
        _LOGGER.debug("Storage Monitor card copies left as they are: %s", foreign)
    winner = _winner(plugin_version)
    if winner == PLUGIN:
        preferred = HACS_PATH if "hacs" in _components(hass) else COMMUNITY_PATH
        plugin_items = sorted((item for item in managed if _path(item["url"]) in PLUGIN_PATHS),
                              key=lambda item: _path(item["url"]) != preferred)
        if plugin_items:
            keep, target = plugin_items[0], plugin_items[0]["url"]  # HACS keeps managing it
        else:
            keep, target = (managed[0] if managed else None), _plugin_url(hass, plugin_version)
    else:
        own = [item for item in managed if _path(item["url"]) == OWN_PATH]
        keep, target = (own[0] if own else managed[0] if managed else None), CARD_URL
    if keep is None and foreign:
        # The administrator's own copy loads the card; adding one would load it twice.
        receipt["card_url"] = CARD_URL
        return "foreign_resource"
    receipt["card_url"] = target  # known before writing, for the rollback of a failed setup
    if keep is None:
        await resources.async_create_item({"res_type": "module", "url": target})
    elif keep["url"] != target:
        # In place: the resource keeps its ID, so dashboards never lose the card.
        await resources.async_update_item(keep["id"], {"url": target})
    for item in managed:
        if keep is None or item["id"] != keep["id"]:
            await resources.async_delete_item(item["id"])
    return winner


def _sync_panel(hass, receipt):
    """Let the sidebar panel import the card module the dashboards load."""
    panel = receipt.get("panel")
    if (panel is None or hass.data.get(frontend.DATA_PANELS, {}).get(PANEL_PATH) is not panel
            or panel.to_response() != receipt.get("panel_snapshot")):
        return
    url = receipt.get("card_url") or CARD_URL
    if panel.config.get("card_url") != url:
        panel.config["card_url"] = url
        receipt["panel_snapshot"] = deepcopy(panel.to_response())


def _schedule(hass, receipt):
    if receipt["closed"] or receipt.get("pending"):
        return

    async def run():
        await asyncio.sleep(RECONCILE_DELAY)
        receipt["pending"] = None
        try:
            await async_reconcile_card(hass, receipt)
        except Exception:  # noqa: BLE001 - the next change or start tries again
            _LOGGER.warning("Storage Monitor card resource could not be updated", exc_info=True)

    receipt["pending"] = hass.async_create_background_task(run(), f"{DOMAIN} card source")


def _watch(hass, receipt):
    """Follow Dashboard downloads being removed, updated or downloaded again."""
    resources, mode = _lovelace_resources(hass)
    if resources is None:
        return
    if mode == "yaml":
        @callback
        def recheck(_now):
            _schedule(hass, receipt)

        receipt["unsubscribe"].append(async_track_time_interval(hass, recheck, YAML_RECHECK_INTERVAL))
    elif hasattr(resources, "async_add_change_set_listener"):
        async def changed(_change_set):
            # Never change resources inside the caller's notification (it may
            # still iterate them); the pass runs after the burst instead.
            _schedule(hass, receipt)

        receipt["unsubscribe"].append(resources.async_add_change_set_listener(changed))


async def async_remove_card_resources(hass):
    """Integration removed or disabled: hand its resource back to the Dashboard download.

    With the download on disk the integration's resource is pointed at it in
    place; without it the resource is removed, since its static path is gone
    after the next restart. Other resources are not touched; YAML is never edited.
    """
    resources, mode = _lovelace_resources(hass)
    if resources is None or mode == "yaml" or not hasattr(resources, "async_delete_item"):
        return None
    await _async_ensure_loaded(resources)
    items = list(resources.async_items())
    own = [item for item in items if _path(item.get("url", "")) == OWN_PATH]
    if not own:
        return None
    plugin_version = await async_plugin_version(hass)
    result = "removed"
    if plugin_version is not None and not any(_path(item.get("url", "")) in PLUGIN_PATHS for item in items):
        await resources.async_update_item(own[0]["id"], {"url": _plugin_url(hass, plugin_version)})
        own, result = own[1:], PLUGIN
    for item in own:
        await resources.async_delete_item(item["id"])
    return result


async def _async_card_resources(hass):
    """(resources, {id: url} of the managed card resources), or None when not editable."""
    resources, mode = _lovelace_resources(hass)
    if resources is None or mode == "yaml" or not hasattr(resources, "async_delete_item"):
        return None
    await _async_ensure_loaded(resources)
    return resources, {item["id"]: item["url"] for item in resources.async_items()
                       if _path(item.get("url", "")) in MANAGED_PATHS}


async def _async_restore_resources(hass, before, written_url):
    """Take back a failed attempt's resource changes; other resources stay untouched."""
    current = await _async_card_resources(hass)
    if before is None or current is None:
        return
    resources, items = current
    previous = before[1]
    for item_id, url in items.items():
        if url == written_url and item_id not in previous:
            await resources.async_delete_item(item_id)
        elif url == written_url and previous[item_id] != url:
            await resources.async_update_item(item_id, {"url": previous[item_id]})
    for item_id, url in previous.items():
        if item_id not in items:
            await resources.async_create_item({"res_type": "module", "url": url})


async def async_serve_assets(hass):
    """Serve the card file before any entry is set up: also after a failed start
    a dashboard loads the card, which then says what is wrong."""
    static_key = f"{DOMAIN}_static_registered"
    if not hass.data.get(static_key):
        await hass.http.async_register_static_paths([
            StaticPathConfig(STATIC_BASE, str(Path(__file__).parent / "www"), cache_headers=False)])
        hass.data[static_key] = True


async def async_register(hass, entry):
    """Settle the card source and follow later resource changes."""
    receipt = {"extra_url": None, "card_url": CARD_URL, "panel": None, "panel_snapshot": None,
               "lock": asyncio.Lock(), "closed": False, "pending": None, "unsubscribe": []}
    before = None
    try:
        before = await _async_card_resources(hass)
        receipt["result"] = await async_reconcile_card(hass, receipt)
        _watch(hass, receipt)
        if entry.options.get(CONF_SHOW_PANEL, entry.data.get(CONF_SHOW_PANEL, True)):
            if PANEL_PATH not in hass.data.get(frontend.DATA_PANELS, {}):
                await panel_custom.async_register_panel(
                    hass, frontend_url_path=PANEL_PATH, webcomponent_name="ha-storage-monitor-panel",
                    sidebar_title=NAME, sidebar_icon="mdi:harddisk", module_url=PANEL_URL,
                    embed_iframe=False, require_admin=True,
                    config={"entry_id": entry.entry_id, "card_url": receipt["card_url"]})
                receipt["panel"] = hass.data[frontend.DATA_PANELS].get(PANEL_PATH)
                receipt["panel_snapshot"] = deepcopy(receipt["panel"].to_response())
    except BaseException:
        await async_unregister(hass, receipt)
        try:
            await _async_restore_resources(hass, before, receipt["card_url"])
        except Exception:  # noqa: BLE001 - must not hide the setup error
            _LOGGER.warning("Storage Monitor card resource could not be restored", exc_info=True)
        raise
    return receipt


async def async_unregister(hass, receipt):
    """Stop following changes and remove only what this runtime added.

    Resources stay: unloading also happens on every restart and reload.
    """
    receipt["closed"] = True
    unsubscribe = receipt.get("unsubscribe") or []
    while unsubscribe:
        unsubscribe.pop()()
    pending = receipt.get("pending")
    if pending is not None and not pending.done():
        pending.cancel()
    async with receipt["lock"]:
        url = receipt.get("extra_url")
        extra_modules = hass.data.get(frontend.DATA_EXTRA_MODULE_URL)
        if url and url in (getattr(extra_modules, "urls", extra_modules) or ()):
            frontend.remove_extra_js_url(hass, url)
        panel = receipt.get("panel")
        if (panel is not None and hass.data.get(frontend.DATA_PANELS, {}).get(PANEL_PATH) is panel
                and panel.to_response() == receipt.get("panel_snapshot")):
            frontend.async_remove_panel(hass, PANEL_PATH, warn_if_unknown=False)
