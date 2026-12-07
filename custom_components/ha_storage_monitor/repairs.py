"""Switch the HACS Dashboard resource of the card to the integration's copy."""
import voluptuous as vol

from homeassistant.components.repairs import RepairsFlow

from . import frontend
from .const import DOMAIN

_ERRORS = {"migration_required": "legacy_resource_remains", "manual_required": "resources_unavailable"}


class LegacyCardResourceFlow(RepairsFlow):
    """Switch the old resource in place once the administrator confirms.

    The resource keeps its ID and only its URL changes, so dashboard cards keep
    loading. Afterwards removing the Dashboard entry in HACS deletes only its
    own files.
    """

    async def async_step_init(self, user_input=None):
        # Home Assistant passes the issue data to the first step; the change
        # happens only after the administrator submits the confirm step.
        return await self.async_step_confirm()

    async def async_step_confirm(self, user_input=None):
        errors = {}
        if user_input is not None:
            entries = [c for c in self.hass.data.get(DOMAIN, {}).values()
                       if c.active and getattr(c, "frontend_receipt", None)]
            if len(entries) != 1:
                errors["base"] = "unavailable"
            else:
                result = await frontend.async_switch_legacy_resource(self.hass, entries[0].frontend_receipt)
                if result in ("switched", "registered", "existing_resource"):
                    return self.async_create_entry(title="", data={})
                errors["base"] = _ERRORS.get(result, "unavailable")
        urls = frontend.legacy_resource_urls(self.hass)
        return self.async_show_form(
            step_id="confirm", data_schema=vol.Schema({}), errors=errors,
            description_placeholders={"resources": ", ".join(urls) or "—"},
        )


async def async_create_fix_flow(hass, issue_id, data):
    """Create the repair flow; Home Assistant restricts Repairs to administrators."""
    return LegacyCardResourceFlow()
