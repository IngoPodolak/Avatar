"""Avatar: a talking character for Home Assistant dashboards."""

from __future__ import annotations

import asyncio
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass
import logging
from pathlib import Path
import random
import re
from typing import Any

from aiohttp import web
import voluptuous as vol

from homeassistant.components import frontend, panel_custom, tts as ha_tts, websocket_api
from homeassistant.components.ffmpeg import get_ffmpeg_manager
from homeassistant.components.http import (
    KEY_HASS,
    KEY_HASS_USER,
    HomeAssistantView,
    StaticPathConfig,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, ServiceCall, callback
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import llm as ha_llm
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.service import async_set_service_schema
from homeassistant.loader import async_get_integration
from homeassistant.util import dt as dt_util, slugify, ulid
from homeassistant.util.yaml import load_yaml_dict

from .const import (
    ASSET_DIR,
    BELL_SIDES,
    DOMAIN,
    EVENT,
    LAYOUTS,
    MAX_UPLOAD,
    MOODS,
    PANEL,
    SIGNAL_SETTINGS,
    URL_ASSETS,
    URL_SCREEN,
    URL_STATIC,
)
from .converse import async_ask, persona, sentences
from .library import BUTTON, KINDS, RULE, Library, localize
from .live import LiveSession, async_check
from .mirror import Lips
from .rooms import Referee, room_of, screen_device
from .talk import Talks
from .talk_check import async_talk_check

_LOGGER = logging.getLogger(__name__)
PLATFORMS = ["conversation", "stt", "switch", "tts", "wake_word"]
CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

# The shipped German recordings use this Piper voice, slightly deeper
RECORDED_VOICES = ("de_DE-thorsten-high", "de_DE-thorsten-medium")
RECORDED_RATE = 0.955

type AvatarConfigEntry = ConfigEntry[AvatarManager]

SHOW_SCHEMA = vol.Schema(
    {
        vol.Optional("scene"): vol.All(cv.ensure_list, [cv.string]),
        vol.Optional("avatar"): cv.string,
        vol.Optional("display"): vol.All(cv.ensure_list, [cv.string]),
        vol.Optional("message"): cv.string,
        vol.Optional("mood"): vol.In(MOODS),
        vol.Optional("variables"): dict,
        vol.Optional("gesture"): cv.string,
        vol.Optional("hat"): cv.string,
        vol.Optional("wear"): vol.All(cv.ensure_list, [cv.string]),
        vol.Optional("prop"): cv.string,
        vol.Optional("light"): cv.string,
        vol.Optional("background"): cv.string,
        vol.Optional("hold"): vol.All(vol.Coerce(float), vol.Range(0, 3600)),
        vol.Optional("layout"): vol.In(("", *LAYOUTS)),
        vol.Optional("title"): cv.string,
        vol.Optional("icon"): cv.icon,
        vol.Optional("entities"): cv.entity_ids,
        vol.Optional("buttons"): [BUTTON],
        vol.Optional("next"): cv.string,
        vol.Optional("next_after"): vol.All(vol.Coerce(float), vol.Range(0, 3600)),
    }
)
HIDE_SCHEMA = vol.Schema(
    {vol.Optional("display"): vol.All(cv.ensure_list, [cv.string])}
)


def _fill(text: str, values: dict[str, Any]) -> str:
    """Replace {placeholders}; unknown ones disappear."""
    text = re.sub(r"\{(\w+)\}", lambda m: str(values.get(m[1], "")), text)
    return re.sub(r"\s+([,.!?])", r"\1", re.sub(r" {2,}", " ", text)).strip()


def _side_words(side: str) -> dict[str, str]:
    """Return the words for the side of the bell as placeholders."""
    words = BELL_SIDES[side]
    return {
        "seite": words["de"],
        "Seite": words["de"].capitalize(),
        "side": words["en"],
        "Side": words["en"].capitalize(),
    }


@dataclass
class Screen:
    """A page that shows the avatar."""

    name: str
    forward: Callable[[dict[str, Any]], None]
    bell: str = ""
    device: str | None = None
    mirror: bool = False  # Shows what satellites in the same room say
    wake: bool = False  # Listens for the wake word by itself
    shows: Any = None  # The conversation of a satellite it shows at the moment
    playing: bool = False  # A film or music is running on it
    invited: float = 0.0  # Until then satellites may answer although something is running


class AvatarManager:
    """Connect actions, library, speech and displays."""

    def __init__(self, hass: HomeAssistant, version: str) -> None:
        """Initialize the manager."""
        self.hass = hass
        self.version = version
        self.library = Library(hass)
        self.displays: dict[Any, Screen] = {}
        self.referee = Referee(hass)
        self.lips = Lips(hass, self)
        self._last: dict[str, str] = {}
        self.live: dict[str, LiveSession] = {}
        self.live_log: deque[dict[str, Any]] = deque(maxlen=10)
        self.talks = Talks(self)

    @property
    def ears(self) -> int:
        """Return how many screens listen for the wake word by themselves."""
        return sum(screen.wake for screen in self.displays.values())

    @callback
    def film_in(self, device_id: str | None) -> bool:
        """Return whether a TV in the room of this device is running: it may say the wake word."""
        if not self.library.settings.get("tv_quiet", True):
            return False
        if not (room := room_of(self.hass, device_id)):
            return False
        # Someone already talks to the TV itself: a second voice would only disturb
        if any(room_of(self.hass, live.device_id) == room for live in self.live.values()):
            return True
        now = self.hass.loop.time()
        screens = [s for s in self.displays.values() if room_of(self.hass, s.device) == room]
        return any(s.playing for s in screens) and not any(now < s.invited for s in screens)

    @property
    def language(self) -> str:
        """Return the two letter system language."""
        return self.hass.config.language.split("-")[0]

    def side(self, wanted: str = "") -> str:
        """Return the side of the bell: the display's own or the general one."""
        for side in (wanted, self.library.settings.get("bell")):
            if side in BELL_SIDES:
                return side
        return "right"

    def build(self, data: dict[str, Any], bell: str = "") -> dict[str, Any]:
        """Turn an action call into a complete description for a display."""
        return self.finish(self.prepare(data), bell)

    def prepare(self, data: dict[str, Any]) -> dict[str, Any]:
        """Choose scene and avatar of an action call."""
        scenes, avatars = self.library.items("scenes"), self.library.items("avatars")
        wanted = data.get("scene") or ["info"]
        if unknown := [s for s in wanted if s not in scenes]:
            raise ServiceValidationError(
                translation_domain=DOMAIN,
                translation_key="unknown_scene",
                translation_placeholders={"name": ", ".join(unknown)},
            )
        pool = [s for s in wanted if s != self._last.get("scene")] or wanted
        scene = dict(scenes[random.choice(pool)])
        self._last["scene"] = scene["id"]
        avatar_id = data.get("avatar") or self.library.settings.get("avatar", "albrecht")
        if avatar_id not in avatars:
            raise ServiceValidationError(
                translation_domain=DOMAIN,
                translation_key="unknown_avatar",
                translation_placeholders={"name": avatar_id},
            )
        for key in (
            "gesture", "hat", "wear", "prop", "light", "background", "hold", "next", "next_after",
            "layout", "title", "icon", "entities", "buttons",
        ):
            if key in data:
                scene[key] = data[key]
        lang, lines = self.language, scene["lines"]
        if data.get("message"):
            lines = [{"text": data["message"], "mood": data.get("mood", "n"), "pause": 0}]
            scene.pop("clip", None)
        else:
            lines = localize(lines, lang)
            if variants := scene.get("variants"):
                lines = random.choice([lines, *variants])
        scene["lines"] = lines
        scene["name"] = localize(scene["name"], lang)
        scene["buttons"] = [
            {**b, "label": localize(b["label"], lang)} for b in scene.get("buttons", [])
        ]
        scene.pop("variants", None)
        return {
            "type": "show",
            "id": ulid.ulid_now(),
            "avatar": avatars[avatar_id],
            "scene": scene,
            "props": list(self.library.items("props").values()),
            "values": data.get("variables") or {},
        }

    def finish(self, message: dict[str, Any], bell: str = "") -> dict[str, Any]:
        """Fill in texts and speech for the side the bell is on."""
        side, message = self.side(bell), dict(message)
        values = {**_side_words(side), **message.pop("values")}
        scene = {**message["scene"], "bell": side}
        filled = [{**ln, "text": _fill(ln["text"], values)} for ln in scene["lines"]]
        scene["lines"] = [ln for ln in filled if ln["text"]]
        speech = self.speech(scene, message["avatar"], self.language, side)
        return {**message, "scene": scene, "speech": speech}

    def speech(
        self, scene: dict[str, Any], avatar: dict[str, Any], lang: str, side: str
    ) -> dict[str, Any] | None:
        """Provide audio: the shipped recording if it fits, otherwise TTS."""
        voice, clip = avatar.get("voice", {}), scene.get("clip")
        engine = voice.get("engine", "")
        if clip and engine == "builtin":
            default = self.library.defaults["scenes"].get(clip["id"])
            lines = (default or {}).get("lines", {}).get(clip["language"], [])
            words = _side_words(side)
            spoken = [{**ln, "text": _fill(ln["text"], words)} for ln in lines]
            if spoken and scene["lines"] == spoken:
                # Texts that name the side are recorded once per side
                sided = spoken != lines and side != "right"
                return {"clip": f"{clip['id']}_{side}" if sided else clip["id"]}
        if not scene["lines"]:
            return None
        rate = 1.0
        if engine == "builtin" and (twin := self._recorded_voice(lang)):
            engine, voice = twin["engine"], twin
            rate = RECORDED_RATE
        elif engine in ("", "builtin"):
            settings = self.library.settings
            engine = settings.get("tts") or ""
            voice = {
                "voice": settings.get("tts_voice", ""),
                "language": settings.get("tts_language", ""),
            }
        if engine == "none":
            return None
        resolved = ha_tts.async_resolve_engine(self.hass, engine or None)
        if not resolved:
            return None
        options = dict(voice.get("options") or {})
        if voice.get("voice"):
            options["voice"] = voice["voice"]
        try:
            stream = ha_tts.async_create_stream(
                self.hass,
                resolved,
                language=voice.get("language") or self._tts_language(resolved),
                options=options,
            )
            stream.async_set_message(" ".join(ln["text"] for ln in scene["lines"]))
        except HomeAssistantError as err:
            _LOGGER.warning("No speech for the avatar: %s", err)
            return None
        return {"url": stream.url, "rate": rate}

    async def async_sound(self, text: str) -> bytes | None:
        """Speak a text as raw 16 kHz sound, to test the hearing."""
        voice = self._recorded_voice(self.language) or {}
        engine = ha_tts.async_resolve_engine(self.hass, voice.get("engine"))
        if not engine:
            return None
        source = ha_tts.generate_media_source_id(
            self.hass,
            text,
            engine,
            voice.get("language") or self._tts_language(engine),
            {"voice": voice["voice"]} if voice else None,
        )
        _, data = await ha_tts.async_get_media_source_audio(self.hass, source)
        process = await asyncio.create_subprocess_exec(
            get_ffmpeg_manager(self.hass).binary,
            *("-loglevel", "error", "-i", "-", "-f", "s16le", "-ar", "16000", "-ac", "1", "-"),
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
        )
        sound, _ = await process.communicate(data)
        return sound or None

    def _recorded_voice(self, lang: str) -> dict[str, str] | None:
        """Find the voice of the shipped recordings in an installed engine."""
        if lang != "de":
            return None
        for entity in self.hass.data[ha_tts.DATA_COMPONENT].entities:
            try:
                voices = entity.async_get_supported_voices("de_DE") or []
            except Exception:  # noqa: BLE001
                continue
            known = {v.voice_id for v in voices}
            for voice in RECORDED_VOICES:
                if voice in known:
                    return {
                        "engine": entity.entity_id,
                        "language": "de_DE",
                        "voice": voice,
                    }
        return None

    def _tts_language(self, engine: str) -> str | None:
        """Find the engine's language that matches the system language."""
        entity = self.hass.states.get(engine) and self.hass.data[
            ha_tts.DATA_COMPONENT
        ].get_entity(engine)
        provider = entity or self.hass.data[ha_tts.DATA_TTS_MANAGER].providers.get(engine)
        if provider is None:
            return None
        full = self.hass.config.language.replace("_", "-").lower()
        if full == "de":
            full = "de-de"
        langs = {x.replace("_", "-").lower(): x for x in provider.supported_languages}
        return (
            langs.get(full)
            or langs.get(self.language)
            or next((v for k, v in langs.items() if k.startswith(self.language)), None)
        )

    @callback
    def config(self) -> dict[str, Any]:
        """Return what indoor screens need before the first message."""
        avatars = self.library.items("avatars")
        wanted = self.library.settings.get("avatar", "albrecht")
        return {
            "type": "config",
            "version": self.version,
            "rules": [
                {**rule, "name": localize(rule["name"], self.language)}
                for rule in self.library.rules
            ],
            "avatar": avatars.get(wanted) or next(iter(avatars.values())),
            "avatars": list(avatars.values()),
        }

    async def async_settings(self, changes: dict[str, Any]) -> None:
        """Change general settings and tell everyone."""
        await self.library.async_set_settings(changes)
        async_dispatcher_send(self.hass, SIGNAL_SETTINGS)
        self.refresh()

    @callback
    def refresh(self) -> None:
        """Tell all screens about changed rules or avatars."""
        config = self.config()
        for screen in list(self.displays.values()):
            screen.forward(config)

    def answer(
        self, avatar: dict[str, Any], text: str, voice: dict[str, Any] | None
    ) -> dict[str, Any]:
        """Turn an answer of the agent into a message for the stage."""
        lines = [{"text": t, "mood": "n", "pause": 250} for t in sentences(text)]
        for line in lines:
            if line["text"].endswith("?"):
                line["mood"] = "r"
        if len(lines) > 1 and lines[-1]["mood"] == "n":
            lines[-1]["mood"] = "f"
        scene = {"id": "answer", "name": "", "lines": lines, "buttons": []}
        speaker = {**avatar, "voice": voice} if voice else avatar
        return {
            "type": "show",
            "id": ulid.ulid_now(),
            "avatar": avatar,
            "scene": scene,
            "props": [],
            "speech": self.speech(scene, speaker, self.language, self.side()),
        }

    @callback
    def send(
        self, make: Callable[[str], dict[str, Any]], displays: list[str] | None
    ) -> int:
        """Send a message, made for the side of the bell, to the matching displays."""
        names = {slugify(d) for d in displays or []}
        count = 0
        made: dict[str, dict[str, Any]] = {}
        for screen in list(self.displays.values()):
            name, bell = screen.name, screen.bell
            # The studio's own test view only reacts when it is named
            if slugify(name) in names or (not names and name != "studio_test"):
                if (side := self.side(bell)) not in made:
                    made[side] = make(side)
                screen.forward(made[side])
                count += 1
        return count

    async def async_update_service(self) -> None:
        """Offer current scenes, avatars and displays in the action editor."""
        path = Path(__file__).parent / "services.yaml"
        desc = await self.hass.async_add_executor_job(load_yaml_dict, str(path))
        fields, lang = desc["show"]["fields"], self.language
        fields = fields | {"next": fields["sequence"]["fields"]["next"]}
        for field, kind in (("scene", "scenes"), ("next", "scenes"), ("avatar", "avatars")):
            fields[field]["selector"]["select"]["options"] = [
                {"value": k, "label": localize(i["name"], lang)}
                for k, i in self.library.items(kind).items()
            ]
        for service in ("show", "hide"):
            async_set_service_schema(self.hass, DOMAIN, service, desc[service])


async def async_setup(hass: HomeAssistant, config: dict[str, Any]) -> bool:
    """Register the parts that live as long as Home Assistant runs."""
    assets = Path(hass.config.path(ASSET_DIR))
    await hass.async_add_executor_job(lambda: assets.mkdir(exist_ok=True))
    version = str((await async_get_integration(hass, DOMAIN)).version)
    # The version is part of the path so that browsers never mix old and new files
    await hass.http.async_register_static_paths(
        [
            StaticPathConfig(
                f"{URL_STATIC}/{version}", str(Path(__file__).parent / "frontend"), True
            ),
            StaticPathConfig(URL_ASSETS, str(assets), False),
        ]
    )
    hass.http.register_view(AvatarUploadView())
    hass.http.register_view(AvatarScreenView(version))
    for command in (ws_live, ws_live_status, ws_live_send, ws_live_check, ws_ask, ws_subscribe, ws_library, ws_save, ws_delete, ws_settings, ws_test, ws_event, ws_scene, ws_ready, ws_tool, ws_talk_check, ws_wake, ws_rooms, ws_mirror_done, ws_playing):
        websocket_api.async_register_command(hass, command)

    async def show(call: ServiceCall) -> None:
        manager = _manager(hass)
        message = manager.prepare(dict(call.data))
        if not manager.send(lambda side: manager.finish(message, side), call.data.get("display")):
            _LOGGER.debug("No avatar display is connected")

    async def hide(call: ServiceCall) -> None:
        _manager(hass).send(lambda _: {"type": "hide"}, call.data.get("display"))

    hass.services.async_register(DOMAIN, "show", show, SHOW_SCHEMA)
    hass.services.async_register(DOMAIN, "hide", hide, HIDE_SCHEMA)
    return True


def _install_wake_words() -> list[str]:
    """Copy the bundled wake words (e.g. "Argus") to where the openWakeWord app looks for its own models."""
    src, dst = Path(__file__).parent / "wakeword", Path("/share/openwakeword")
    if not src.is_dir() or not Path("/share").is_dir():
        return []
    dst.mkdir(exist_ok=True)
    new = []
    for f in src.glob("*.tflite"):
        t = dst / f.name
        if not t.exists() or t.read_bytes() != f.read_bytes():
            t.write_bytes(f.read_bytes())
            new.append(f.stem)
    return new


async def async_setup_entry(hass: HomeAssistant, entry: AvatarConfigEntry) -> bool:
    """Set up Avatar from a config entry."""
    try:
        if new := await hass.async_add_executor_job(_install_wake_words):
            _LOGGER.info("Aktivierungswort bereitgestellt: %s (openWakeWord-App neu starten)", ", ".join(new))
    except OSError as err:
        _LOGGER.warning("Aktivierungswort nicht bereitgestellt: %s", err)
    version = str((await async_get_integration(hass, DOMAIN)).version)
    manager = AvatarManager(hass, version)
    await manager.library.async_load()
    entry.runtime_data = manager
    await manager.async_update_service()
    card = f"{URL_STATIC}/{version}/card.js"
    frontend.add_extra_js_url(hass, card)
    entry.async_on_unload(lambda: frontend.remove_extra_js_url(hass, card))
    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=PANEL,
        webcomponent_name="avatar-studio",
        sidebar_title="Avatar Studio",
        sidebar_icon="mdi:account-tie-voice",
        module_url=f"{URL_STATIC}/{version}/studio.js",
        require_admin=True,
        config={"version": version},
    )
    entry.async_on_unload(lambda: frontend.async_remove_panel(hass, PANEL))
    entry.async_on_unload(manager.talks.close)
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: AvatarConfigEntry) -> bool:
    """Unload a config entry."""
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)


