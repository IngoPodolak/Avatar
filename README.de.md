# Avatar für Home Assistant

Eine sprechende Figur für deine Dashboards: Sie begrüßt Gäste am Türbildschirm, erinnert mit einer Geste ans Klingeln, verkleidet sich zu Anlässen und sagt Meldungen an. Mund, Mimik und Arme bewegen sich passend zur Sprache.

🇬🇧 [English](README.md)

![Avatare](docs/images/avatars.jpg)

## Was dabei ist

- **Avatare:** Albrecht (Butler mit roter Krawatte), Argus (Lichtpunkte), Helene (Hausdame) und Onyx (schwarzes Glas). Eigene Avatare stellst du aus Kopf, Körper, Stil, Farbe und Stimme zusammen. Bei Argus wählst du im Studio unter **Aussehen der Punkte**: feine Punkte oder wenige Punkte (gleichmäßig verteilt, dichter an Gesicht und Händen), Anzug mit klaren Kanten, blauer Anzug mit Krawatte, Scanlinien, Butlerweste oder ohne Kleidung.
- **Situationen:** fünf Begrüßungen mit Geste, Erinnerung ans Klingeln, Paketbote, Tiefkühlware, Essen, Kumpel, Halloween, Weihnachten, Geburtstag, Grillparty, Rückfrage mit Tasten, Nachricht und mehr.
- **Avatar Studio** in der Seitenleiste: Situationen und Avatare ohne YAML anlegen, ansehen und anhören.
- **Eigene Requisiten** als 3D-Datei (`.glb`) hochladen.
- **Jede Stimme**, die in Home Assistant als Sprachausgabe eingerichtet ist. Die mitgelieferten deutschen Sprüche haben eigene Aufnahmen.
- **Sagt, wenn er zuhört:** Bevor das Mikrofon aufgeht, sagt der Avatar kurz „Ja, ich höre.“ oder Ähnliches, egal ob das Gespräch per Taste, Mikrofontaste oder Aktivierungswort beginnt.
- **Aktionen und Ereignisse** für Automationen, dazu eine fertige Vorlage für die Haustür.

![Avatar Studio](docs/images/studio.png)

## Installation

1. **Einstellungen → Marketplace → ⋮ → Über Link hinzufügen**
2. `https://github.com/IngoPodolak/Avatar` eintragen, Art **Integration**, installieren
3. Home Assistant neu starten
4. **Einstellungen → Geräte & Dienste → Integration hinzufügen → Avatar**

Bis Home Assistant 2026.10 geht es genauso über HACS → Benutzerdefinierte Repositories.

## Bildschirm einrichten

Füge auf dem Dashboard des Türbildschirms die Karte **Avatar-Bildschirm** hinzu und gib dem Bildschirm einen Namen, zum Beispiel `haustuer`. Die Karte ist im Betrieb unsichtbar und blendet den Avatar im Vollbild ein. Bei mehreren Ansichten kommt sie in jede Ansicht, die offen bleiben kann.

```yaml
type: custom:avatar-display-card
display: haustuer
```

| Option | Standard | Bedeutung |
|---|---|---|
| `display` | – | Name des Bildschirms |
| `mode` | `overlay` | `overlay` = Vollbild, `inline` = in der Karte |
| `bell_side` | wie im Studio | Wo die Klingel vom Besucher aus gesehen ist: `left`, `right`, `up`, `down` |
| `height` | `480` | Höhe bei `inline` in Pixeln |
| `hold` | `4` | Sekunden, die der Avatar nach dem Sprechen bleibt |
| `volume` | `100` | Lautstärke in Prozent |
| `captions` | `true` | Untertitel |
| `bell` | `false` | Klingeltaste auf dem Bildschirm |
| `preload` | `true` | Programmteile vorab laden |

### Innenbildschirme: Gespräch und Meldungen

