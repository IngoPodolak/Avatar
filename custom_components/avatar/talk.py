"""Live conversations for voice satellites without a screen, such as an Echo or Voice PE.

A satellite runs an assist pipeline: speech to text, conversation, text to speech. The three
entities of this integration share one Gemini Live conversation: the first passes on the
microphone, the second waits for the answer, the third plays the voice of Gemini.
"""

from __future__ import annotations

import asyncio
import base64
from collections.abc import AsyncGenerator, AsyncIterable
import itertools
import logging
import struct
import time
from typing import Any

from homeassistant.core import Context, HomeAssistant, callback
from homeassistant.helpers.device_registry import DeviceEntryType, DeviceInfo

from .const import DOMAIN
from .converse import persona
from .library import localize
from .live import LiveSession
from .mirror import Mirror, open_mirror

_LOGGER = logging.getLogger(__name__)
RATE = 24000
BYTES = RATE * 2
QUIET = 9  # Seconds without anyone speaking until the satellite stops listening
LONGEST = 45  # Seconds of noise in which Gemini understood nothing
REMEMBER = 300  # Seconds a conversation can be continued
ZERO, ONE, FILL = "\u200b", "\u200c", "\u2060"


def device_info(entry: Any) -> DeviceInfo:
    """Return the device all entities of the avatar belong to."""
    return DeviceInfo(
        identifiers={(DOMAIN, entry.entry_id)}, name="Avatar", entry_type=DeviceEntryType.SERVICE
    )


def mark(number: int) -> str:
    """Return the number of an answer as invisible text.

    It is long enough for Home Assistant to start playing at once instead of
    waiting for the whole answer.
    """
    return "".join(ONE if number >> i & 1 else ZERO for i in range(32)) + FILL * 40


def unmark(text: str) -> int | None:
    """Return the number of an answer from invisible text."""
    bits = [c for c in text[:80] if c in (ZERO, ONE)][:32]
    return sum(1 << i for i, c in enumerate(bits) if c == ONE) if len(bits) == 32 else None


def wav_header(rate: int = RATE) -> bytes:
    """Return the header of a sound whose length is not known yet."""
    return struct.pack(
        "<4sI4s4sIHHIIHH4sI", b"RIFF", 0xFFFFFFFF, b"WAVE", b"fmt ", 16, 1, 1,
        rate, rate * 2, 2, 16, b"data", 0xFFFFFFFF,
    )


