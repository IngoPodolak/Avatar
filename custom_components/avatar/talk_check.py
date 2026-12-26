"""Try a live conversation the way a voice satellite holds it."""

from __future__ import annotations

import asyncio
from collections.abc import AsyncGenerator
import time
from typing import Any

from homeassistant.components import stt, tts
from homeassistant.components.assist_pipeline import async_pipeline_from_audio_stream
from homeassistant.core import Context


async def async_talk_check(manager: Any, pipeline: str, sentences: list[str], device_id: str = "") -> list[dict[str, Any]]:
    """Speak the sentences into the pipeline and measure the answers; an empty one is silence.

    With a device the conversation takes place in its room, and the TV there shows it.
    """
    hass, conversation, out = manager.hass, f"avatar check {time.monotonic_ns()}", []
    if device_id:
        manager.talks.known = {conversation: device_id}
    for text in sentences:
        sound = await manager.async_sound(text) if text else b""
        start, result = time.monotonic(), {"asked": text}
        spoken: dict[str, float] = {}
        jobs: list[asyncio.Task[None]] = []
        chunks = [sound[i : i + 1024] for i in range(0, len(sound), 1024)]

        async def microphone(chunks: list[bytes] = chunks, spoken: dict[str, float] = spoken) -> AsyncGenerator[bytes]:
            for chunk in chunks:
                yield chunk
                await asyncio.sleep(0.032)
            spoken["at"] = time.monotonic()
            while True:
                yield bytes(1024)
                await asyncio.sleep(0.032)

        async def play(token: str, result: dict[str, Any] = result, spoken: dict[str, float] = spoken) -> None:
            size = 0
            if stream := tts.async_get_stream(hass, token):
                async for data in stream.async_stream_result():
                    if not size:
                        result["sound_after_ms"] = round((time.monotonic() - spoken.get("at", 0)) * 1000)
                    size += len(data)
            result["sound_bytes"] = size

        tokens: list[str] = []

        def event(item: Any, result: dict[str, Any] = result, tokens: list[str] = tokens, jobs: list = jobs, start: float = start) -> None:
            data = item.data or {}
            kind = str(item.type)
            if kind == "run-start" and data.get("tts_output"):
                tokens.append(data["tts_output"]["token"])
            elif kind == "stt-end":
                result["heard"] = data["stt_output"]["text"]
            elif kind == "intent-progress" and data.get("tts_start_streaming") and tokens:
                result["streamed"] = True
                jobs.append(hass.async_create_task(play(tokens[0])))
            elif kind == "intent-end":
                answer = data["intent_output"]
                result["answer"] = answer["response"]["speech"].get("plain", {}).get("speech")
                result["continues"] = answer["continue_conversation"]
                result["conversation"] = answer["conversation_id"]
            elif kind == "tts-end" and not jobs and tokens:
                jobs.append(hass.async_create_task(play(tokens[0])))
            elif kind == "error":
                result["error"] = data.get("code")
                result["error_after_s"] = round(time.monotonic() - start, 1)

        try:
            async with asyncio.timeout(100):
                await async_pipeline_from_audio_stream(
                    hass,
                    context=Context(),
                    event_callback=event,
                    stt_metadata=stt.SpeechMetadata(
                        language="",
                        format=stt.AudioFormats.WAV,
                        codec=stt.AudioCodecs.PCM,
                        bit_rate=stt.AudioBitRates.BITRATE_16,
                        sample_rate=stt.AudioSampleRates.SAMPLERATE_16000,
                        channel=stt.AudioChannels.CHANNEL_MONO,
                    ),
                    stt_stream=microphone(),
                    pipeline_id=pipeline,
                    conversation_id=conversation,
                    device_id=device_id or None,
                )
                await asyncio.gather(*jobs)
        except Exception as err:  # noqa: BLE001
            result["failed"] = f"{type(err).__name__}: {err}"[:300]
        conversation = result.pop("conversation", conversation)
        out.append(result)
    return out
