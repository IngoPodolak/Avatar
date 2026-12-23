"""Conversation agent for live conversations of voice satellites."""

from __future__ import annotations

import asyncio
from typing import Any, Literal

from homeassistant.components import conversation
from homeassistant.const import MATCH_ALL
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import intent

from .talk import device_info, mark


async def async_setup_entry(hass: HomeAssistant, entry: Any, async_add_entities: Any) -> None:
    """Add the agent."""
    async_add_entities([LiveAgent(entry)])


class LiveAgent(conversation.ConversationEntity):
    """Answers with Gemini Live."""

    _attr_has_entity_name = True
    _attr_translation_key = "live"
    _attr_icon = "mdi:account-voice"
    _attr_supports_streaming = True
    _attr_supported_features = conversation.ConversationEntityFeature.CONTROL

    def __init__(self, entry: Any) -> None:
        """Initialize."""
        self._entry = entry
        self._attr_unique_id = f"{entry.entry_id}_live_agent"
        self._attr_device_info = device_info(entry)

    @property
    def supported_languages(self) -> list[str] | Literal["*"]:
        """Gemini knows them all."""
        return MATCH_ALL

    async def _async_handle_message(
        self, user_input: conversation.ConversationInput, chat_log: conversation.ChatLog
    ) -> conversation.ConversationResult:
        """Wait for the answer; its sound is played from the start."""
        talks = self._entry.runtime_data.talks
        turn = await talks.answer(
            chat_log.conversation_id, user_input.text, user_input.context, user_input.device_id
        )
        if chat_log.delta_listener:
            chat_log.delta_listener(chat_log, {"role": "assistant"})
            chat_log.delta_listener(chat_log, {"content": mark(turn.number)})
        try:
            async with asyncio.timeout(90):
                await turn.done.wait()
        except TimeoutError:
            turn.finish("timeout")
        text = turn.said.strip()
        if turn.error and not (text or turn.size):
            raise HomeAssistantError(f"Gemini Live: {turn.error}")
        chat_log.async_add_assistant_content_without_tools(
            conversation.AssistantContent(agent_id=self.entity_id, content=text or "…")
        )
        response = intent.IntentResponse(language=user_input.language)
        response.async_set_speech(text or "…")
        return conversation.ConversationResult(
            response=response,
            conversation_id=chat_log.conversation_id,
            # The satellite listens again until the person says goodbye or nothing
            continue_conversation=not (turn.bye or turn.error),
        )