async def async_remove_config_entry_device(hass: HomeAssistant, entry: AvatarConfigEntry, device: Any) -> bool:
    """Screens that are no longer used may be removed."""
    used = {screen.device for screen in entry.runtime_data.displays.values()}
    return device.id not in used and (DOMAIN, entry.entry_id) not in device.identifiers


def _manager(hass: HomeAssistant) -> AvatarManager:
    entries = hass.config_entries.async_loaded_entries(DOMAIN)
    if not entries:
        raise ServiceValidationError(
            translation_domain=DOMAIN, translation_key="not_loaded"
        )
    return entries[0].runtime_data


@websocket_api.websocket_command(
    {
        vol.Required("type"): "avatar/subscribe",
        vol.Optional("display", default=""): str,
        vol.Optional("bell", default=""): vol.In(("", *BELL_SIDES)),
        vol.Optional("mirror", default=False): bool,
        vol.Optional("wake", default=False): bool,
    }
)
@callback
def ws_subscribe(hass, connection, msg):
    """Let a display wait for scenes."""
    manager = _manager(hass)
    key = id(connection), msg["id"]

    @callback
    def forward(message: dict[str, Any]) -> None:
        connection.send_message(websocket_api.event_message(msg["id"], message))

    manager.displays[key] = Screen(
        msg["display"], forward, msg["bell"], _device(hass, msg["display"]), msg["mirror"], msg["wake"]
    )
    connection.subscriptions[msg["id"]] = lambda: manager.displays.pop(key, None)
    connection.send_result(msg["id"], {"version": manager.version})
    forward(manager.config())


