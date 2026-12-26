"""Talk to the user's Assist agent and find the devices an answer is about."""

from __future__ import annotations

import re
from typing import Any

from homeassistant.components import conversation
from homeassistant.components.assist_pipeline import async_get_pipeline
from homeassistant.components.homeassistant.exposed_entities import async_should_expose
from homeassistant.core import Context, HomeAssistant
from homeassistant.helpers import (
    area_registry as ar,
    device_registry as dr,
    entity_registry as er,
)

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


# Words that tell which kind of device a conversation is about
TOPICS = {
    "light": r"licht|lampe|leucht|beleucht|\blights?\b|lamp",
    "cover": r"roll(?:l)?[aä]den|rollo|jalousie|markise|\bcovers?\b|blind|shutter",
    "climate": r"heizung|heizen|klimaanlage|thermostat|heating|air condition",
    "media_player": r"musik|fernseh|lautsprecher|\btv\b|radio|music|speaker",
    "vacuum": r"saug|vacuum",
    "fan": r"ventilator|lüfter|\bfans?\b",
    "switch": r"steckdose|schalter|\bplugs?\b|\bswitch",
    "lock": r"schloss|verriegel|abgeschlossen|\block",
}


def find_devices(
    hass: HomeAssistant, ids: list[str], text: str, question: str = ""
) -> list[str]:
    """Return controllable devices from results, else those the text is about."""

    def usable(entity_id: str) -> bool:
        state = hass.states.get(entity_id)
        return (
            entity_id.split(".")[0] in CONTROLS
            and state is not None
            and state.state not in ("unavailable", "unknown")
            and async_should_expose(hass, conversation.DOMAIN, entity_id)
        )

    if found := [i for i in dict.fromkeys(ids) if usable(i)]:
        return found[:MAX_DEVICES]
    rest = text.lower()
    about = f"{question} {text}".lower()
    topics = [d for d, words in TOPICS.items() if re.search(words, about)]
    areas = {a.name.lower(): a.id for a in ar.async_get(hass).async_list_areas()}
    hits: list[tuple[int, int, str]] = []

    def cut(name: str) -> int | None:
        """Find a name once and take it out of the text."""
        nonlocal rest
        match = re.search(rf"(?<!\w){re.escape(name)}(?!\w)", rest)
        if not match:
            return None
        rest = rest[: match.start()] + " " * len(match[0]) + rest[match.end() :]
        return match.start()

    states = [s for s in hass.states.async_all(CONTROLS) if len(s.name) > 3]
    for state in sorted(states, key=lambda s: -len(s.name)):
        name = state.name.lower()
        # A device that is only called like a room says nothing by itself
        if name in areas or (topics and state.domain not in topics):
            continue
        if usable(state.entity_id) and (at := cut(name)) is not None:
            hits.append((at, 0, state.entity_id))
    if topics:
        entities, devices = er.async_get(hass), dr.async_get(hass)
        wants_on = "light" in topics and re.search(r"\b(an|brenn\w*|on|aktiv)\b", about)
        for name in sorted(areas, key=len, reverse=True):
            if len(name) < 3 or (at := cut(name)) is None:
                continue
            for entry in entities.entities.values():
                device = devices.async_get(entry.device_id) if entry.device_id else None
                area = entry.area_id or (device.area_id if device else None)
                if area != areas[name] or entry.domain not in topics:
                    continue
                if entry.disabled_by or entry.hidden_by or not usable(entry.entity_id):
                    continue
                on = hass.states.get(entry.entity_id).state == "on"
                if entry.domain == "light" and wants_on and not on:
                    continue
                hits.append((at, 1, entry.entity_id))
    return list(dict.fromkeys(i for _, _, i in sorted(hits)))[:MAX_DEVICES]


async def async_ask(
    hass: HomeAssistant,
    text: str,
    conversation_id: str | None,
    context: Context,
    pipeline_id: str | None,
    prompt: str | None,
    device_id: str | None = None,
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
                device_id=device_id,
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
        "devices": find_devices(hass, ids, speech, text),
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
