"""Speak with Gemini Live through the user's Google Gemini integration.

The browser sends microphone audio to Home Assistant, Home Assistant talks to Google.
The API key never leaves the server, and tools are those of the configured agent.
"""

from __future__ import annotations

import asyncio
import base64
from collections.abc import Callable
import contextlib
import datetime as dt
import inspect
import logging
import time
from typing import Any

from homeassistant.components import conversation
from homeassistant.components.assist_pipeline import async_get_pipeline
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import Context, HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import chat_session, entity_registry as er, llm

from .converse import find_devices, result_targets

_LOGGER = logging.getLogger(__name__)
GOOGLE = "google_generative_ai_conversation"
# Newest first; what the account offers decides
MODELS = (
    "gemini-3.8-live",
    "gemini-3.1-flash-live-preview",
    "gemini-2.5-flash-native-audio-preview-12-2025",
)
# These models only know tools that wait for their result
SEQUENTIAL = ("gemini-2.5", "gemini-3.1")
MAX_SECONDS = 30 * 60
END = "end_conversation"
END_TOOL = {
    "name": END,
    "description": "Ends this conversation and hides the avatar. Call it when the person says "
    "goodbye, thanks you without another request, or says that the conversation is over.",
}
LIVE_PROMPT = {
    "de": "Dies ist ein gesprochenes Live-Gespräch auf Deutsch. Sprich mit tiefer, ruhiger Stimme. "
    "Fasse dich kurz. Bestätige eine Aktion erst, wenn das Werkzeug Erfolg gemeldet hat. "
    "Verabschiedet sich die Person, bedankt sie sich ohne weiteren Wunsch oder sagt sie, dass das "
    "Gespräch zu Ende ist, dann verabschiede dich in höchstens fünf Wörtern und rufe "
    "end_conversation auf. Bevor du im Verlauf oder im Internet nachsiehst, sage kurz, dass du nachsiehst.",
    "en": "This is a live spoken conversation in English. Speak with a deep, calm voice. "
    "Keep it short. Confirm an action only after the tool reported success. "
    "If the person says goodbye, thanks you without another request or says the conversation is "
    "over, say goodbye in at most five words and call end_conversation. Before you look into the history or the internet, briefly say so.",
}


class LiveError(HomeAssistantError):
    """Live cannot be used; code tells the screen why."""

    def __init__(self, code: str, message: str = "") -> None:
        """Initialize."""
        super().__init__(message or code)
        self.code = code


def _account(hass: HomeAssistant, pipeline_id: str | None) -> tuple[Any, dict[str, Any]]:
    """Return the Gemini client and the settings of the agent."""
    entries = [
        e
        for e in hass.config_entries.async_entries(GOOGLE)
        if e.state is ConfigEntryState.LOADED and getattr(e.runtime_data, "aio", None)
    ]
    if not entries:
        raise LiveError("no_google")
    agent = async_get_pipeline(hass, pipeline_id or None).conversation_engine
    item = er.async_get(hass).async_get(agent or "")
    for entry in entries:
        agents = {
            k: s for k, s in entry.subentries.items() if s.subentry_type == "conversation"
        }
        if item and item.config_subentry_id in agents:
            return entry.runtime_data, dict(agents[item.config_subentry_id].data)
    first = entries[0]
    for sub in first.subentries.values():
        if sub.subentry_type == "conversation":
            return first.runtime_data, dict(sub.data)
    return first.runtime_data, {}


async def async_live_models(client: Any) -> list[str]:
    """Return the Live models this account offers, best first."""
    found: list[str] = []
    async for model in await client.aio.models.list(config={"page_size": 200}):
        name = (model.name or "").removeprefix("models/")
        if "bidiGenerateContent" in (model.supported_actions or []) and not any(
            word in name for word in ("translat", "transcri", "image")
        ):
            found.append(name)
    known = [m for m in MODELS if m in found]
    return known + sorted((m for m in found if m not in known), reverse=True)


async def _allowed_apis(
    hass: HomeAssistant, wanted: str | list[str] | None, context: Context
) -> list[str] | None:
    """Leave out what only administrators may use.

    Nobody is logged in at a voice satellite. Home Assistant would refuse the whole conversation
    if the agent may also manage the system, so the satellite only controls devices.
    """
    if not wanted:
        return None
    wanted = [wanted] if isinstance(wanted, str) else list(wanted)
    user = await hass.auth.async_get_user(context.user_id) if context.user_id else None
    if user and user.is_admin:
        return wanted
    closed = {api.id for api in llm.async_get_apis(hass) if getattr(api, "requires_admin", False)}
    return [api for api in wanted if api not in closed] or None