def _device(hass: HomeAssistant, display: str) -> str | None:
    """Return the device of a screen: it knows the room."""
    return screen_device(hass, hass.config_entries.async_loaded_entries(DOMAIN)[0], display)


@websocket_api.websocket_command(
    {
        vol.Required("type"): "avatar/wake",
        vol.Optional("display", default=""): str,
        vol.Required("level"): vol.All(vol.Coerce(float), vol.Range(-200, 200)),
    }
)
@websocket_api.async_response
async def ws_wake(hass, connection, msg):
    """A screen heard the wake word: may it answer, or was another device closer?"""
    manager = _manager(hass)
    if manager.film_in(_device(hass, msg["display"])):
        manager.referee.ignore(msg["display"] or "screen", msg["level"])
        connection.send_result(msg["id"], {"answer": False})
        return
    others = manager.referee.streams + max(0, manager.ears - 1)
    won = await manager.referee.bid(msg["display"] or "screen", msg["level"], others)
    connection.send_result(msg["id"], {"answer": won})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "avatar/playing",
        vol.Optional("playing"): bool,
        vol.Optional("invite"): vol.All(vol.Coerce(float), vol.Range(0, 3600)),
    }
)
@callback
def ws_playing(hass, connection, msg):
    """A TV tells whether something is running, or that satellites may answer for some seconds."""
    for key, screen in _manager(hass).displays.items():
        if key[0] == id(connection):
            screen.playing = msg.get("playing", screen.playing)
            if "invite" in msg:
                screen.invited = hass.loop.time() + msg["invite"]
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): "avatar/mirror_done",
        vol.Required("turn"): int,
        vol.Required("ago"): vol.All(vol.Coerce(float), vol.Range(0, 60)),
    }
)
@callback
def ws_mirror_done(hass, connection, msg):
    """The lips on a TV have finished an answer."""
    _manager(hass).lips.screen_done(msg["turn"], msg["ago"])
    connection.send_result(msg["id"])


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "avatar/rooms"})
@callback
def ws_rooms(hass, connection, msg):
    """Return who heard the wake word lately and where the screens are."""
    manager = _manager(hass)
    connection.send_result(
        msg["id"],
        {
            "heard": list(manager.referee.log),
            "lips": list(manager.lips.log),
            "delay": manager.library.settings.get("lips", {}),
            "streams": manager.referee.streams,
            "screens": [
                {
                    "name": s.name, "room": room_of(hass, s.device), "mirror": s.mirror, "wake": s.wake,
                    "playing": s.playing, "invited": max(0, round(s.invited - hass.loop.time())),
                }
                for s in manager.displays.values()
            ],
        },
    )


