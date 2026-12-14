"""Config flow."""
from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.config_entries import ConfigEntry, ConfigFlow, ConfigFlowResult, OptionsFlow
from homeassistant.core import callback
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .api import YtbApiClient, YtbApiError, YtbAuthError
from .const import CONF_TOKEN, CONF_URL, CONF_YOUTUBE_API_KEY, DOMAIN


class YtbConfigFlow(ConfigFlow, domain=DOMAIN):
    VERSION = 1

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> OptionsFlow:
        return YtbOptionsFlow()

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        errors: dict[str, str] = {}
        if user_input is not None:
            url = user_input[CONF_URL].strip().rstrip("/")
            if not url.startswith(("http://", "https://")):
                errors["base"] = "cannot_connect"
            else:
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
        schema = vol.Schema(
            {
                vol.Required(CONF_URL): str,
                vol.Optional(CONF_TOKEN, default=""): str,
                vol.Optional(CONF_YOUTUBE_API_KEY, default=""): str,
            }
        )
        return self.async_show_form(step_id="user", data_schema=schema, errors=errors)


class YtbOptionsFlow(OptionsFlow):
    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        if user_input is not None:
            return self.async_create_entry(title="", data=user_input)
        current_key = self.config_entry.options.get(
            CONF_YOUTUBE_API_KEY, self.config_entry.data.get(CONF_YOUTUBE_API_KEY, "")
        )
        schema = vol.Schema({vol.Optional(CONF_YOUTUBE_API_KEY, default=current_key): str})
        return self.async_show_form(step_id="init", data_schema=schema)
