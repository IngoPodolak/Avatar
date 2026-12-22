"""Constants for the Avatar integration."""

DOMAIN = "avatar"
EVENT = "avatar_event"
SIGNAL_SETTINGS = "avatar_settings"
URL_STATIC = "/avatar_static"
URL_SCREEN = "/avatar/screen"
URL_ASSETS = "/avatar_assets"
ASSET_DIR = "avatar"
PANEL = "avatar-studio"
STORAGE_VERSION = 1
MAX_UPLOAD = 25 * 1024 * 1024
# Where the bell is, seen from the visitor; words for {seite} and {side} in texts
BELL_SIDES = {
    "right": {"de": "rechts", "en": "on the right"},
    "left": {"de": "links", "en": "on the left"},
    "up": {"de": "oben", "en": "above"},
    "down": {"de": "unten", "en": "below"},
}
LAYOUTS = (
    "bubble", "popup", "capsule", "island", "corner",
    "sidebar", "controls", "full", "ring", "notice",
)
MOODS = ("n", "r", "s", "g", "f", "u")