LIVE = {
    vol.Optional("pipeline", default=""): str,
    vol.Optional("avatar", default=""): str,
    vol.Optional("voice", default=""): vol.Match(r"^[A-Za-z]{0,30}$"),
    vol.Optional("model", default=""): vol.Match(r"^[a-z0-9.\-]{0,80}$"),
    vol.Optional("history", default=""): vol.All(str, vol.Length(max=4000)),
    vol.Optional("display", default=""): str,
}


def _live_session(hass, connection, msg, send) -> LiveSession:
    """Prepare a live conversation for an avatar."""
    manager = _manager(hass)
    avatars = manager.library.items("avatars")
    avatar = avatars.get(msg["avatar"]) or manager.config()["avatar"]
    prompt = manager.library.settings.get("persona", persona(manager.language))
    female = avatar.get("head") == "lady"
    return LiveSession(
        hass,
        send,
        connection.context(msg),
        pipeline=msg["pipeline"],
        voice=msg["voice"] or ("Kore" if female else "Charon"),
        model=msg["model"],
        persona=prompt.replace("{name}", localize(avatar["name"], manager.language)),
        language=manager.language,
        history=msg["history"],
        device_id=_device(hass, msg["display"]),
    )


@websocket_api.websocket_command({vol.Required("type"): "avatar/live", **LIVE})
@callback
def ws_live(hass, connection, msg):
    """Open a live conversation; audio arrives as binary messages (16 kHz, 16 bit)."""
    manager, key = _manager(hass), ulid.ulid_now()

    @callback
    def send(message: dict[str, Any]) -> None:
        connection.send_message(websocket_api.event_message(msg["id"], message))

    session = _live_session(hass, connection, msg, send)

    @callback
    def audio(_hass, _connection, data: bytes) -> None:
        session.put(data)

    handler, unregister = connection.async_register_binary_handler(audio)
    manager.live[key] = session
    started = dt_util.now().isoformat(timespec="seconds")
    task = hass.async_create_background_task(session.run(), "avatar live")

    @callback
    def stop() -> None:
        unregister()
        if manager.live.pop(key, None):
            stats = {k: v for k, v in session.stats.items() if k != "first_audio"}
            manager.live_log.append({"start": started, **stats})
        task.cancel()

    connection.subscriptions[msg["id"]] = stop
    connection.send_result(msg["id"])
    send({"type": "open", "session": key, "handler": handler})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "avatar/live_send",
        vol.Required("session"): str,
        vol.Required("text"): vol.All(str, vol.Length(min=1, max=4000)),
    }
)
@callback
def ws_live_send(hass, connection, msg):
    """Type something into a live conversation."""
    if not (session := _manager(hass).live.get(msg["session"])):
        connection.send_error(msg["id"], "not_found", "Conversation has ended")
        return
    session.put(msg["text"])
    connection.send_result(msg["id"])


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        vol.Required("type"): "avatar/live_check",
        vol.Optional("text", default="Guten Abend, bitte stelle dich kurz vor."): str,
        vol.Optional("hear", default=False): bool,
        **LIVE,
    }
)
@websocket_api.async_response
async def ws_live_check(hass, connection, msg):
    """Test whether Gemini Live works with this account."""
    session = _live_session(hass, connection, msg, lambda _: None)
    audio = None
    if msg["hear"] and not (audio := await _manager(hass).async_sound(msg["text"])):
        connection.send_error(msg["id"], "no_voice", "No voice to ask the question")
        return
    result = await async_check(hass, session, msg["text"], audio)
    connection.send_result(msg["id"], result)


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        vol.Required("type"): "avatar/tool",
        vol.Required("tool"): vol.In(
            ("avatar__get_history", "avatar__get_energy", "avatar__find_devices", "avatar__search_internet", "avatar__whole_home")
        ),
        vol.Required("args"): dict,
    }
)
@websocket_api.async_response
async def ws_tool(hass, connection, msg):
    """Try a tool the way an assistant would use it, to check what it returns."""
    context = ha_llm.LLMContext(
        platform=DOMAIN, context=connection.context(msg), language=hass.config.language,
        assistant="conversation", device_id=None,
    )
    try:
        api = await ha_llm.async_get_api(hass, "assist", context)
        result = await api.async_call_tool(ha_llm.ToolInput(tool_name=msg["tool"], tool_args=msg["args"]))
    except (HomeAssistantError, vol.Invalid, ValueError) as err:
        connection.send_error(msg["id"], "failed", str(err))
        return
    connection.send_result(msg["id"], getattr(result, "data", result))


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        vol.Required("type"): "avatar/talk_check",
        vol.Required("pipeline"): str,
        vol.Required("say"): vol.All([str], vol.Length(min=1, max=5)),
        vol.Optional("device_id", default=""): str,
    }
)
@websocket_api.async_response
async def ws_talk_check(hass, connection, msg):
    """Talk through an assist pipeline as a satellite would, one sentence after the other."""
    connection.send_result(
        msg["id"], await async_talk_check(_manager(hass), msg["pipeline"], msg["say"], msg["device_id"])
    )


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "avatar/live_status"})
@callback
def ws_live_status(hass, connection, msg):
    """Return figures of the latest live conversations, without their content."""
    connection.send_result(msg["id"], {"sessions": list(_manager(hass).live_log)})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "avatar/ask",
        vol.Required("text"): vol.All(str, vol.Length(min=1, max=4000)),
        vol.Optional("conversation_id"): vol.Any(str, None),
        vol.Optional("pipeline", default=""): str,
        vol.Optional("avatar", default=""): str,
        vol.Optional("voice", default="avatar"): vol.In(("avatar", "assistant", "none")),
        vol.Optional("display", default=""): str,
    }
)
@websocket_api.async_response
async def ws_ask(hass, connection, msg):
    """Pass a question to the Assist agent and return a spoken answer."""
    manager = _manager(hass)
    avatars = manager.library.items("avatars")
    avatar = avatars.get(msg["avatar"]) or manager.config()["avatar"]
    prompt = manager.library.settings.get("persona", persona(manager.language))
    name = localize(avatar["name"], manager.language)
    try:
        answer = await async_ask(
            hass,
            msg["text"],
            msg.get("conversation_id"),
            connection.context(msg),
            msg["pipeline"],
            prompt.replace("{name}", name),
            _device(hass, msg["display"]),
        )
    except (HomeAssistantError, ValueError, KeyError) as err:
        _LOGGER.warning("The assistant did not answer: %s", err)
        connection.send_error(msg["id"], "no_answer", str(err))
        return
    pipeline, voice = answer.pop("pipeline"), None
    if msg["voice"] == "none":
        voice = {"engine": "none"}
    elif msg["voice"] == "assistant":
        voice = {
            "engine": pipeline.tts_engine or "none",
            "language": pipeline.tts_language or "",
            "voice": pipeline.tts_voice or "",
        }
    connection.send_result(
        msg["id"], {**answer, "message": manager.answer(avatar, answer["text"], voice)}
    )


