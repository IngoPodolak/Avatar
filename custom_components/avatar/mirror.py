"""Show the conversation of a satellite on the TV in the same room."""

from __future__ import annotations

import base64
from typing import Any

from homeassistant.core import HomeAssistant, callback

from .rooms import room_of

SILENT = 0.6  # Seconds from sending the sound until a satellite starts to play it


class Mirror:
    """One conversation on the screens of a room."""

    def __init__(self, manager: Any, screens: list[Any]) -> None:
        """Initialize."""
        self.manager, self.screens = manager, screens
        self.ending = False
        self.playing = 0

    def send(self, message: dict[str, Any]) -> None:
        """Pass something on to the screens that are still there."""
        for key in self.screens:
            if screen := self.manager.displays.get(key):
                screen.forward({"type": "mirror", "event": message})

    def sound(self, data: bytes) -> None:
        """Pass on sound for the lips; the screen itself stays silent."""
        self.send({"type": "audio", "data": base64.b64encode(data).decode()})

    def end(self) -> None:
        """Hide the avatar, but only after the satellite got the whole answer."""
        self.ending = True
        if not self.playing:
            self.send({"type": "end", "reason": "closed"})


@callback
def open_mirror(hass: HomeAssistant, manager: Any, device_id: str | None) -> Mirror | None:
    """Start on all screens of the room that want to show satellites."""
    if not (room := room_of(hass, device_id)):
        return None
    screens = [
        key
        for key, screen in manager.displays.items()
        if screen.mirror and room_of(hass, screen.device) == room
    ]
    if not screens:
        return None
    mirror = Mirror(manager, screens)
    config = manager.config()
    mirror.send({"type": "open", "avatar": config["avatar"], "lag": SILENT})
    return mirror
