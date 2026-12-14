"""Auto-advance switch."""
from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .api import YtbApiError
from .const import DOMAIN
from .coordinator import YtbCoordinator


async def async_setup_entry(hass, entry, async_add_entities) -> None:
    async_add_entities([AutoAdvanceSwitch(entry.runtime_data, entry.entry_id)])


class AutoAdvanceSwitch(CoordinatorEntity[YtbCoordinator], SwitchEntity):
    _attr_has_entity_name = True
    _attr_name = "Auto-advance"
    _attr_icon = "mdi:skip-next-circle"

    def __init__(self, coordinator: YtbCoordinator, entry_id: str) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{entry_id}_auto_advance"
        self._attr_device_info = DeviceInfo(identifiers={(DOMAIN, entry_id)}, name="YouTube OwnTone")

    @property
    def is_on(self) -> bool:
        return bool((self.coordinator.data or {}).get("auto_advance"))

    async def async_turn_on(self, **kwargs: Any) -> None:
        try:
            await self.coordinator.client.set_auto_advance(True)
        except YtbApiError as err:
            raise HomeAssistantError(str(err)) from err
        await self.coordinator.async_request_refresh()

    async def async_turn_off(self, **kwargs: Any) -> None:
        try:
            await self.coordinator.client.set_auto_advance(False)
        except YtbApiError as err:
            raise HomeAssistantError(str(err)) from err
        await self.coordinator.async_request_refresh()
