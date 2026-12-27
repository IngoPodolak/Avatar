"""Rooms: who heard the wake word best, and where the screens are."""

from __future__ import annotations

import asyncio
from collections import deque
from collections.abc import AsyncIterable
import logging
import math
import time
from typing import Any

from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import device_registry as dr
from homeassistant.util import dt as dt_util, slugify

from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)
WAIT = 0.45  # Seconds in which other devices may still report the same words
HOLD = 2.5  # Seconds in which later reports belong to a word that was already answered


class Loudness:
    """How loud a person was just now, in decibels.

    Mostly the plain loudness: a quiet neighbouring room must not win against a room with a
    running TV. The distance to the background noise counts a little, as microphones differ.
    """

    def __init__(self) -> None:
        """Initialize."""
        self.parts: deque[float] = deque(maxlen=50)  # 4 seconds in parts of 80 ms
        self._sum = self._count = 0

    def add(self, data: bytes) -> None:
        """Add sound with 16 kHz and 16 bit."""
        samples = memoryview(data[: len(data) // 2 * 2]).cast("h")[::4]
        self._sum += sum(s * s for s in samples)
        self._count += len(samples)
        if self._count >= 320:
            self.parts.append(self._sum / self._count)
            self._sum = self._count = 0

    @property
    def level(self) -> float:
        """Return the loudness of the last words."""
        if not self.parts:
            return -100.0
        parts = list(self.parts)
        words = sorted(parts[-14:], reverse=True)[:5]
        quiet = sorted(parts)[len(parts) // 5]
        loud = 10 * math.log10(max(1.0, sum(words) / len(words)) / 32768**2)
        noise = 10 * math.log10(max(1.0, quiet) / 32768**2)
        return round(loud + 0.3 * max(0.0, loud - noise), 1)


class Referee:
    """If several devices hear the same words, the one that heard them loudest answers."""

    def __init__(self, hass: HomeAssistant) -> None:
        """Initialize."""
        self.hass = hass
        self.streams = 0  # Devices whose sound Home Assistant is listening to
        self.log: deque[dict[str, Any]] = deque(maxlen=20)
        self._round: list[tuple[float, str, asyncio.Future[bool]]] = []
        self._until = 0.0

    async def bid(self, who: str, level: float, others: int) -> bool:
        """Return whether this device may answer."""
        now = time.monotonic()
        if not self._round:
            if now < self._until:
                self._note([(level, who)], late=True)
                return False
            if not others:
                self._until = now + HOLD
                return True
            self.hass.loop.call_later(WAIT, self._decide)
        future: asyncio.Future[bool] = self.hass.loop.create_future()
        self._round.append((level, who, future))
        return await future

    @callback
    def ignore(self, who: str, level: float) -> None:
        """Note that nobody answered because a film is running in the room."""
        self._note([(level, who)], tv=True)

    @callback
    def _decide(self) -> None:
        """Let the loudest device win."""
        bids, self._round = self._round, []
        self._until = time.monotonic() + HOLD
        # Whoever hung up in the meantime cannot win
        bids = [b for b in bids if not b[2].done()]
        best = max(bids, key=lambda b: b[0], default=None)
        for bid in bids:
            bid[2].set_result(bid is best)
        self._note([b[:2] for b in sorted(bids, key=lambda b: -b[0])])

    def _note(self, bids: list[tuple[float, str]], **why: bool) -> None:
        """Keep the last decisions to find faults."""
        self.log.append(
            {
                "time": dt_util.now().isoformat(timespec="seconds"),
                "heard": [{"device": w, "level": v} for v, w in bids],
                **why,
            }
        )
        _LOGGER.debug("Wake word heard by %s%s", bids, f" {why}" if why else "")


class Tap:
    """Measure the loudness of a stream while someone else reads it."""

    def __init__(self, stream: AsyncIterable[tuple[bytes, int]]) -> None:
        """Initialize."""
        self._stream = aiter(stream)
        self.loudness = Loudness()

    def __aiter__(self) -> Tap:
        """Return itself: reading may stop and go on."""
        return self

    async def __anext__(self) -> tuple[bytes, int]:
        """Return the next piece."""
        item = await anext(self._stream)
        self.loudness.add(item[0])
        return item


@callback
def screen_device(hass: HomeAssistant, entry: Any, display: str) -> str | None:
    """Return the device of a screen; its room is chosen in Home Assistant like that of any device."""
    if not (key := slugify(display)) or key == "studio_test":
        return None
    return dr.async_get(hass).async_get_or_create(
        config_entry_id=entry.entry_id,
        identifiers={(DOMAIN, f"screen_{key}")},
        name=f"Avatar {display}",
        manufacturer="Avatar",
        model="Screen",
    ).id


@callback
def room_of(hass: HomeAssistant, device_id: str | None) -> str | None:
    """Return the room of a device."""
    device = dr.async_get(hass).async_get(device_id) if device_id else None
    return dr.async_get_effective_area_id(hass, device) if device else None