@websocket_api.websocket_command({vol.Required("type"): "avatar/library"})
@callback
def ws_library(hass, connection, msg):
    """Return avatars, scenes and props."""
    manager = _manager(hass)
    connection.send_result(
        msg["id"],
        {
            **manager.library.as_dict(),
            "language": manager.language,
            "persona": persona(manager.language),
            "version": manager.version,
            "displays": sorted({s.name or "" for s in manager.displays.values()}),
        },
    )


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        vol.Required("type"): "avatar/save",
        vol.Required("kind"): vol.In(KINDS),
        vol.Required("item"): dict,
    }
)
@websocket_api.async_response
async def ws_save(hass, connection, msg):
    """Create or change an item."""
    manager = _manager(hass)
    try:
        item = await manager.library.async_set(msg["kind"], msg["item"])
    except (vol.Invalid, KeyError) as err:
        connection.send_error(msg["id"], "invalid_format", str(err))
        return
    await manager.async_update_service()
    manager.refresh()
    connection.send_result(msg["id"], item)


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        vol.Required("type"): "avatar/delete",
        vol.Required("kind"): vol.In(KINDS),
        vol.Required("item_id"): str,
    }
)
@websocket_api.async_response
async def ws_delete(hass, connection, msg):
    """Delete an own item or reset a shipped one."""
    manager = _manager(hass)
    item = await manager.library.async_delete(msg["kind"], msg["item_id"])
    if item and msg["kind"] == "props":
        file = Path(hass.config.path(ASSET_DIR)) / Path(item["url"]).name
        await hass.async_add_executor_job(lambda: file.unlink(missing_ok=True))
    await manager.async_update_service()
    manager.refresh()
    connection.send_result(msg["id"])


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        vol.Required("type"): "avatar/settings",
        vol.Optional("internet"): bool,
        vol.Optional("all_sensors"): bool,
        vol.Optional("tv_quiet"): bool,
        vol.Optional("lips"): vol.Any(None, {str: vol.Coerce(float)}),
        vol.Optional("lips_trim"): vol.Any(None, vol.All(vol.Coerce(float), vol.Range(-1, 1))),
        vol.Optional("avatar"): str,
        vol.Optional("tts"): str,
        vol.Optional("tts_voice"): str,
        vol.Optional("tts_language"): str,
        vol.Optional("bell"): vol.In(BELL_SIDES),
        vol.Optional("persona"): vol.Any(None, vol.All(str, vol.Length(max=4000))),
        vol.Optional("rules"): vol.Any(None, [RULE]),
    }
)
@websocket_api.async_response
async def ws_settings(hass, connection, msg):
    """Change the standard avatar and voice."""
    manager = _manager(hass)
    keys = ("avatar", "tts", "tts_voice", "tts_language", "bell", "persona", "rules", "internet", "all_sensors", "tv_quiet", "lips", "lips_trim")
    await manager.async_settings({k: msg[k] for k in keys if k in msg})
    connection.send_result(msg["id"])


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        vol.Required("type"): "avatar/test",
        vol.Required("scene"): dict,
        vol.Required("avatar"): dict,
        vol.Optional("variables"): dict,
        vol.Optional("bell", default=""): vol.In(("", *BELL_SIDES)),
    }
)
@callback
def ws_test(hass, connection, msg):
    """Prepare an unsaved scene for the studio preview."""
    manager = _manager(hass)
    scene, lang = dict(msg["scene"]), manager.language
    side = manager.side(msg["bell"])
    values = {**_side_words(side), **(msg.get("variables") or {})}
    lines = []
    for line in localize(scene.get("lines") or [], lang) or []:
        if text := _fill(line["text"], values):
            lines.append({"mood": "n", "pause": 0, **line, "text": text})
    scene["lines"] = lines
    connection.send_result(
        msg["id"],
        {"lines": lines, "speech": manager.speech(scene, msg["avatar"], lang, side)},
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): "avatar/event",
        vol.Required("event"): vol.In(("started", "finished", "closed", "button", "bell")),
        vol.Optional("display", default=""): str,
        vol.Optional("scene", default=""): str,
        vol.Optional("button", default=""): str,
    }
)
@callback
def ws_event(hass, connection, msg):
    """Fire an event for automations."""
    hass.bus.async_fire(
        EVENT,
        {
            "type": msg["event"],
            **{k: msg[k] for k in ("display", "scene", "button")},
        },
        context=connection.context(msg),
    )
    scene = None
    if msg["event"] == "button":
        manager = _manager(hass)
        source = manager.library.items("scenes").get(msg["scene"], {})
        scene = next(
            (b.get("scene") for b in source.get("buttons", []) if b["id"] == msg["button"]),
            None,
        )
    connection.send_result(msg["id"], {"scene": scene})


