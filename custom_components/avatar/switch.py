"""Switches for what the avatar may use and when it listens."""

from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers.device_registry import DeviceEntryType, DeviceInfo
from homeassistant.helpers.dispatcher import async_dispatcher_connect

from .const import DOMAIN, SIGNAL_SETTINGS


async def async_setup_entry(hass: HomeAssistant, entry: Any, async_add_entities: Any) -> None:
    """Add the switch."""
    async_add_entities(
        [
            SettingSwitch(entry, "internet", "mdi:web"),
            SettingSwitch(entry, "all_sensors", "mdi:eye"),
            SettingSwitch(entry, "tv_quiet", "mdi:television-speaker-off", True),
        ]
    )


class SettingSwitch(SwitchEntity):
    """What the avatar may use to answer."""

    _attr_has_entity_name = True
    _attr_should_poll = False

    def __init__(self, entry: Any, key: str, icon: str, default: bool = False) -> None:
        """Initialize."""
        self._key = self._attr_translation_key = key
        self._attr_icon, self._default = icon, default
        self._manager = entry.runtime_data
        self._attr_unique_id = f"{entry.entry_id}_{key}"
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
        """Return whether it is allowed."""
        return bool(self._manager.library.settings.get(self._key, self._default))

    async def async_turn_on(self, **kwargs: Any) -> None:
        """Allow it."""
        await self._manager.async_settings({self._key: True})

    async def async_turn_off(self, **kwargs: Any) -> None:
        """Forbid it."""
        await self._manager.async_settings({self._key: False})
