"""Switch between "only Home Assistant" and "also the internet"."""

from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers.device_registry import DeviceEntryType, DeviceInfo
from homeassistant.helpers.dispatcher import async_dispatcher_connect

from .const import DOMAIN, SIGNAL_SETTINGS


async def async_setup_entry(hass: HomeAssistant, entry: Any, async_add_entities: Any) -> None:
    """Add the switch."""
    async_add_entities([InternetSwitch(entry)])


class InternetSwitch(SwitchEntity):
    """Lets the avatar look things up on the internet."""

    _attr_has_entity_name = True
    _attr_should_poll = False
    _attr_translation_key = "internet"
    _attr_icon = "mdi:web"

    def __init__(self, entry: Any) -> None:
        """Initialize."""
        self._manager = entry.runtime_data
        self._attr_unique_id = f"{entry.entry_id}_internet"
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, entry.entry_id)}, name="Avatar", entry_type=DeviceEntryType.SERVICE
        )

    async def async_added_to_hass(self) -> None:
        """Follow changes made in the studio."""
        self.async_on_remove(
            async_dispatcher_connect(self.hass, SIGNAL_SETTINGS, self.async_write_ha_state)
        )

    @property
    def is_on(self) -> bool:
        """Return whether the internet may be used."""
        return bool(self._manager.library.settings.get("internet"))

    async def async_turn_on(self, **kwargs: Any) -> None:
        """Allow the internet."""
        await self._manager.async_settings({"internet": True})

    async def async_turn_off(self, **kwargs: Any) -> None:
        """Only Home Assistant."""
        await self._manager.async_settings({"internet": False})