READY = {
    "de": ["Ja, ich höre.", "Ich höre zu.", "Ja?", "Was kann ich tun?"],
    "en": ["Yes, I'm listening.", "I'm listening.", "Yes?", "How can I help?"],
}


@websocket_api.websocket_command(
    {vol.Required("type"): "avatar/ready", vol.Optional("avatar", default=""): str}
)
@callback
def ws_ready(hass, connection, msg):
    """A short spoken line that says the avatar is ready and listening."""
    manager = _manager(hass)
    avatars, scenes = manager.library.items("avatars"), manager.library.items("scenes")
    aid = msg["avatar"] if msg["avatar"] in avatars else manager.library.settings.get("avatar", "albrecht")
    if aid not in avatars:
        aid = next(iter(avatars))
    lang = "de" if manager.language.startswith("de") else "en"
    scene = dict(scenes.get("info") or {})
    for key in ("variants", "clip", "next", "next_after", "hold"):
        scene.pop(key, None)
    scene.update(
        id="ready",
        name="",
        lines=[{"text": random.choice(READY[lang]), "mood": "f", "pause": 0}],
        gesture="none",
        buttons=[],
    )
    message = {
        "type": "show",
        "id": ulid.ulid_now(),
        "avatar": avatars[aid],
        "scene": scene,
        "props": [],
        "values": {},
    }
    connection.send_result(msg["id"], manager.finish(message))


