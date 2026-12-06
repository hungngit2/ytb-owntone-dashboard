"""YouTube OwnTone Dashboard integration."""
from __future__ import annotations

from pathlib import Path

import voluptuous as vol

from homeassistant.components import frontend, websocket_api
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .api import YtbApiClient, YtbApiError
from .const import CONF_TOKEN, CONF_URL, CONF_YOUTUBE_API_KEY, DOMAIN
from .coordinator import YtbCoordinator

PLATFORMS = [Platform.MEDIA_PLAYER, Platform.SWITCH]
CARD_PATH = "/ytb_owntone/ytb-owntone-card.js"
CARD_URL = f"{CARD_PATH}?v=5"


@websocket_api.websocket_command(
    {
        vol.Required("type"): "ytb_owntone/call",
        vol.Required("action"): str,
        vol.Optional("params"): dict,
    }
)
@websocket_api.async_response
async def ws_call(hass: HomeAssistant, connection, msg) -> None:
    """Proxy a whitelisted backend action for the Lovelace card."""
    coordinators = list(hass.data.get(DOMAIN, {}).values())
    if not coordinators:
        connection.send_error(msg["id"], "not_loaded", "Integration not loaded")
        return
    try:
        result = await coordinators[0].client.call(msg["action"], msg.get("params"))
    except YtbApiError as err:
        connection.send_error(msg["id"], "api_error", str(err))
        return
    connection.send_result(msg["id"], result)


async def _async_update_listener(hass: HomeAssistant, entry: ConfigEntry) -> None:
    await hass.config_entries.async_reload(entry.entry_id)


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    if not hass.data.get(f"{DOMAIN}_registered"):
        hass.data[f"{DOMAIN}_registered"] = True
        websocket_api.async_register_command(hass, ws_call)
        await hass.http.async_register_static_paths(
            [StaticPathConfig(CARD_PATH, str(Path(__file__).parent / "www" / "ytb-owntone-card.js"), False)]
        )
        frontend.add_extra_js_url(hass, CARD_URL)
    session = async_get_clientsession(hass)
    yt_key = entry.options.get(CONF_YOUTUBE_API_KEY, entry.data.get(CONF_YOUTUBE_API_KEY, ""))
    client = YtbApiClient(session, entry.data[CONF_URL], entry.data.get(CONF_TOKEN, ""), yt_key)
    coordinator = YtbCoordinator(hass, entry, client)
    await coordinator.async_config_entry_first_refresh()
    hass.data.setdefault(DOMAIN, {})[entry.entry_id] = coordinator
    entry.async_on_unload(entry.add_update_listener(_async_update_listener))
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    if unload := await hass.config_entries.async_unload_platforms(entry, PLATFORMS):
        hass.data[DOMAIN].pop(entry.entry_id)
    return unload