class Turn:
    """One question and its answer."""

    _numbers = itertools.count(int(time.time()) & 0xFFFFFF)

    def __init__(self) -> None:
        """Initialize."""
        self.number = next(self._numbers) & 0xFFFFFFFF
        self.asked = self.said = self.error = ""
        self.sound: list[bytes] = []
        self.size = 0
        self.started = asyncio.Event()  # Gemini reacts
        self.done = asyncio.Event()
        self.news = asyncio.Event()
        self.bye = self.taken = False
        self.created = time.monotonic()
        self.mirror: Mirror | None = None
        self.words: list[tuple[int, str]] = []  # Text and the piece of sound it belongs to
        self.devices: list[str] = []

    def add(self, data: bytes) -> None:
        """Add a piece of the answer."""
        self.sound.append(data)
        self.size += len(data)
        self.started.set()
        self.news.set()

    def finish(self, error: str = "") -> None:
        """End the answer."""
        self.error = self.error or error
        for event in (self.done, self.started, self.news):
            event.set()

    async def play(self) -> AsyncGenerator[bytes]:
        """Return the sound as it arrives; silence keeps the line open while Gemini looks up."""
        if self.mirror:
            self.mirror.playing += 1
        try:
            async for data in self._play():
                yield data
        finally:
            if self.mirror:
                self._show(len(self.sound))
                self.mirror.spoken(self.number, self.size / BYTES)
                self.mirror.send({"type": "turn", "devices": self.devices})
                self.mirror.playing -= 1
                if self.mirror.ending:
                    self.mirror.end()

    def _show(self, at: int, data: bytes | None = None) -> None:
        """Let the TV speak the same words at the same time."""
        if not self.mirror:
            return
        while self.words and self.words[0][0] <= at:
            self.mirror.send({"type": "say", "text": self.words.pop(0)[1]})
        if data:
            self.mirror.sound(data)

    async def _play(self) -> AsyncGenerator[bytes]:
        yield wav_header()
        at, sent, start = 0, 0, time.monotonic()
        while True:
            self.news.clear()
            while at < len(self.sound):
                data = self.sound[at]
                if not at and self.mirror:
                    self.mirror.begin(self.number, sent > 0)
                self._show(at, data)
                at += 1
                sent += len(data)
                yield data
            if self.done.is_set():
                break
            try:
                async with asyncio.timeout(0.25):
                    await self.news.wait()
            except TimeoutError:
                if sent / BYTES - (time.monotonic() - start) < 0.3:
                    sent += BYTES // 4
                    # Silence in the middle of an answer also delays the lips
                    if at and self.mirror:
                        self.mirror.sound(bytes(BYTES // 4))
                    yield bytes(BYTES // 4)
        if not sent:
            yield bytes(BYTES // 5)


class Talk:
    """The conversation of one satellite."""

    def __init__(self, manager: Talks, key: str) -> None:
        """Initialize."""
        self.manager, self.key = manager, key
        self.hass = manager.hass
        self.live: LiveSession | None = None
        self.task: asyncio.Task[None] | None = None
        self.turn: Turn | None = None
        self.stale = False  # The rest of an answer nobody listens to any more
        self.ready = False
        self.used = time.monotonic()
        self.history: list[str] = []
        self.mirror: Mirror | None = None
        self._timer: asyncio.TimerHandle | None = None

    def begin(self, context: Context, device_id: str | None) -> Turn:
        """Start a question, on the open line if there is one."""
        self.used = time.monotonic()
        self._wait(None)
        if self.turn and not self.turn.done.is_set():
            self.stale = self.turn.started.is_set()
            self.turn.finish()
            if self.mirror:
                self.mirror.send({"type": "interrupted"})
        self.turn = turn = Turn()
        self.manager.turns[turn.number] = turn
        if self.live is None or self.task is None or self.task.done():
            self.stale = self.ready = False
            self.live = self.manager.session(self, context, device_id)
            self.task = self.hass.async_create_background_task(
                self.live.run(), "avatar live satellite"
            )
            self.mirror = open_mirror(self.hass, self.manager.manager, device_id)
            if self.mirror:
                self.mirror.satellite = self.manager.satellite_entity(self.key)
        turn.mirror = self.mirror
        return turn

    def end(self, forget: bool = False) -> None:
        """Hang up; what was said stays known for a while."""
        self._wait(None)
        if self.live:
            self.manager.log(self.live)
        if self.task:
            self.task.cancel()
        self.live = self.task = None
        self.ready = self.stale = False
        if self.turn:
            self.turn.finish()
        if self.mirror:
            self.mirror.end()
            self.mirror = None
        if forget:
            self.history.clear()

    def _wait(self, seconds: float | None) -> None:
        if self._timer:
            self._timer.cancel()
        self._timer = self.hass.loop.call_later(seconds, self.end) if seconds else None

    def _finish(self, turn: Turn, error: str = "") -> None:
        if turn.done.is_set():
            return
        turn.finish(error)
        self.used = time.monotonic()
        self.history += [f"Person: {turn.asked.strip()}", f"You: {turn.said.strip()}"]
        del self.history[:-12]
        _LOGGER.debug("Answer %s: %.1f s of sound", turn.number, turn.size / BYTES)
        if turn.bye or error:
            self.hass.loop.call_soon(self.end, turn.bye)
        else:
            # The answer is played slower than it arrives; then the person may speak again
            self._wait(turn.size / BYTES + 30)

    def _show(self, message: dict[str, Any]) -> None:
        if self.mirror:
            self.mirror.send(message)

    @callback
    def hear(self, live: LiveSession, message: dict[str, Any]) -> None:
        """Take what Gemini says."""
        if live is not self.live or (turn := self.turn) is None:
            return
        kind = message["type"]
        if kind == "ready":
            self.ready = True
            self._show(message)
        elif kind in ("error", "end"):
            code = message.get("code") or message.get("reason", "")
            if kind == "error":
                _LOGGER.warning("Live conversation of a satellite: %s %s", code, message.get("message"))
            if turn.done.is_set():
                self.end()
            else:
                self._finish(turn, code)
        elif kind == "interrupted":
            self.stale = False
        elif kind == "turn" and self.stale:
            self.stale = False
        elif turn.done.is_set():
            return
        elif kind == "user":
            turn.asked += message["text"]
            self._show(message)
        elif self.stale:
            return
        elif kind == "audio":
            turn.add(base64.b64decode(message["data"]))
        elif kind == "say":
            turn.said += message["text"]
            turn.words.append((len(turn.sound), message["text"]))
        elif kind == "tool":
            turn.started.set()
            self._show(message)
        elif kind == "bye":
            turn.bye = True
            self._show(message)
            turn.started.set()
            self.hass.loop.call_later(2.5, self._finish, turn)
        elif kind == "turn" and turn.started.is_set():
            turn.devices = message.get("devices") or []
            self._finish(turn)


class Talks:
    """All conversations with satellites."""

    def __init__(self, manager: Any) -> None:
        """Initialize."""
        self.manager, self.hass = manager, manager.hass
        self.talks: dict[str, Talk] = {}
        self.turns: dict[int, Turn] = {}
        self.known: dict[str, str] = {}  # Devices of conversations that are only a test

    def get(self, key: str) -> Talk:
        """Return the conversation, a new one if needed; forget old ones."""
        now = time.monotonic()
        for old, talk in list(self.talks.items()):
            if old != key and talk.task is None and now - talk.used > REMEMBER:
                del self.talks[old]
        for number, turn in list(self.turns.items()):
            if turn.done.is_set() and now - turn.created > REMEMBER:
                del self.turns[number]
        return self.talks.setdefault(key, Talk(self, key))

    def close(self) -> None:
        """Hang up everywhere."""
        for talk in self.talks.values():
            talk.end()

    def log(self, live: LiveSession) -> None:
        """Keep figures for finding faults, without content."""
        stats = {k: v for k, v in live.stats.items() if k != "first_audio"}
        self.manager.live_log.append({"satellite": True, **stats})

    def session(self, talk: Talk, context: Context, device_id: str | None) -> LiveSession:
        """Prepare a conversation as the avatar of the home."""
        manager = self.manager
        avatar = manager.config()["avatar"]
        prompt = manager.library.settings.get("persona", persona(manager.language))
        live = LiveSession(
            self.hass,
            lambda _: None,
            context,
            pipeline="",
            voice="Kore" if avatar.get("head") == "lady" else "Charon",
            model="",
            persona=prompt.replace("{name}", localize(avatar["name"], manager.language)),
            language=manager.language,
            history="\n".join(talk.history)[-4000:],
            device_id=device_id,
        )
        live.send = lambda message: talk.hear(live, message)
        return live

    def satellite(self, key: str) -> str | None:
        """Return the device of the satellite that holds a conversation: it knows its room."""
        if key in self.known:
            return self.known[key]
        component = self.hass.data.get("assist_satellite")
        for entity in getattr(component, "entities", None) or []:
            if getattr(entity, "_conversation_id", None) == key and entity.registry_entry:
                return entity.registry_entry.device_id
        return None

    def satellite_entity(self, key: str) -> str | None:
        """Return the satellite that holds a conversation."""
        component = self.hass.data.get("assist_satellite")
        for entity in getattr(component, "entities", None) or []:
            if getattr(entity, "_conversation_id", None) == key:
                return entity.entity_id
        return None

    async def listen(self, key: str, stream: AsyncIterable[bytes]) -> str | None:
        """Pass on the microphone until Gemini reacts; return the question.

        Gemini hears by itself when the person has finished.
        """
        talk = self.get(key)
        turn = talk.begin(Context(), self.satellite(key))
        assert talk.live
        live, loud, floor, start = talk.live, time.monotonic(), 400.0, time.monotonic()

        async def pump() -> None:
            nonlocal loud, floor
            async for chunk in stream:
                if turn.done.is_set():
                    return
                live.put(chunk)
                if len(chunk) > 1:
                    peak = max(memoryview(chunk[: len(chunk) // 2 * 2]).cast("h")[::4])
                    if peak > max(500, floor * 3):
                        loud = time.monotonic()
                    floor += (min(peak, 4000) - floor) * (0.2 if peak < floor else 0.005)
            # The satellite itself found the end: Gemini needs to hear silence for that
            for _ in range(40):
                live.put(bytes(2048))
                await asyncio.sleep(0.02)

        job = self.hass.async_create_background_task(pump(), "avatar satellite microphone")
        try:
            while not turn.started.is_set():
                try:
                    async with asyncio.timeout(0.3):
                        await turn.started.wait()
                except TimeoutError:
                    now = time.monotonic()
                    if not talk.ready:
                        loud = max(loud, now - 2) if now - start < 20 else 0
                    if now - loud > QUIET + (6 if turn.asked else 0) or (
                        now - start > LONGEST and not turn.asked
                    ):
                        break
        finally:
            job.cancel()
            live.put(b"")
        if turn.error and not turn.size:
            return None
        if not turn.started.is_set():
            talk.end()
            return ""
        return turn.asked.strip() or "…"

    async def answer(self, key: str, text: str, context: Context, device_id: str | None) -> Turn:
        """Return the answer that belongs to a question; ask it if it was typed."""
        talk = self.get(key)
        turn = talk.turn
        if turn is None or turn.taken or not turn.started.is_set():
            turn = talk.begin(context, device_id)
            turn.asked = text
            assert talk.live
            talk.live.put(text)
        turn.taken = True
        return turn