class LiveSession:
    """One live conversation of one screen."""

    def __init__(
        self,
        hass: HomeAssistant,
        send: Callable[[dict[str, Any]], None],
        context: Context,
        *,
        pipeline: str,
        voice: str,
        model: str,
        persona: str,
        language: str,
        history: str = "",
        device_id: str | None = None,
    ) -> None:
        """Initialize."""
        self.history, self.device_id = history, device_id
        self.hass, self.send, self.context = hass, send, context
        self.pipeline, self.voice, self.model = pipeline, voice, model
        self.persona, self.language = persona, language
        self.inbox: asyncio.Queue[bytes | str] = asyncio.Queue(maxsize=400)
        self.handle: str | None = None
        self.spoken = ""
        self.asked = ""
        self.targets: list[str] = []
        self.tools: set[asyncio.Task[None]] = set()
        self.api: llm.APIInstance | None = None
        self.stats = {"first_audio": 0.0, "bytes": 0, "mic_bytes": 0, "mic_peak": 0, "heard": 0}

    def put(self, item: bytes | str) -> None:
        """Queue microphone audio or typed text; drop audio if the line is stuck."""
        if isinstance(item, bytes) and len(item) > 1:
            self.stats["mic_bytes"] += len(item)
            samples = memoryview(item[: len(item) // 2 * 2]).cast("h")
            self.stats["mic_peak"] = max(self.stats["mic_peak"], max(samples[::8]))
        elif isinstance(item, str):
            self.asked = item
        if self.inbox.full():
            if isinstance(item, bytes):
                return
            self.inbox.get_nowait()
        self.inbox.put_nowait(item)

    async def run(self) -> None:
        """Hold the conversation until it is cancelled."""
        try:
            async with asyncio.timeout(MAX_SECONDS):
                await self._run()
            self.send({"type": "end", "reason": "closed"})
        except TimeoutError:
            self.send({"type": "end", "reason": "time"})
        except LiveError as err:
            self.send({"type": "error", "code": err.code, "message": str(err)})
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning("Gemini Live ended: %s", err)
            code = getattr(err, "code", None) or getattr(err, "status_code", None)
            reason = "quota" if code in (429, 1011) and "quota" in str(err).lower() else "failed"
            self.send({"type": "error", "code": reason, "message": str(err)[:300]})
        finally:
            for task in self.tools:
                task.cancel()

    async def _run(self) -> None:
        client, options = _account(self.hass, self.pipeline)
        config = await self._config(options)
        models = [self.model] if self.model else await async_live_models(client)
        if not models:
            raise LiveError("no_model")
        last: Exception | None = None
        for model in models[:3]:
            try:
                await self._talk(client, model, config)
                return
            except _NotOpened as err:
                last = err.__cause__
                _LOGGER.info("Gemini Live model %s cannot be used: %s", model, last)
        raise last or LiveError("no_model")

    async def _config(self, options: dict[str, Any]) -> dict[str, Any]:
        """Use prompt and tools of the configured agent."""
        user_input = conversation.ConversationInput(
            text="",
            context=self.context,
            conversation_id=None,
            device_id=self.device_id,
            satellite_id=None,
            language=self.language,
            agent_id=GOOGLE,
        )
        # Older versions do not know the owner of a conversation
        known = inspect.signature(chat_session.async_get_chat_session).parameters
        owner = {"context": self.context} if "context" in known else {}
        with (
            chat_session.async_get_chat_session(self.hass, None, **owner) as session,
            conversation.async_get_chat_log(self.hass, session) as chat_log,
        ):
            extra = f"{self.persona}\n{LIVE_PROMPT.get(self.language, LIVE_PROMPT['en'])}"
            if self.history:
                extra += f"\nSo far in this conversation:\n{self.history}"
            try:
                await chat_log.async_provide_llm_data(
                    user_input.as_llm_context(GOOGLE),
                    await _allowed_apis(self.hass, options.get("llm_hass_api"), self.context),
                    options.get("prompt"),
                    extra,
                )
            except conversation.ConverseError as err:
                raise LiveError("tools", str(err)) from err
            prompt = chat_log.content[0].content
            self.api = chat_log.llm_api
        config: dict[str, Any] = {
            "response_modalities": ["AUDIO"],
            "system_instruction": prompt,
            "speech_config": {
                "voice_config": {"prebuilt_voice_config": {"voice_name": self.voice}}
            },
            "input_audio_transcription": {},
            "output_audio_transcription": {},
            "context_window_compression": {"sliding_window": {}},
        }
        return config

    def _tools(self, model: str) -> list[dict[str, Any]]:
        """Describe the tools of Home Assistant for Gemini."""
        wait = {} if model.startswith(SEQUENTIAL) else {"behavior": "BLOCKING"}
        declarations: list[dict[str, Any]] = [{**END_TOOL, **wait}]
        if not self.api or not self.api.tools:
            return [{"function_declarations": declarations}]
        from homeassistant.components.google_generative_ai_conversation import (  # noqa: PLC0415
            entity as google,
        )

        for tool in self.api.tools:
            made = google._format_tool(tool, self.api.custom_serializer)  # noqa: SLF001
            for item in made.function_declarations or []:
                declarations.append({**item.model_dump(exclude_none=True), **wait})
        return [{"function_declarations": declarations}]

    async def _talk(self, client: Any, model: str, config: dict[str, Any]) -> None:
        """Connect, and connect again when Google renews the line."""
        opened = False
        while True:
            full = {
                **config,
                "session_resumption": {"handle": self.handle} if self.handle else {},
            }
            if tools := self._tools(model):
                full["tools"] = tools
            renew = asyncio.Event()
            line = client.aio.live.connect(model=model, config=full)
            try:
                session = await line.__aenter__()
            except Exception as err:
                if opened:
                    raise
                raise _NotOpened from err
            try:
                if not opened:
                    self.send({"type": "ready", "model": model, "rate": 24000})
                opened = True
                jobs = {
                    asyncio.create_task(self._up(session)),
                    asyncio.create_task(self._down(session, renew)),
                    asyncio.create_task(renew.wait()),
                }
                try:
                    done, _ = await asyncio.wait(jobs, return_when=asyncio.FIRST_COMPLETED)
                finally:
                    for job in jobs:
                        job.cancel()
                    await asyncio.gather(*jobs, return_exceptions=True)
                if not renew.is_set():
                    for job in done:
                        job.result()
                    return
            finally:
                with contextlib.suppress(Exception):
                    await line.__aexit__(None, None, None)
            if not self.handle:
                return

    async def _up(self, session: Any) -> None:
        """Pass on what the person says or types."""
        while True:
            item = await self.inbox.get()
            if isinstance(item, str):
                await session.send_realtime_input(text=item)
            elif not item:
                await session.send_realtime_input(audio_stream_end=True)
            else:
                await session.send_realtime_input(
                    audio={"data": item, "mime_type": "audio/pcm;rate=16000"}
                )

    async def _down(self, session: Any, renew: asyncio.Event) -> None:
        """Pass on what Gemini says."""
        while True:
            got = False
            async for message in session.receive():
                got = True
                self._message(session, message, renew)
            if not got:
                return

    def _message(self, session: Any, message: Any, renew: asyncio.Event) -> None:
        if (update := message.session_resumption_update) and update.resumable:
            self.handle = update.new_handle or self.handle
        if message.tool_call:
            for call in message.tool_call.function_calls or []:
                task = self.hass.async_create_task(self._call(session, call))
                self.tools.add(task)
                task.add_done_callback(self.tools.discard)
        if content := message.server_content:
            if content.interrupted:
                self.spoken, self.targets, self.asked = "", [], ""
                self.send({"type": "interrupted"})
            if content.input_transcription and content.input_transcription.text:
                self.asked += content.input_transcription.text
                self.stats["heard"] += 1
                self.send({"type": "user", "text": content.input_transcription.text})
            for part in (content.model_turn.parts or []) if content.model_turn else []:
                if part.inline_data and part.inline_data.data:
                    self.stats["first_audio"] = self.stats["first_audio"] or time.monotonic()
                    self.stats["bytes"] += len(part.inline_data.data)
                    data = base64.b64encode(part.inline_data.data).decode()
                    self.send({"type": "audio", "data": data})
            if content.output_transcription and content.output_transcription.text:
                self.spoken += content.output_transcription.text
                self.send({"type": "say", "text": content.output_transcription.text})
            if content.turn_complete:
                devices = find_devices(self.hass, self.targets, self.spoken, self.asked)
                self.send({"type": "turn", "devices": devices})
                self.spoken, self.targets, self.asked = "", [], ""
        if message.go_away:
            renew.set()

    async def _call(self, session: Any, call: Any) -> None:
        """Run a tool of Home Assistant."""
        if call.name == END:
            self.send({"type": "bye"})
            with contextlib.suppress(Exception):
                await session.send_tool_response(
                    function_responses=[
                        {"id": call.id, "name": END, "response": {"result": "ok"}}
                    ]
                )
            return
        self.send({"type": "tool", "name": call.name})
        try:
            assert self.api
            args = clean_args(dict(call.args or {}))
            result = await self.api.async_call_tool(
                llm.ToolInput(tool_name=call.name, tool_args=args)
            )
            data = getattr(result, "data", result)
            self.targets += result_targets(data)
            response = plain(dict(data))
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning("Tool %s failed: %s", call.name, err)
            response = {"error": type(err).__name__, "error_text": str(err)}
        with contextlib.suppress(Exception):
            await session.send_tool_response(
                function_responses=[{"id": call.id, "name": call.name, "response": response}]
            )


def clean_args(args: dict[str, Any]) -> dict[str, Any]:
    """Undo the escaping some models add, in the way this version of Home Assistant does it; 2027.1 no longer does."""
    from homeassistant.components.google_generative_ai_conversation import (  # noqa: PLC0415
        entity as google,
    )

    decode = getattr(google, "_escape_decode", None)
    return decode(args) if decode else args


def plain(value: Any) -> Any:
    """Turn dates and times into text, JSON does not know them."""
    if isinstance(value, (dt.time, dt.date)):
        return value.isoformat()
    if isinstance(value, (list, tuple)):
        return [plain(item) for item in value]
    if isinstance(value, dict):
        return {key: plain(item) for key, item in value.items()}
    return value


async def async_search(client: Any, question: str, system: str) -> tuple[str, list[str]]:
    """Search the internet with a Live model; Google offers this without paying.

    A line of its own: neither the home nor the conversation is part of it.
    """
    global _SEARCHER  # noqa: PLW0603
    models = await async_live_models(client)
    # The model that worked last, then the ones whose free search is documented
    order = [_SEARCHER, *(m for m in models if m.startswith("gemini-3.1")), *models]
    last: Exception | None = None
    for model in dict.fromkeys(m for m in order if m in models):
        text, sources = "", []
        try:
            async with (
                asyncio.timeout(20),
                client.aio.live.connect(
                    model=model,
                    config={
                        "response_modalities": ["AUDIO"],
                        "system_instruction": system,
                        "tools": [{"google_search": {}}],
                        "output_audio_transcription": {},
                    },
                ) as session,
            ):
                await session.send_realtime_input(text=question)
                async for message in session.receive():
                    if not (content := message.server_content):
                        continue
                    if content.output_transcription and content.output_transcription.text:
                        text += content.output_transcription.text
                    if info := content.grounding_metadata:
                        sources += [
                            c.web.title for c in info.grounding_chunks or [] if c.web and c.web.title
                        ]
        except Exception as err:  # noqa: BLE001
            _LOGGER.info("Internet search with %s failed: %s", model, err)
            last = err
            if not text:
                continue
        if text.strip():
            _SEARCHER = model
            return text.strip(), list(dict.fromkeys(sources))[:5]
    raise last or LiveError("no_model")


_SEARCHER = ""


class _NotOpened(Exception):
    """The model refused the connection."""


async def async_check(
    hass: HomeAssistant, session: LiveSession, text: str, audio: bytes | None = None
) -> dict[str, Any]:
    """Say one sentence to Gemini Live, typed or as sound, and measure the answer."""
    out: dict[str, Any] = {"ok": False, "text": "", "model": "", "devices": []}
    done = asyncio.Event()
    start = time.monotonic()

    async def speak() -> None:
        """Send the sound as fast as a microphone would, then silence."""
        for start_at in range(0, len(audio), 2048):
            session.put(audio[start_at : start_at + 2048])
            await asyncio.sleep(0.064)
        out["asked"] = time.monotonic()
        while not done.is_set():
            session.put(bytes(2048))
            await asyncio.sleep(0.064)

    def listen(message: dict[str, Any]) -> None:
        kind = message["type"]
        if kind == "ready":
            out["model"] = message["model"]
            out["connect_ms"] = round((time.monotonic() - start) * 1000)
            out["asked"] = time.monotonic()
            if audio:
                hass.async_create_background_task(speak(), "avatar live check audio")
            else:
                session.put(text)
        elif kind == "user":
            out["heard"] = out.get("heard", "") + message["text"]
        elif kind == "say":
            out["text"] += message["text"]
        elif kind == "turn" and (session.stats["bytes"] or out["text"]):
            out["ok"] = True
            out["devices"] = message["devices"]
            done.set()
        elif kind in ("error", "end"):
            out.setdefault("error", message.get("code") or message.get("reason"))
            out["message"] = message.get("message", "")
            done.set()

    session.send = listen
    task = hass.async_create_background_task(session.run(), "avatar live check")
    try:
        async with asyncio.timeout(40):
            await done.wait()
    except TimeoutError:
        out["error"] = "timeout"
    finally:
        task.cancel()
    asked = out.pop("asked", None)
    if asked and session.stats["first_audio"]:
        out["answer_ms"] = round((session.stats["first_audio"] - asked) * 1000)
    out["seconds"] = round(session.stats["bytes"] / 48000, 1)
    out["tools"] = len(session.api.tools) if session.api else 0
    return out
