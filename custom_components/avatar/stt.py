"""Hearing for live conversations of voice satellites."""

from __future__ import annotations

from collections.abc import AsyncIterable
from typing import Any

from homeassistant.components import stt
from homeassistant.core import HomeAssistant
from homeassistant.helpers import chat_session
from homeassistant.util.ulid import ulid_now

from .talk import device_info

LANGUAGES = ["de", "en", "es", "fr", "it", "nl", "pl", "pt", "sv", "tr"]


async def async_setup_entry(hass: HomeAssistant, entry: Any, async_add_entities: Any) -> None:
    """Add the hearing."""
    async_add_entities([LiveHearing(entry)])


class LiveHearing(stt.SpeechToTextEntity):
    """Passes the microphone on to Gemini Live."""

    _attr_has_entity_name = True
    _attr_should_poll = False
    _attr_translation_key = "live"
    _attr_icon = "mdi:ear-hearing"

    def __init__(self, entry: Any) -> None:
        """Initialize."""
        self._entry = entry
        self._attr_unique_id = f"{entry.entry_id}_live_stt"
        self._attr_device_info = device_info(entry)

    supported_languages = LANGUAGES
    supported_formats = [stt.AudioFormats.WAV]
    supported_codecs = [stt.AudioCodecs.PCM]
    supported_bit_rates = [stt.AudioBitRates.BITRATE_16]
    supported_sample_rates = [stt.AudioSampleRates.SAMPLERATE_16000]
    supported_channels = [stt.AudioChannels.CHANNEL_MONO]

    @property
    def audio_processing(self) -> stt.SpeechAudioProcessing:
        """Gemini hears the end of a sentence better than a fixed pause."""
        return stt.SpeechAudioProcessing(
            requires_external_vad=False,
            prefers_auto_gain_enabled=True,
            prefers_noise_reduction_enabled=True,
        )

    async def async_process_audio_stream(
        self, metadata: stt.SpeechMetadata, stream: AsyncIterable[bytes]
    ) -> stt.SpeechResult:
        """Listen until Gemini answers."""
        session = chat_session.current_session.get()
        text = await self._entry.runtime_data.talks.listen(
            session.conversation_id if session else ulid_now(), stream
        )
        if text is None:
            return stt.SpeechResult(None, stt.SpeechResultState.ERROR)
        return stt.SpeechResult(text, stt.SpeechResultState.SUCCESS)
