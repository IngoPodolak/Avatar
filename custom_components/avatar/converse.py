"""Talk to the user's Assist agent and find the devices an answer is about."""

from __future__ import annotations

import re
from typing import Any

from homeassistant.components import conversation
from homeassistant.components.assist_pipeline import async_get_pipeline
from homeassistant.components.homeassistant.exposed_entities import async_should_expose
from homeassistant.core import Context, HomeAssistant

CONTROLS = (
    "light", "switch", "fan", "cover", "climate", "media_player", "input_boolean",
    "vacuum", "lock", "humidifier",
)
MAX_DEVICES = 4
PERSONA = {
    "de": (
        "Du sprichst als {name}, der Butler dieses Hauses: höflich, trocken, mit "
        "feinem Humor, nie albern. Sieze die Bewohner. Antworte in ein bis zwei kurzen, "
        "gut sprechbaren Sätzen. Nutze keine Aufzählungen, kein Markdown und keine "
        "Emojis. Die Auskunft kommt zuerst, eine Pointe nur, wenn sie passt."
    ),
    "en": (
        "You speak as {name}, the butler of this house: polite, dry, with subtle "
        "humour, never silly. Answer in one or two short sentences that are easy to "
        "say aloud. Use no lists, no Markdown and no emojis. The information comes "
        "first, a punchline only when it fits."
    ),
}


def persona(language: str) -> str:
    """Return the default character description."""
    return PERSONA.get(language, PERSONA["en"])


def sentences(text: str) -> list[str]:
    """Turn an answer into plain sentences that can be spoken."""
    text = re.sub(r"```.*?```", " ", text, flags=re.S)
    text = re.sub(r"!?\[([^\]]*)\]\([^)]*\)", r"\1", text)
    text = re.sub(r"https?://\S+", " ", text)
    text = re.sub(r"(?m)^\s*(?:[-*•]|#+|\d+\.)\s+", "", text)
    text = re.sub(r"[*_`~|<>]", "", text)
    text = re.sub("[\U0001f000-\U0001faff\u2600-\u27bf\ufe0f\u200d]", "", text)
    out: list[str] = []
    for block in text.splitlines():
        if block := re.sub(r"\s+", " ", block).strip():
            # A dot after a number ("20. Dezember") does not end a sentence
            out += re.split(r"(?<=[^\d\s][.!?…])\s+(?=[A-ZÄÖÜ0-9„\"])", block)
    return out


def find_devices(hass: HomeAssistant, ids: list[str], text: str) -> list[str]:
    """Return controllable devices from results, else those named in the text."""

    def usable(entity_id: str) -> bool:
        return (
            entity_id.split(".")[0] in CONTROLS
            and hass.states.get(entity_id) is not None
            and async_should_expose(hass, conversation.DOMAIN, entity_id)
        )

    if found := [i for i in dict.fromkeys(ids) if usable(i)]:
        return found[:MAX_DEVICES]
    hits: list[tuple[int, str]] = []
    rest = text.lower()
    states = [s for s in hass.states.async_all(CONTROLS) if len(s.name) > 3]
    for state in sorted(states, key=lambda s: -len(s.name)):
        match = re.search(rf"(?<!\w){re.escape(state.name.lower())}(?!\w)", rest)
        if match and usable(state.entity_id):
            hits.append((match.start(), state.entity_id))
            rest = rest[: match.start()] + " " * len(match[0]) + rest[match.end() :]
    return [i for _, i in sorted(hits)][:MAX_DEVICES]


async def async_ask(
    hass: HomeAssistant,
    text: str,
    conversation_id: str | None,
    context: Context,
    pipeline_id: str | None,
    prompt: str | None,
) -> dict[str, Any]:
    """Ask the agent of an Assist pipeline."""
    pipeline = async_get_pipeline(hass, pipeline_id or None)
    language = pipeline.conversation_language
    if not language or language == "*":
        language = pipeline.language
    logs: dict[str, list[str]] = {}

    def collect(log_id: str, _event: Any, data: dict[str, Any]) -> None:
        content = data.get("content")
        if isinstance(content, dict) and content.get("role") == "tool_result":
            logs.setdefault(log_id, []).extend(result_targets(content.get("tool_result")))

    unsubscribe = _subscribe(hass, collect)
    try:
        agents = [pipeline.conversation_engine]
        local = conversation.HOME_ASSISTANT_AGENT
        if getattr(pipeline, "prefer_local_intents", False) and agents[0] != local:
            agents.insert(0, local)
        for agent in agents:
            result = await conversation.async_converse(
                hass, text, conversation_id, context, language, agent,
                extra_system_prompt=prompt or None,
            )
            response = result.response.as_dict()
            if response["response_type"] != "error":
                break
    finally:
        unsubscribe()
    speech = response.get("speech", {}).get("plain", {}).get("speech") or ""
    ids = result_targets(response) + logs.get(result.conversation_id or "", [])
    return {
        "text": speech,
        "conversation_id": result.conversation_id,
        "continue": bool(result.continue_conversation),
        "devices": find_devices(hass, ids, speech),
        "pipeline": pipeline,
    }


def result_targets(response: Any) -> list[str]:
    """Return the entities of an intent response."""
    data = response.get("data") if isinstance(response, dict) else None
    success = data.get("success") if isinstance(data, dict) else None
    return [
        t["id"]
        for t in success or []
        if isinstance(t, dict) and t.get("type") == "entity" and t.get("id")
    ]


def _subscribe(hass: HomeAssistant, listener: Any) -> Any:
    """Listen to tool results; older versions do not offer this."""
    try:
        from homeassistant.components.conversation.chat_log import (  # noqa: PLC0415
            async_subscribe_chat_logs,
        )
    except ImportError:
        return lambda: None
    return async_subscribe_chat_logs(hass, listener)
