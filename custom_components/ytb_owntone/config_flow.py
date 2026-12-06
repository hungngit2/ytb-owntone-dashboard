"""Config flow."""
from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .api import YtbApiClient, YtbApiError, YtbAuthError
from .const import CONF_TOKEN, CONF_URL, DOMAIN


class YtbConfigFlow(ConfigFlow, domain=DOMAIN):
    VERSION = 1

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        errors: dict[str, str] = {}
        if user_input is not None:
            url = user_input[CONF_URL].rstrip("/")
            await self.async_set_unique_id(url)
            self._abort_if_unique_id_configured()
            client = YtbApiClient(async_get_clientsession(self.hass), url, user_input.get(CONF_TOKEN, ""))
            try:
                await client.state()
            except YtbAuthError:
                errors["base"] = "invalid_auth"
            except YtbApiError:
                errors["base"] = "cannot_connect"
            else:
                return self.async_create_entry(
                    title="YouTube OwnTone", data={**user_input, CONF_URL: url}
                )
        schema = vol.Schema({vol.Required(CONF_URL): str, vol.Optional(CONF_TOKEN, default=""): str})
        return self.async_show_form(step_id="user", data_schema=schema, errors=errors)
