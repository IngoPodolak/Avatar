"""Avatars, scenes and own props: shipped defaults plus the user's changes."""

from __future__ import annotations

from copy import deepcopy
import json
from pathlib import Path
import re
from typing import Any

import voluptuous as vol

from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.storage import Store
from homeassistant.util import slugify

from .const import DOMAIN, MOODS, STORAGE_VERSION

KINDS = ("avatars", "scenes", "props")
ID = vol.All(cv.string, vol.Match(r"^[a-z0-9_]{1,64}$"))
COLOR = vol.Any("", vol.Match(r"^#[0-9a-fA-F]{6}$"))
NAME = vol.Any(cv.string, {cv.string: cv.string})
LINE = vol.Schema(
    {
        vol.Required("text"): cv.string,
        vol.Optional("mood", default="n"): vol.In(MOODS),
        vol.Optional("pause", default=0): vol.All(vol.Coerce(int), vol.Range(0, 10000)),
    }
)
LINES = vol.Any([LINE], {cv.string: [LINE]})
BUTTON = vol.Schema(
    {
        vol.Required("id"): ID,
        vol.Required("label"): NAME,
        vol.Optional("scene"): vol.Any("", ID),
    }
)
SCHEMAS = {
    "scenes": vol.Schema(
        {
            vol.Required("id"): ID,
            vol.Required("name"): NAME,
            vol.Optional("group", default="own"): cv.string,
            vol.Required("lines"): LINES,
            vol.Optional("variants"): [[LINE]],
            vol.Optional("gesture", default="none"): cv.string,
            vol.Optional("hat", default=""): cv.string,
            vol.Optional("wear", default=list): [cv.string],
            vol.Optional("prop", default=""): cv.string,
            vol.Optional("light", default=""): cv.string,
            vol.Optional("background", default=""): cv.string,
            vol.Optional("buttons", default=list): [BUTTON],
            vol.Optional("hold"): vol.All(vol.Coerce(float), vol.Range(0, 3600)),
            vol.Optional("next", default=""): vol.Any("", ID),
            vol.Optional("next_after", default=8): vol.All(
                vol.Coerce(float), vol.Range(0, 3600)
            ),
            vol.Optional("clip"): {
                vol.Required("id"): ID,
                vol.Required("language"): cv.string,
            },
        }
    ),
    "avatars": vol.Schema(
        {
            vol.Required("id"): ID,
            vol.Required("name"): NAME,
            vol.Optional("style", default="real"): vol.In(
                ("real", "points", "bronze", "marble", "onyx")
            ),
            vol.Optional("head", default="classic"): ID,
            vol.Optional("body", default="suit"): ID,
            vol.Optional("tie", default=""): COLOR,
            vol.Optional("color", default=""): COLOR,
            vol.Optional("background", default="slate"): cv.string,
            vol.Optional("smile"): vol.All(vol.Coerce(float), vol.Range(0, 1)),
            vol.Optional("voice", default=dict): {
                vol.Optional("engine", default=""): cv.string,
                vol.Optional("language", default=""): cv.string,
                vol.Optional("voice", default=""): cv.string,
                vol.Optional("options", default=dict): dict,
            },
        }
    ),
    "props": vol.Schema(
        {
            vol.Required("id"): ID,
            vol.Required("name"): NAME,
            vol.Required("kind"): vol.In(("prop", "hat")),
            vol.Optional("hold", default="grip"): vol.In(("grip", "tray", "both")),
            vol.Optional("size", default=15): vol.All(
                vol.Coerce(float), vol.Range(1, 60)
            ),
            vol.Optional("turn", default=0): vol.All(
                vol.Coerce(float), vol.Range(-360, 360)
            ),
            vol.Required("url"): vol.Match(r"^/avatar_assets/[a-z0-9_]+\.glb$"),
        }
    ),
}


def localize(value: Any, language: str) -> Any:
    """Pick the entry for a language from a {language: value} mapping."""
    if isinstance(value, dict):
        return value.get(language) or value.get("en") or next(iter(value.values()), "")
    return value


class Library:
    """Merge shipped content with what the user created."""

    def __init__(self, hass: HomeAssistant) -> None:
        """Initialize the library."""
        self.hass = hass
        self._store: Store[dict[str, Any]] = Store(hass, STORAGE_VERSION, DOMAIN)
        self.defaults: dict[str, dict[str, Any]] = {k: {} for k in KINDS}
        self.user: dict[str, dict[str, Any]] = {k: {} for k in KINDS}
        self.settings: dict[str, Any] = {}

    async def async_load(self) -> None:
        """Load defaults and user data."""
        raw = await self.hass.async_add_executor_job(
            (Path(__file__).parent / "defaults.json").read_text, "utf-8"
        )
        for kind, items in json.loads(raw).items():
            self.defaults[kind] = {i["id"]: SCHEMAS[kind](i) for i in items}
        if data := await self._store.async_load():
            for kind in KINDS:
                self.user[kind] = data.get(kind, {})
            self.settings = data.get("settings", {})

    async def _async_save(self) -> None:
        await self._store.async_save({**self.user, "settings": self.settings})

    def items(self, kind: str) -> dict[str, Any]:
        """Return all items of a kind; user items win over defaults."""
        return {**self.defaults[kind], **self.user[kind]}

    def as_dict(self) -> dict[str, Any]:
        """Return everything for the frontend."""
        return {
            kind: [
                {
                    **deepcopy(item),
                    "origin": "default"
                    if key not in self.user[kind]
                    else ("changed" if key in self.defaults[kind] else "own"),
                }
                for key, item in self.items(kind).items()
            ]
            for kind in KINDS
        } | {"settings": self.settings}

    async def async_set(self, kind: str, item: dict[str, Any]) -> dict[str, Any]:
        """Create or change an item."""
        item = {k: v for k, v in item.items() if k != "origin"}
        if not item.get("id"):
            base = re.sub(r"[^a-z0-9_]", "", slugify(localize(item["name"], "de")))[:48]
            base = base or kind[:-1]
            new, count = base, 2
            while new in self.items(kind):
                new, count = f"{base}_{count}", count + 1
            item["id"] = new
        item = SCHEMAS[kind](item)
        self.user[kind][item["id"]] = item
        await self._async_save()
        return item

    async def async_delete(self, kind: str, item_id: str) -> dict[str, Any] | None:
        """Delete an own item or reset a changed default; return what was removed."""
        item = self.user[kind].pop(item_id, None)
        await self._async_save()
        return item

    async def async_set_settings(self, settings: dict[str, Any]) -> None:
        """Change general settings."""
        self.settings = {**self.settings, **settings}
        await self._async_save()
