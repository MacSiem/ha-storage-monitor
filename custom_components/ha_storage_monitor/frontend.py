"""Serve public assets and own only registrations created by this runtime."""
from __future__ import annotations

from pathlib import Path
from copy import deepcopy
import asyncio
import re
from uuid import uuid4

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig

from .const import CARD_URL, CONF_SHOW_PANEL, DOMAIN, NAME, PANEL_PATH, PANEL_URL, STATIC_BASE

CARD_FILENAME = "ha-storage-monitor.js"
_CARD_PATH = CARD_URL.split("?", 1)[0]
# The two places HACS puts a Dashboard (plugin) download of this card. Only a
# resource at exactly one of these paths is switched in place by the repair;
# any other copy (another folder or file name) is left for the administrator.
_SWITCHABLE_LEGACY_PATH = re.compile(
    r"^/(?:hacsfiles|local/community)/ha-storage-monitor/" + re.escape(CARD_FILENAME) + r"$"
)


def _path(url):
    return url.split("?", 1)[0] if isinstance(url, str) else ""


def _is_ours(url):
    return _path(url) == _CARD_PATH


def _is_copy(url):
    return _path(url).rsplit("/", 1)[-1] == CARD_FILENAME


def is_switchable_legacy(url):
    """Whether the repair may point this resource at the integration's copy."""
    return bool(_SWITCHABLE_LEGACY_PATH.match(_path(url)))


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


async def async_reconcile_card(hass, receipt):
    """Add only our transient module after all other copies have gone away."""
    async with receipt["lock"]:
        if receipt["closed"]:
            return "unavailable"
        return await _async_reconcile_card(hass, receipt)


async def _async_reconcile_card(hass, receipt):
    resources, mode = _lovelace_resources(hass)
    if resources is None:
        return "manual_required"
    if mode == "yaml":
        # YAML resources are the administrator's; never inject next to them.
        # Only an exact integration resource counts as done.
        urls = [item.get("url", "") for item in resources.async_items() or ()]
        existing = [url for url in urls if isinstance(url, str)
                    and url.split("?", 1)[0].rsplit("/", 1)[-1] == "ha-storage-monitor.js"]
        if len(existing) == 1 and existing[0].split("?", 1)[0] == CARD_URL.split("?", 1)[0]:
            return "existing_resource"
        return "manual_required"
    await _async_ensure_loaded(resources)
    if receipt["closed"]:
        return "unavailable"
    # A resource on the integration's own path (added by hand or switched by
    # the repair) gets the current ?v= on every start, so browsers fetch the
    # card of the installed version.
    if hasattr(resources, "async_update_item"):
        for item in list(resources.async_items()):
            url = item.get("url", "")
            if _is_ours(url) and url != CARD_URL:
                await resources.async_update_item(item["id"], {"url": CARD_URL})
    extra_modules = hass.data.get(frontend.DATA_EXTRA_MODULE_URL)
    urls = [url for url in (getattr(extra_modules, "urls", extra_modules) or ())
            if url != receipt["extra_url"]]
    urls.extend(item.get("url", "") for item in resources.async_items())
    existing = [url for url in urls if _is_copy(url)]
    if existing:
        if receipt["extra_url"]:
            frontend.remove_extra_js_url(hass, receipt["extra_url"])
            receipt["extra_url"] = None
        if len(existing) == 1 and existing[0].split("?", 1)[0] == CARD_URL.split("?", 1)[0]:
            return "existing_resource"
        return "migration_required"
    if not receipt["extra_url"]:
        receipt["extra_url"] = f"{CARD_URL}&storage_owner={uuid4().hex}"
        frontend.add_extra_js_url(hass, receipt["extra_url"])
    return "registered"


def legacy_resource_urls(hass):
    """URLs of Storage Monitor copies outside the integration (for the repair text)."""
    resources, _mode = _lovelace_resources(hass)
    if resources is None or not hasattr(resources, "async_items"):
        return []
    return [item.get("url", "") for item in resources.async_items() or ()
            if _is_copy(item.get("url", "")) and not _is_ours(item.get("url", ""))]


