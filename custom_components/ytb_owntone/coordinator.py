"""Polling coordinator."""
from __future__ import annotations

from datetime import timedelta
import logging
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed

from .api import YtbApiClient, YtbApiError
from .const import DEFAULT_SCAN_INTERVAL, DOMAIN

_LOGGER = logging.getLogger(__name__)


class YtbCoordinator(DataUpdateCoordinator[dict[str, Any]]):
    def __init__(self, hass: HomeAssistant, entry: ConfigEntry, client: YtbApiClient) -> None:
        super().__init__(
            hass,
            _LOGGER,
            config_entry=entry,
            name=DOMAIN,
            update_interval=timedelta(seconds=DEFAULT_SCAN_INTERVAL),
        )
        self.client = client
        self.last_position_update = dt_util.utcnow()

    async def _async_update_data(self) -> dict[str, Any]:
        try:
            data = await self.client.state()
            prev = self.data or {}
            if (
                not self.data
                or data.get("progress_ms") != prev.get("progress_ms")
                or data.get("state") != prev.get("state")
            ):
                self.last_position_update = dt_util.utcnow()
            return data
        except YtbApiError as err:
            raise UpdateFailed(str(err)) from err
