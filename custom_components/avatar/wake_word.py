"""Wake word that only wakes the device that heard the person best."""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterable
import itertools
from typing import Any

from homeassistant.components import wake_word
from homeassistant.core import HomeAssistant

from .rooms import Tap
from .talk import device_info


async def async_setup_entry(hass: HomeAssistant, entry: Any, async_add_entities: Any) -> None:
    """Add the wake word detection."""
    async_add_entities([NearestWakeWord(entry)])


class NearestWakeWord(wake_word.WakeWordDetectionEntity):
    """Asks another detection, e.g. openWakeWord, and then compares the devices."""

    _attr_has_entity_name = True
    _attr_translation_key = "nearest"
    _attr_icon = "mdi:home-sound-in"
    _numbers = itertools.count(1)

    def __init__(self, entry: Any) -> None:
        """Initialize."""
        self._entry = entry
        self._attr_unique_id = f"{entry.entry_id}_wake_word"
        self._attr_device_info = device_info(entry)

    def _engines(self) -> list[wake_word.WakeWordDetectionEntity]:
        """Return the detections that really listen."""
        component = self.hass.data.get("wake_word")
        found = [
            e
            for e in getattr(component, "entities", None) or []
            if not isinstance(e, NearestWakeWord) and e.available
        ]
        return sorted(found, key=lambda e: e.entity_id)

    async def get_supported_wake_words(self) -> list[wake_word.WakeWord]:
        """Return the words of all detections."""
        words: dict[str, wake_word.WakeWord] = {}
        for engine in self._engines():
            for word in await engine.get_supported_wake_words():
                words.setdefault(word.id, word)
        return list(words.values())

    async def _engine(self, word: str | None) -> wake_word.WakeWordDetectionEntity | None:
        engines = self._engines()
        for engine in engines:
            if word in {w.id for w in await engine.get_supported_wake_words()}:
                return engine
        return engines[0] if engines else None

    def _satellite(self) -> str | None:
        """Return the device whose sound is examined here: its pipeline is the running task."""
        task, component = asyncio.current_task(), self.hass.data.get("assist_satellite")
        for entity in getattr(component, "entities", None) or []:
            if getattr(entity, "_pipeline_task", None) is task and entity.registry_entry:
                return entity.registry_entry.device_id
        return None

    async def _async_process_audio_stream(
        self, stream: AsyncIterable[tuple[bytes, int]], wake_word_id: str | None
    ) -> wake_word.DetectionResult | None:
        """Listen until this device heard the word better than all others."""
        # After a restart the real detection may appear a little later
        for _ in range(10):
            if engine := await self._engine(wake_word_id):
                break
            await asyncio.sleep(1)
        else:
            return None
        manager, tap = self._entry.runtime_data, Tap(stream)
        referee, who = manager.referee, f"satellite {next(self._numbers)}"
        referee.streams += 1
        try:
            while result := await engine.async_process_audio_stream(tap, wake_word_id):
                if manager.film_in(self._satellite()):
                    # The word probably came from the TV: listen on without any reaction
                    referee.ignore(who, tap.loudness.level)
                    continue
                others = referee.streams - 1 + manager.ears
                if await referee.bid(who, tap.loudness.level, others):
                    return result
        finally:
            referee.streams -= 1
        return None
