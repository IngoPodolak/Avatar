# Avatar for Home Assistant

A talking character for your dashboards: it welcomes visitors on a door screen, reminds them to ring with a gesture, dresses up for occasions and announces messages. Mouth, face and arms move along with the speech.

🇩🇪 [Deutsche Anleitung](README.de.md)

![Avatars](docs/images/avatars.jpg)

## What you get

- **Avatars:** Albrecht (butler with a red tie), Argus (points of light), Helene (housekeeper) and Onyx (black glass). Build your own from head, body, style, colour and voice.
- **Scenes:** five greetings with gestures, a reminder to ring, parcel, frozen food, food delivery, friend, Halloween, Christmas, birthday, barbecue, a question with buttons, a message and more.
- **Avatar Studio** in the sidebar: create, preview and listen to scenes and avatars without YAML.
- **Own props** as 3D files (`.glb`).
- **Any voice** that is set up as text-to-speech in Home Assistant. The German lines come with their own recordings.
- **Says when it listens:** before the microphone opens, the avatar briefly says "Yes, I'm listening." or similar, however the conversation starts.
- **Actions and events** for automations.

![Full screen](docs/images/fullscreen.jpg)

## Installation

1. **Settings → Marketplace → ⋮ → Add from link**
2. Enter `https://github.com/IngoPodolak/Avatar`, type **Integration**, and install it
3. Restart Home Assistant
4. **Settings → Devices & services → Add integration → Avatar**

On Home Assistant 2026.10 and older, add it in HACS as a custom repository.

## Set up a screen

Add the **Avatar display** card to the dashboard of your screen and give the screen a name. The card is invisible in use and shows the avatar full screen.

```yaml
type: custom:avatar-display-card
display: front_door
```

Options: `mode` (`overlay`/`inline`), `bell_side` (`left`/`right`/`up`/`down`, default: the setting in Avatar Studio; he points there and says so, `{side}` in own texts), `height`, `hold` (seconds after speaking), `volume` (%), `captions`, `bell` (on-screen bell button), `preload`.

### Indoor screens

`mode: indoor` adds a bar with the avatar's head to the dashboard. Tap and talk or type: the question goes to a Home Assistant Assist pipeline, and the avatar speaks the answer with matching controls for the devices involved. Ten ways to appear are chosen by rules in Avatar Studio (**Indoor display**): conversation or message, number of questions, devices, buttons, text length, time, screen size, avatar or the state of an entity. Options: `launcher` (`pill`/`round`/`none`), `pipeline`, `voice` (`avatar`/`assistant`/`none`), `voice_view` (`avatar` = only the figure while talking, `text` = with text and controls), `look` (`auto`/`dark`/`light`), `show_suggestions`, `suggestions`, `follow_up`, `blur`. `avatar.show` also takes `layout`, `title`, `icon`, `entities` and `buttons`. The microphone needs https.

`talk: live` switches to Gemini Live: listening and speaking at the same time, with interruptions. It uses the account, instructions and exposed devices of the **Google Gemini** integration; the API key stays on the server. Options: `live_voice`, `barge_in`. If Live is not available, the conversation continues the normal way. On Google's free tier, content may be used to improve its products; the paid tier is billed per minute.

**Testing:** *Test full screen* in the Avatar Studio shows the selected scene right away, without a card.

**Sound:** browsers block sound until the first touch. Start Chrome with `--kiosk --autoplay-policy=no-user-gesture-required`, or enable *Autoplay Audio* in Fully Kiosk Browser. Otherwise the avatar runs silently with captions.

## Automations

```yaml
action: avatar.show
data:
  scene: [greet_point, greet_tie, greet_watch]   # one of them, at random
  display: front_door
  next: waiting
  next_after: 12
```

```yaml
action: avatar.show
data:
  message: The washing machine is done.
  avatar: argus
```

Placeholders such as `{name}` in a text are filled with `variables: {name: Max}`. `avatar.hide` hides the avatar. The event `avatar_event` reports `started`, `finished`, `closed`, `button` and `bell` with `display`, `scene` and `button`.

> **Security:** anyone at the door can press the buttons. Only open a parcel box if a delivery is expected and the box is empty, and keep front doors out of such automations.

### Live conversation on voice devices without a screen

Voice satellites (Voice PE, converted Echos and others) can hold the same live conversation. Create an assistant under **Settings → Voice assistants**, choose **Avatar Live conversation** for speech-to-text, conversation agent and text-to-speech, and assign it to the device. After the wake word the device keeps listening after each answer until you say goodbye or stay silent for about 9 seconds.

### History and internet

The avatar can look into the past of every device that is exposed to the voice assistant: consumption, former values, switching times. Numbers with long-term statistics go back years, everything else as far as the recorder keeps it (10 days by default). This needs Home Assistant 2026.12 or newer and no settings; other assistants with "Device control" can use it too.

The switch **Avatar Internet allowed** (also in Avatar Studio → Settings) decides whether he may search the internet. It is off by default. The search uses Google Search through the Live models of your **Google Gemini** integration, for which Google also offers it on the free tier. Only the question is sent to the search, not the state of your home.

The switch **Avatar Read all sensors** lets him look up every sensor and device, also those that are not exposed. This is for reading only and keeps the list sent to the AI short. Consumption and production come from the energy dashboard.

## Devices

Characters are rendered live in 3D. Use a mini PC (Intel N100 or better) or a strong Android tablet with a current Chrome. On weaker devices the card lowers its resolution by itself.

## More heads and bodies

[`tools/rocketbox`](tools/rocketbox) converts further characters from the free Microsoft Rocketbox library. Add their ids to the `head` and `body` lists in `studio.js`.

## Desktop app (Windows and Linux)

Lives in the tray and shows the avatar above all programs, without a browser. Download it from the [releases](../../releases/latest) (`.exe`, `.deb` or `.AppImage`), enter your Home Assistant address and sign in. Click the tray icon or press **Ctrl + Alt + A** to talk; automations reach it with `display: pc`. The appearance is either fixed or decided by the rules in Avatar Studio. It listens for “Hey Argus” or “Hey Jarvis” unless the microphone is muted; the word is detected on the PC itself with [openWakeWord](https://github.com/dscripka/openWakeWord) models (downloaded on first start, licensed CC BY-NC-SA 4.0), and can be turned off. An assistant named like the display (“PC” by default) is used automatically. The app is not signed, so Windows shows a warning on first start (*More info → Run anyway*).

## License

Code: MIT. Characters, voice and libraries: see [LICENSES.md](custom_components/avatar/LICENSES.md). Hobby project without guaranteed support.