Stelle die Karte auf **Innenbildschirm mit Gespräch** (`mode: indoor`). Im Dashboard erscheint eine Leiste mit dem Kopf des Avatars. Antippen und sprechen oder schreiben: Deine Frage geht an den Assistenten von Home Assistant, die Antwort spricht der Avatar lippensynchron. Geht es um Geräte, erscheinen passende Regler.

```yaml
type: custom:avatar-display-card
display: wohnzimmer
mode: indoor
show_suggestions: true
suggestions:
  - Welche Lichter sind an?
```

| Option | Standard | Bedeutung |
|---|---|---|
| `launcher` | `pill` | `pill` = Leiste, `round` = runder Kopf unten rechts, `none` = unsichtbar |
| `pipeline` | bevorzugter | Assistent, der antwortet |
| `voice` | `avatar` | `avatar`, `assistant` (Stimme des Assistenten) oder `none` |
| `talk` | `normal` | `normal` oder `live` (Gemini Live, siehe unten) |
| `voice_view` | `avatar` | `avatar` = nur die Figur, auch bei Meldungen; `text` = mit Text und Reglern. Ohne Ton erscheint immer Text |
| `look` | `auto` | `auto`, `dark` oder `light` |
| `show_suggestions` | `false` | Fragen zum Antippen einblenden (nicht bei `voice_view: avatar`) |
| `suggestions` | mitgelieferte | eigene Fragen zum Antippen |
| `follow_up` | `true` | nach einer Rückfrage weiter zuhören |
| `goodbye` | `true` | schließt sich, wenn du dich bedankst, verabschiedest oder das Gespräch beendest |
| `blur` | `true` | Glas-Unschärfe; ausschalten macht schwache Geräte schneller |

Das Mikrofon geben Browser nur über eine sichere Adresse (https) frei. Schreiben klappt immer. Der Assistent darf nur Geräte steuern, die du unter **Einstellungen → Sprachassistenten → Freigeben** freigegeben hast.

**Gemini Live.** Mit `talk: live` hört und spricht der Avatar gleichzeitig, fast ohne Pause, und du kannst dazwischenreden. Voraussetzung ist die Integration **Google Gemini**; Zugang, Anweisungen und Freigaben werden von dort übernommen, der API-Schlüssel bleibt auf dem Server. Gesprochen wird mit einer Google-Stimme (`live_voice`). Reagiert der Avatar auf sein eigenes Echo, schalte `barge_in` aus. Nach 30 Sekunden Stille endet das Gespräch. Klappt Live nicht, geht es von selbst auf dem normalen Weg weiter. Im Avatar Studio prüfen **Verbindung prüfen** und **Hören prüfen** unter **Einstellungen → Gemini Live** den Zugang; **Mikrofon an diesem Gerät** zeigt den Pegel und lässt ein anderes Mikrofon wählen. Im kostenlosen Google-Zugang darf Google die Inhalte zur Verbesserung seiner Produkte verwenden; im bezahlten fallen Kosten pro Minute an.

**Zehn Einblendungen, dynamisch gewählt.** Im Avatar Studio unter **Einblendung innen** entscheidet eine Liste von Regeln, welche erscheint. Bedingungen sind zum Beispiel Gespräch oder Meldung, Zahl der Fragen, Geräte, Tasten, Textlänge, Uhrzeit, Bildschirmgröße, Avatar oder der Zustand eines Geräts. Popup und Seitenleiste zeigen den Gesprächsverlauf und erscheinen nur in der Textansicht; beim Sprechen kommen die übrigen. Tastatur- und Mikrofonsymbol schalten auch mitten im Gespräch um, in der Textansicht ist das Mikrofon aus. Die erste passende Regel gewinnt; mehrere Einblendungen in einer Regel wechseln sich ab. Im Gespräch wird nach jeder Antwort neu entschieden. Eine Situation oder die Aktion `avatar.show` (`layout`) kann die Einblendung auch fest vorgeben.

```yaml
action: avatar.show
data:
  display: wohnzimmer
  title: Geschirrspüler
  icon: mdi:dishwasher
  message: Die Teller sind sauber.
  buttons:
    - id: done
      label: Erledigt
```