async def async_switch_legacy_resource(hass, receipt):
    """Point the HACS Dashboard resource at the integration's copy, in place.

    Called from the repair after the administrator confirms. The resource keeps
    its ID and only its URL changes, so dashboards never lose the card. Only a
    resource at exactly /hacsfiles/ha-storage-monitor/ha-storage-monitor.js or
    /local/community/ha-storage-monitor/ha-storage-monitor.js is changed; when
    the integration's copy is already a resource, such a duplicate is removed
    instead. YAML resources and copies at other paths are left to the
    administrator.
    """
    async with receipt["lock"]:
        if receipt["closed"]:
            return "unavailable"
        resources, mode = _lovelace_resources(hass)
        if (resources is None or mode == "yaml" or not hasattr(resources, "async_update_item")
                or not hasattr(resources, "async_delete_item")):
            return "manual_required"
        await _async_ensure_loaded(resources)
        items = list(resources.async_items())
        legacy = [item for item in items if is_switchable_legacy(item.get("url", ""))]
        has_own = any(_is_ours(item.get("url", "")) for item in items)
        for item in legacy:
            if not has_own:
                await resources.async_update_item(item["id"], {"url": CARD_URL})
                has_own = True
            else:
                await resources.async_delete_item(item["id"])
        result = await _async_reconcile_card(hass, receipt)
    if legacy and result in ("existing_resource", "registered"):
        return "switched"
    return result


async def async_remove_card_resources(hass):
    """When the integration is removed, drop every resource on its own path.

    Its static path is gone after the next restart, so such a resource would
    only leave dashboards with an error. Other resources are not touched.
    """
    resources, mode = _lovelace_resources(hass)
    if resources is None or mode == "yaml" or not hasattr(resources, "async_delete_item"):
        return
    await _async_ensure_loaded(resources)
    for item in list(resources.async_items()):
        if _is_ours(item.get("url", "")):
            await resources.async_delete_item(item["id"])


async def async_register(hass, entry):
    """Never update/delete a foreign resource, even one with our basename."""
    static_key = f"{DOMAIN}_static_registered"
    if not hass.data.get(static_key):
        await hass.http.async_register_static_paths([
            StaticPathConfig(STATIC_BASE, str(Path(__file__).parent / "www"), cache_headers=False)])
        hass.data[static_key] = True
    receipt = {"extra_url": None, "panel": None, "panel_snapshot": None,
               "lock": asyncio.Lock(), "closed": False}
    receipt["result"] = await async_reconcile_card(hass, receipt)
    if entry.options.get(CONF_SHOW_PANEL, entry.data.get(CONF_SHOW_PANEL, True)):
        panels = hass.data.get(frontend.DATA_PANELS, {})
        if PANEL_PATH not in panels:
            try:
                await panel_custom.async_register_panel(
                    hass, frontend_url_path=PANEL_PATH, webcomponent_name="ha-storage-monitor-panel",
                    sidebar_title=NAME, sidebar_icon="mdi:harddisk", module_url=PANEL_URL,
                    embed_iframe=False, require_admin=True,
                    config={"entry_id": entry.entry_id, "card_url": receipt["extra_url"]})
                receipt["panel"] = hass.data[frontend.DATA_PANELS].get(PANEL_PATH)
                receipt["panel_snapshot"] = deepcopy(receipt["panel"].to_response())
            except BaseException:
                if receipt["extra_url"]:
                    frontend.remove_extra_js_url(hass, receipt["extra_url"])
                raise
    return receipt


async def async_unregister(hass, receipt):
    """Remove the exact token URL/object this runtime added, with drift fencing."""
    receipt["closed"] = True
    async with receipt["lock"]:
        url = receipt.get("extra_url")
        extra_modules = hass.data.get(frontend.DATA_EXTRA_MODULE_URL)
        if url and url in (getattr(extra_modules, "urls", extra_modules) or ()):
            frontend.remove_extra_js_url(hass, url)
        panel = receipt.get("panel")
        if (panel is not None and hass.data.get(frontend.DATA_PANELS, {}).get(PANEL_PATH) is panel
                and panel.to_response() == receipt.get("panel_snapshot")):
            frontend.async_remove_panel(hass, PANEL_PATH, warn_if_unknown=False)
