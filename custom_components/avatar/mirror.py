"""Show the conversation of a satellite on the TV in the same room."""

from __future__ import annotations

import base64
from collections import deque
import logging
import time
from typing import Any

from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.helpers.event import async_track_state_change_event

from .rooms import room_of

_LOGGER = logging.getLogger(__name__)
SILENT = 0.6  # Seconds from sending the sound until a satellite starts to play it


class Lesson:
    """One answer: when the satellite and when the lips on the TV had finished."""

    def __init__(self, key: str, lag: float) -> None:
        """Initialize."""
        self.key, self.lag = key, lag
        self.satellite = self.screen = self.seconds = 0.0
        self.cancel: Any = None


class Lips:
    """Learn how long a satellite needs until it speaks, so that the lips fit the sound.

    Both sides tell when they have finished an answer. The difference corrects the next one.
    """

    def __init__(self, hass: HomeAssistant, manager: Any) -> None:
        """Initialize."""
        self.hass, self.manager = hass, manager
        self.lessons: dict[int, Lesson] = {}
        self.log: deque[dict[str, Any]] = deque(maxlen=20)

    def begin(self, number: int, satellite: str, waited: bool) -> float:
        """Return the delay for this answer and watch when it ends."""
        # An answer that began with silence is already buffered: that takes a different time
        key = f"{satellite} {'later' if waited else 'at once'}"
        known = self.manager.library.settings.get("lips", {})
        other = f"{satellite} {'at once' if waited else 'later'}"
        lag = float(known.get(key, known.get(other, SILENT)))
        for old in [n for n in self.lessons if n != number]:
            self._drop(old)
        lesson = self.lessons[number] = Lesson(key, lag)

        @callback
        def changed(event: Event[Any]) -> None:
            old, new = event.data["old_state"], event.data["new_state"]
            if old and new and old.state == "responding" and new.state != "responding":
                lesson.satellite = time.monotonic()
                self._learn(number)

        lesson.cancel = async_track_state_change_event(self.hass, [satellite], changed)
        self.hass.loop.call_later(180, self._drop, number)
        return lag

    def _drop(self, number: int) -> None:
        if (lesson := self.lessons.pop(number, None)) and lesson.cancel:
            lesson.cancel()

    @callback
    def screen_done(self, number: int, ago: float) -> None:
        """The lips stopped moving some moments ago."""
        if lesson := self.lessons.get(number):
            lesson.screen = time.monotonic() - ago
            self._learn(number)

    def _learn(self, number: int) -> None:
        lesson = self.lessons[number]
        if not lesson.satellite or not lesson.screen:
            return
        self._drop(number)
        late = lesson.screen - lesson.satellite
        settings = self.manager.library.settings
        known = settings.get("lips", {})
        # Large differences have other reasons, for example an interruption
        fits = abs(late) < 2.5 and lesson.seconds >= 0.8
        new = lesson.lag
        if fits:
            # "lips_trim": seconds the satellite reports its end too late
            goal = lesson.lag - late - float(settings.get("lips_trim", 0))
            part = 0.4 if lesson.key in known else 1
            new = round(min(3.0, max(0.02, lesson.lag + part * (goal - lesson.lag))), 3)
            if new != known.get(lesson.key):
                self.hass.async_create_task(
                    self.manager.library.async_set_settings(
                        {"lips": {**known, lesson.key: new}}
                    )
                )
        self.log.append(
            {
                "satellite": lesson.key, "seconds": round(lesson.seconds, 2),
                "lag": lesson.lag, "screen_late": round(late, 3), "next": new, "used": fits,
            }
        )
        _LOGGER.debug("Lips: %s", self.log[-1])


class Mirror:
    """One conversation on the screens of a room."""

    def __init__(self, manager: Any, screens: list[Any]) -> None:
        """Initialize."""
        self.manager, self.screens = manager, screens
        self.ending = False
        self.playing = 0
        self.satellite: str | None = None

    def send(self, message: dict[str, Any]) -> None:
        """Pass something on to the screens that are still there."""
        for key in self.screens:
            # A newer conversation owns the screen: the old one must not close it
            if (screen := self.manager.displays.get(key)) and screen.shows is self:
                screen.forward({"type": "mirror", "event": message})

    def sound(self, data: bytes) -> None:
        """Pass on sound for the lips; the screen itself stays silent."""
        self.send({"type": "audio", "data": base64.b64encode(data).decode()})

    def begin(self, number: int, waited: bool) -> None:
        """Tell the screen how much later the satellite will speak."""
        if self.satellite:
            lag = self.manager.lips.begin(number, self.satellite, waited)
            self.send({"type": "lag", "value": lag, "turn": number})

    def spoken(self, number: int, seconds: float) -> None:
        """Note how long an answer was."""
        if lesson := self.manager.lips.lessons.get(number):
            lesson.seconds = seconds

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
    for key in screens:
        manager.displays[key].shows = mirror
    config = manager.config()
    mirror.send({"type": "open", "avatar": config["avatar"], "lag": SILENT})
    return mirror