Ein Tippen auf eine Taste löst das Ereignis `avatar_event` mit `type: button` und der `id` aus.

### Auf dem PC (Windows und Linux)

Die App sitzt als Symbol im Tray und blendet den Avatar über allen Programmen ein, ohne Browser. Klicks neben der Figur gehen ganz normal an das Programm darunter.

1. Unter [Releases](../../releases/latest) die Datei für dein System laden: `.exe` für Windows, `.deb` für Ubuntu, Debian und Mint, `.AppImage` für andere Linux-Systeme.
2. App starten, Adresse von Home Assistant eintragen und wie gewohnt anmelden.
3. Klick auf das Symbol oder **Strg + Alt + A** startet ein Gespräch. Meldungen aus Automationen kommen mit `display: pc` an; den Namen änderst du in den Einstellungen.

**Aktivierungswort:** Die App hört auf „Hey Argus“ (englisch gesprochen) oder „Hey Jarvis“, solange das Mikrofon nicht stumm ist, und zeigt im Tray an, ob sie gerade zuhört. Das Wort erkennt der PC selbst mit den Modellen von [openWakeWord](https://github.com/dscripka/openWakeWord), „Hey Argus“ liegt bei, die übrigen Dateien werden beim ersten Start geladen (Lizenz der Modelle: CC BY-NC-SA 4.0); vorher verlässt kein Ton das Gerät. Es gilt das Wort, das beim Assistenten in Home Assistant eingestellt ist, wenn die App es kennt; Wort, Empfindlichkeit und Ausschalter stehen in den Einstellungen. Einen eigenen Assistenten für den PC nimmt die App von selbst, wenn er so heißt wie der Bildschirm (anfangs „PC“).

Die **Ansicht** ist fest wählbar oder dynamisch: Bei „Home Assistant entscheidet“ gelten die Regeln aus dem Avatar Studio, dort gibt es dafür die Bildschirmarten **PC-App** und **Fernseher**. Für `http` im Heimnetz gibt die App das Mikrofon selbst frei.

Windows warnt beim ersten Start vor einem unbekannten Herausgeber, weil die App nicht kostenpflichtig signiert ist: **Weitere Informationen → Trotzdem ausführen**. Die Windows-App und das AppImage erneuern sich selbst. GNOME zeigt Tray-Symbole nur mit der Erweiterung *AppIndicator* (bei Ubuntu dabei). Unter Wayland legst du die Taste in den Systemeinstellungen mit dem Befehl `avatar-desktop --talk` an.

**RAIDPool OS.** Dort sitzt der Avatar als eigenes Symbol im Statusfeld unten rechts statt in der Leiste. Klick beginnt oder beendet ein Gespräch, Rechtsklick öffnet das Menü. Das Tastenkürzel wirkt in allen Programmen.

**Mikrofon-Licht.** Ist QuadCastSync installiert (Windows oder Linux), leuchtet das HyperX-Mikrofon während eines Gesprächs mit dem Avatar in der dort eingestellten Farbe (Standard blau). Solange der Avatar nur auf das Aktivierungswort wartet, bleibt das Licht wie gewohnt.

### Auf dem Fernseher

Der [HA Shield TV Launcher](https://github.com/IngoPodolak/HA-Shield-TV-Launcher) zeigt den Avatar über jeder App. Einschalten und Ansicht wählen: *Einstellungen → Avatar*. Dort wählst du auch die Gesprächsart (nacheinander oder Gemini Live) und legst das Gespräch auf die Mikrofontaste der Fernbedienung.

### Wo ist die Klingel?

Im Avatar Studio stellst du unter **Einstellungen** ein, ob die Klingel links, rechts, über oder unter dem Bildschirm sitzt. Der Avatar zeigt und schaut dann dorthin und nennt die richtige Seite. Hängt ein einzelner Bildschirm anders, überschreibt die Option `bell_side` seiner Karte diese Einstellung. In eigenen Texten wird `{seite}` durch „rechts“, „links“, „oben“ oder „unten“ ersetzt.

### Testen

Im Avatar Studio zeigt **Im Vollbild testen** die ausgewählte Situation sofort so, wie sie am Bildschirm erscheint, ganz ohne Karte. Der Knopf daneben, **Auf Bildschirm zeigen**, schickt sie an alle Bildschirme, auf denen gerade ein Dashboard mit der Karte offen ist. Antippen schließt den Avatar.

### Ton

Browser spielen Ton erst nach einer Berührung ab. Für ein Wandpanel:

- **Mini-PC mit Chrome/Chromium:** mit `--kiosk --autoplay-policy=no-user-gesture-required` starten
- **Android-Tablet mit Fully Kiosk Browser:** *Web Content Settings → Autoplay Audio* einschalten

Ohne Freigabe läuft der Avatar stumm mit Untertiteln.

## Automationen

```yaml
action: avatar.show
data:
  scene: [greet_point, greet_tie, greet_watch]   # eine davon, zufällig
  display: haustuer
  next: waiting        # wenn nichts passiert …
  next_after: 12       # … nach 12 Sekunden
```

Eigener Text mit beliebigem Avatar:

```yaml
action: avatar.show
data:
  message: Die Waschmaschine ist fertig.
  avatar: argus
  display: wohnzimmer
```

Platzhalter: Steht im Text `{name}`, füllst du ihn mit `variables: {name: Max}`. `avatar.hide` blendet den Avatar aus.

**Vorlage für die Haustür:** [avatar_tuer.yaml](blueprints/automation/avatar_tuer.yaml) unter *Automationen → Vorlagen → Vorlage importieren* mit der GitHub-Adresse einfügen. Sie verbindet Personenerkennung, Klingel, Kalender und erkannte Gesichter.

**Ereignis** `avatar_event`: `type` ist `started`, `finished`, `closed`, `button` oder `bell`, dazu `display`, `scene` und `button`. Beispiel: Bei der Rückfrage tippt jemand auf „Paket“:

```yaml
triggers:
  - trigger: event
    event_type: avatar_event
    event_data: {type: button, display: haustuer, button: parcel}
```

> **Sicherheit:** Jeder vor der Tür kann die Tasten drücken, und eine Jacke mit Logo kann jeder tragen. Öffne eine Paketbox nur, wenn zusätzlich eine Lieferung erwartet wird und die Box leer ist. Haustüren gehören nicht in solche Automationen.
>
> **Gesichtserkennung:** Speichere nur Personen, die zugestimmt haben, und richte die Kamera möglichst nur auf dein Grundstück.

### Live-Gespräch auf Sprachgeräten ohne Bildschirm

Ein Echo mit neuer Software, Voice PE und andere Sprachsatelliten können dasselbe Live-Gespräch führen. Lege unter **Einstellungen → Sprachassistenten** einen Assistenten an und wähle bei Spracherkennung, Konversation und Sprachausgabe jeweils **Avatar Live-Gespräch**; ordne ihn dann dem Gerät zu. Nach dem Aktivierungswort hört das Gerät nach jeder Antwort von selbst weiter zu, bis du dich verabschiedest oder rund 9 Sekunden nichts sagst. Durchsagen spricht die Stimme deines bevorzugten Assistenten. Dazwischenreden geht nur mit dem Aktivierungswort, wenn das Gerät es während der Antwort hört.

### Aktivierungswort „Hey Argus“

Das Modell liegt der Integration bei und wird beim Start nach `/share/openwakeword` kopiert. Starte danach die App **openWakeWord** neu, stelle dort **Trigger level** auf **2** (sonst meldet es sich öfter falsch) und wähle „hey argus“ beim Assistenten als Aktivierungswort. Am besten englisch aussprechen.

### Räume

- **Der Raum zählt:** „Dimme das Licht“ gilt für den Raum, in dem du sprichst. Sprachsatelliten kennt Home Assistant schon als Geräte. Jeder Bildschirm des Avatars (PC-App, Fernseher, Karte mit Namen) erscheint als Gerät „Avatar …“; ordne ihm dort seinen Raum zu.
- **Kein Rollladen im Raum?** Dann fragt der Avatar, ob er alle im Haus bewegen soll. Garagentore, Tore und Markisen gehören nie dazu.
- **Was als Licht zählt:** nur Lichter, die für die Sprachsteuerung freigegeben sind. Nimm Geräte-LEDs und Displays dort heraus.
- **Das nächste Gerät antwortet:** Wähle beim Assistenten als Erkennung „Aktivierungswort, nächstes Gerät“ statt openWakeWord. Hören mehrere Geräte dasselbe Wort, antwortet nur das, bei dem es am lautesten ankam. Die PC-App nimmt daran teil.
- **Lautsprecher mit Bild:** Spricht ein Sprachsatellit über das Live-Gespräch, zeigt der Fernseher (TV Launcher) im selben Raum den Avatar dazu, sofern er an ist. Der Ton kommt nur aus dem Lautsprecher. Den Versatz zwischen Ton und Lippen lernt der Avatar mit jeder Antwort selbst.
- **Beim Fernsehen nicht zuhören:** Läuft am Fernseher (TV Launcher) ein Film oder Musik, überhören Sprachsatelliten im selben Raum das Aktivierungswort, damit der Ton des Fernsehers kein Gespräch startet. Die Mikrofontaste der Fernbedienung startet trotzdem ein Gespräch und lässt die Sprachsatelliten danach fünf Minuten wieder zuhören. Bei Pause hören sie nach wenigen Sekunden von selbst wieder zu. Abschalten: Schalter **Avatar Beim Fernsehen nicht zuhören**.

### Verlauf und Internet

Der Avatar kann bei allen Geräten in die Vergangenheit schauen, die für den Sprachassistenten freigegeben sind: Verbrauch, frühere Werte, Schaltzeiten. Zahlen mit Langzeitstatistik reichen Jahre zurück, alles andere so weit, wie der Recorder es aufhebt (normal 10 Tage). Das braucht Home Assistant 2026.12 oder neuer und keine Einstellung; auch andere Assistenten mit „Gerätesteuerung“ können es nutzen.

Der Schalter **Avatar Internet erlaubt** (auch im Avatar Studio → Einstellungen) legt fest, ob er im Internet suchen darf. Er ist anfangs aus. Gesucht wird mit Google über die Live-Modelle deiner **Google-Gemini-Integration**, für die Google die Suche auch im kostenlosen Tarif anbietet. An die Suche geht nur die Frage, nicht der Zustand deines Hauses.

Der Schalter **Avatar Alle Sensoren lesen** lässt ihn jeden Sensor und jedes Gerät nachschlagen, auch nicht freigegebene. Das gilt nur zum Lesen und hält die Liste kurz, die an die KI geht. Verbrauch und Erzeugung kommen aus dem Energie-Dashboard.

## Geräte

Die Figuren werden live in 3D gezeichnet. Gedacht ist das für einen Mini-PC ab Intel N100 oder ein kräftiges Android-Tablet mit aktuellem Chrome. Auf schwächeren Geräten verringert die Karte von selbst die Auflösung.

## Eigene Köpfe und Körper

[`tools/rocketbox`](tools/rocketbox) wandelt weitere Figuren aus der freien Microsoft-Rocketbox-Bibliothek um. Das Ergebnis liegt in `frontend/models/heads/<id>` und `frontend/models/bodies/<id>`. Damit sie im Studio auswählbar sind, kommen sie zusätzlich in die Listen `head` und `body` in `studio.js`.

## Lizenz

Code: MIT. Figuren, Stimme und Bibliotheken: siehe [LICENSES.md](custom_components/avatar/LICENSES.md). Hobbyprojekt ohne Anspruch auf Support.