@websocket_api.websocket_command(
    {
        vol.Required("type"): "avatar/scene",
        vol.Required("scene"): str,
        vol.Optional("avatar", default=""): str,
        vol.Optional("bell", default=""): vol.In(("", *BELL_SIDES)),
    }
)
@callback
def ws_scene(hass, connection, msg):
    """Return a follow-up scene to the display that asks for it."""
    try:
        data = {"scene": [msg["scene"]]}
        if msg["avatar"]:
            data["avatar"] = msg["avatar"]
        connection.send_result(msg["id"], _manager(hass).build(data, msg["bell"]))
    except ServiceValidationError as err:
        connection.send_error(msg["id"], "not_found", str(err))


class AvatarScreenView(HomeAssistantView):
    """Page for the desktop app and the TV; it holds no data and needs their login."""

    url = URL_SCREEN
    name = "avatar:screen"
    requires_auth = False

    def __init__(self, version: str) -> None:
        """Prepare the page."""
        self._page = (
            '<!doctype html><html lang="de"><meta charset="utf-8"><title>Avatar</title>'
            '<meta name="viewport" content="width=device-width,initial-scale=1">'
            "<style>html,body{margin:0;height:100%;background:transparent;overflow:hidden}"
            '#a{position:fixed;inset:0;--avatar-font:Roboto,"Segoe UI",system-ui,sans-serif}'
            '</style><div id="a"></div>'
            f'<script type="module" src="{URL_STATIC}/{version}/screen.js"></script></html>'
        )

    async def get(self, request: web.Request) -> web.Response:
        """Return the page."""
        return web.Response(
            text=self._page, content_type="text/html", headers={"Cache-Control": "no-store"}
        )


class AvatarUploadView(HomeAssistantView):
    """Accept own props as GLB files."""

    url = "/api/avatar/upload"
    name = "api:avatar:upload"

    async def post(self, request: web.Request) -> web.Response:
        """Store an uploaded file."""
        if not request[KEY_HASS_USER].is_admin:
            return self.json_message("Admin only", 403)
        hass = request.app[KEY_HASS]
        request._client_max_size = MAX_UPLOAD  # noqa: SLF001
        name = slugify(request.query.get("name", "")) or "prop"
        data = await request.read()
        if data[:4] != b"glTF":
            return self.json_message("Not a GLB file", 400)
        file = f"{name[:40]}_{ulid.ulid_now()[-6:].lower()}.glb"
        target = Path(hass.config.path(ASSET_DIR)) / file
        await hass.async_add_executor_job(target.write_bytes, data)
        return self.json({"url": f"{URL_ASSETS}/{file}"})
