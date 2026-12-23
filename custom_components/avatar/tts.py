"""Voice of live conversations of voice satellites."""

from __future__ import annotations

import asyncio
from collections.abc import AsyncGenerator
import contextlib
from typing import Any

from homeassistant.components import tts
from homeassistant.components.assist_pipeline import async_get_pipeline, async_get_pipelines
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError

from .stt import LANGUAGES
from .talk import device_info, unmark


async def async_setup_entry(hass: HomeAssistant, entry: Any, async_add_entities: Any) -> None:
    """Add the voice."""
    async_add_entities([LiveVoice(entry)])


class LiveVoice(tts.TextToSpeechEntity):
    """Plays what Gemini Live says; other texts are spoken by another voice of the home."""

    _attr_has_entity_name = True
    _attr_translation_key = "live"
    _attr_icon = "mdi:account-tie-voice"
    _attr_supported_languages = LANGUAGES

    def __init__(self, entry: Any) -> None:
        """Initialize."""
        self._entry = entry
        self._attr_unique_id = f"{entry.entry_id}_live_tts"
        self._attr_device_info = device_info(entry)
        self._attr_default_language = "de"

    async def async_stream_tts_audio(self, request: tts.TTSAudioRequest) -> tts.TTSAudioResponse:
        """Return the sound of the answer that a text stands for."""
        first = ""
        async for part in request.message_gen:
            first += part
            if len(first) >= 32:
                break
        turn = self._entry.runtime_data.talks.turns.get(unmark(first) or -1)
        if turn is None:
            return await self._other(first + "".join([p async for p in request.message_gen]))

        async def sound() -> AsyncGenerator[bytes]:
            async def rest() -> None:
                async for _ in request.message_gen:
                    pass

            job = asyncio.create_task(rest())
            try:
                async for data in turn.play():
                    yield data
            finally:
                job.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await job

        return tts.TTSAudioResponse("wav", sound())

    async def _other(self, text: str) -> tts.TTSAudioResponse:
        """Announcements on the satellite: speak them with the voice of another assistant."""
        for pipeline in (async_get_pipeline(self.hass), *async_get_pipelines(self.hass)):
            if pipeline.tts_engine and pipeline.tts_engine != self.entity_id:
                break
        else:
            raise HomeAssistantError("No other voice to speak a text")
        stream = tts.async_create_stream(
            self.hass,
            pipeline.tts_engine,
            pipeline.tts_language,
            {"voice": pipeline.tts_voice} if pipeline.tts_voice else None,
        )
        stream.async_set_message(text.strip() or "…")
        return tts.TTSAudioResponse(stream.extension, stream.async_stream_result())
