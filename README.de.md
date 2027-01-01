<p align="center">
  <img src="docs/assets/hero.svg" width="100%"
    alt="agent2reader: ein Web-Reader für Ihre Markdown-Notizen">
</p>

<p align="center">
  <b>Lesen Sie Ihre eigenen Notizen in jedem Browser: am Computer oder auf dem Telefon.</b><br>
  agent2reader macht aus einem Ordner mit Markdown-Notizen eine private Website mit Suche,<br>
  einer Karte der Verbindungen zwischen Ihren Notizen und einer KI, die Sie dazu befragen können.
</p>

<p align="center">
  <a href="#ausprobieren"><b>Ausprobieren</b></a> ·
  <a href="#so-sieht-es-aus">Screenshots</a> ·
  <a href="#was-sie-damit-tun-können">Was Sie damit tun können</a> ·
  <a href="#wege-es-zu-betreiben">Auf dem Telefon</a> ·
  <a href="#datenschutz">Datenschutz</a> ·
  <a href="#faq">FAQ</a> ·
  <a href="#dokumentation">Doku</a>
</p>

<p align="center">
  <a href="https://github.com/jcaol/agent2reader/actions/workflows/ci.yml"><img
    src="https://github.com/jcaol/agent2reader/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg"
    alt="Lizenz: MIT"></a>
  <img src="https://img.shields.io/badge/node-22%2B-2f5d50.svg" alt="Node 22 oder neuer">
  <img src="https://img.shields.io/badge/PWA-installable-0d9488.svg" alt="Installierbare PWA">
  <img src="https://img.shields.io/badge/works-offline-c2410c.svg" alt="Funktioniert offline">
</p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="README.ja.md">日本語</a> ·
  <b>Deutsch</b> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.pt-BR.md">Português (Brasil)</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.ko.md">한국어</a> ·
  <a href="README.zh-TW.md">繁體中文</a>
</p>

**Es ist für Sie, wenn** Sie Notizen in Markdown führen (reine Textdateien mit der Endung `.md`) und sie
bequem lesen möchten, außerhalb des Programms, in dem Sie sie schreiben. Ein Obsidian-Vault, ein
Logseq-Graph, ein Wiki, das eine KI für Sie geschrieben hat, oder ein gewöhnlicher Ordner genügt.

**Es ist kein** Ort zum Schreiben: Ihre Notizen bearbeiten Sie weiter dort, wo Sie es jetzt tun. Es ist
auch kein gehosteter Dienst: Sie betreiben es selbst, auf Ihrem Computer, einem Server oder mit einem
Cloudflare-Konto.

- **Nichts zu importieren.** Es liest den Ordner, wie er ist, und ändert standardmäßig nichts darin.
- **Funktioniert offline.** Nach dem ersten Besuch liegt eine Kopie Ihrer Notizen im Browser. Auf anderen
  Geräten braucht das eine HTTPS-Adresse.
- **KI ist freiwillig.** Nur der Bildschirm „KI fragen“ braucht einen KI-Anbieter und Ihren eigenen
  Schlüssel. Alles andere funktioniert ohne.

## Ausprobieren

Was Sie brauchen, ehrlich gesagt:

- **Einen Computer mit [Node.js](https://nodejs.org) 22 oder neuer und git.** Die automatischen Tests
  laufen nur unter Linux. Unter macOS sind die Befehle dieselben, aber es ist dort nicht getestet, unter
  Windows ebenso wenig.
- **Ein Terminal**, um drei Befehle einzufügen. Ein grafisches Installationsprogramm gibt es nicht.
- **Etwa 400 MB freien Speicherplatz** und ein paar Minuten für den ersten Start.
- **Einen Ordner mit Notizen.** Wenn Sie keinen zur Hand haben, nehmen Sie das Beispiel weiter unten.

Setzen Sie den Pfad Ihrer eigenen Notizen anstelle von `~/Notes` ein. Ein Name mit Leerzeichen braucht
Anführungszeichen, so: `~/"My Notes"`.

```bash
git clone https://github.com/jcaol/agent2reader.git && cd agent2reader
npm install && npm run build
npm run gateway -- ~/Notes                # http://127.0.0.1:8780/
```

Öffnen Sie http://127.0.0.1:8780/ im Browser und drücken Sie **Verbinden**. Lassen Sie „Gateway-Adresse“
und „Token“ leer: Sie brauchen beides nur, wenn die Notizen auf einem anderen Rechner liegen. Ihre Notizen
erscheinen, und nur dieser Computer kann die Adresse öffnen.

**Lassen Sie das Terminal offen**, während Sie lesen; `Strg+C` darin beendet das Programm. Um es an einem
anderen Tag wieder zu starten, gehen Sie zurück in den Ordner (`cd agent2reader`) und führen nur die
letzte der drei Zeilen aus.

**Keine Notizen zur Hand?** Führen Sie statt der letzten Zeile `npm run demo` aus. Das stellt das Beispiel
aus den Screenshots unter http://127.0.0.1:8791/ bereit, mit dem Token `demo-token-demo-token`, und
braucht `python3`.

**Mehrere Ordner?** Geben Sie alle an: `npm run gateway -- ~/Notes ~/Work/wiki`. Jeder wird eine eigene
*Wissensbasis* (KB), und in der App wechseln Sie zwischen ihnen.

Um auch auf dem Telefon zu lesen, siehe [Wege, es zu betreiben](#wege-es-zu-betreiben).

## So sieht es aus

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/map-dark.webp">
  <img src="docs/assets/map-light.webp" width="100%"
    alt="Die Wissenskarte einer Beispiel-KB: 268 Seiten in acht farbigen, benannten Clustern, daneben
    die Liste der Themen und die Seiten, die sie verbinden">
</picture>
</p>

<p align="center">
  <img src="docs/assets/feed.webp" width="405"
    alt="Der Feed: Tabs, Schlagwörter und Artikel nach Monaten mit ihrem ersten Absatz">
  <img src="docs/assets/map-page.webp" width="405"
    alt="Die Karte mit der Seite Reranking im Fokus: Linien zu den Seiten, mit denen sie verlinkt ist, jeweils mit Namen, der Rest der Karte blass">
  <br><i>Der Feed mit seinen Schlagwörtern; und eine Seite im Fokus auf der Karte, mit den Seiten, mit denen sie verlinkt ist.</i>
</p>

<p align="center">
  <img src="docs/assets/page.webp" width="405"
    alt="Das Ende einer Seite: Links zu anderen Seiten, einer davon gestrichelt, weil es die Seite noch nicht gibt, und die Liste der Rückverweise">
  <img src="docs/assets/ask.webp" width="405"
    alt="Eine Antwort auf dem Fragen-Bildschirm: drei Punkte, jeder mit nummerierter Quellenangabe, und die an das Modell gesendeten Seiten">
  <br><i>Das Ende einer Seite: Ein gestrichelter Link hat noch keine Seite, danach folgen die Rückverweise. Eine Antwort von „KI fragen“ mit ihren Quellenangaben.</i>
</p>

<p align="center">
  <img src="docs/assets/page-files.webp" width="405"
    alt="Ein Bild auf einer Seite: ein Balkendiagramm, darunter ein Link zu einer PDF-Datei">
  <br><i>Ein Bild aus den Notizen und ein Link, der ein PDF herunterlädt.</i>
</p>

<p align="center">
  <img src="docs/assets/language.webp" width="100%"
    alt="Der Anfang der Einstellungen in jeder der acht Sprachen der Oberfläche: Englisch, Deutsch, Spanisch, Französisch, Japanisch, Koreanisch, Kantonesisch und traditionelles Chinesisch">
  <br><i>Der Anfang der Einstellungen in den acht Sprachen der Oberfläche: Englisch, Deutsch, Spanisch und Französisch, in der zweiten Reihe Japanisch, Koreanisch, Kantonesisch und traditionelles Chinesisch.</i>
</p>

<p align="center">
  <img src="docs/assets/phone-digest.webp" width="300"
    alt="Auf einem Bildschirm in Telefongröße: der neueste Wochenüberblick, geöffnet im Feed">
  <img src="docs/assets/phone-page.webp" width="300"
    alt="Auf einem Bildschirm in Telefongröße: eine Seite im dunklen Design">
  <br><i>Auf dem Telefon: der neueste Wochenüberblick und eine Seite im dunklen Design.</i>
</p>

*Screenshots der künstlich erzeugten Beispiel-KB. Die Antwort auf dem Fragen-Bildschirm wurde für das Bild
geschrieben; es wurde kein Modell aufgerufen.*

## Was Sie damit tun können

| | |
|---|---|
| **Stöbern** | Die neuesten Artikel zuerst, nach Monat und Schlagwort. Konzepte, Wochenüberblicke, gespeicherte Antworten („Fragen & Antworten“) und Originaltexte (die Texte, aus denen ein Wiki entstanden ist) haben eigene Tabs, ebenso die Seiten, die seit Ihrem letzten Besuch neu sind |
| **Lesen** | Links zwischen Notizen öffnen sich in der App, mit einer Vorschau, wenn Sie darauf zeigen. Jede Seite listet ihre *Rückverweise* auf (die Seiten, die auf sie verlinken) und hat ein Inhaltsverzeichnis und einen kleinen Graphen ihrer Nachbarn. Callouts und `==Hervorhebungen==` aus Obsidian, Aufgabenlisten und Fußnoten funktionieren auch, außer in `agent2kb`-KBs |
| **Finden** | Durchsuchen Sie den ganzen Text, auch offline: Gefunden wird eine Seite, die alle eingegebenen Wörter enthält (die ersten acht zählen). `Strg/Cmd+K` oder `/` springt über den Titel zu einer Seite und bietet zuerst Ihre Favoriten und zuletzt geöffneten Seiten an |
| **Die Karte ansehen** | Ihre Notizen als benannte Gruppen verlinkter Seiten: [mehr dazu unten](#die-karte) |
| **Fragen** | Stellen Sie einer KI eine Frage. Sie antwortet aus Ihren Notizen und sagt, welche Seiten sie verwendet hat: [mehr dazu unten](#ki-fragen) |
| **Markieren** | Nehmen Sie eine Seite in die Favoriten auf oder markieren Sie eine Stelle und fügen Sie eine Notiz hinzu. Wird nur auf diesem Gerät gespeichert |
| **Bilder und Dateien** | PNG-, JPEG-, GIF-, WebP- und AVIF-Bilder werden auf der Seite gezeigt. PDF-, Word-, Excel-, PowerPoint- und EPUB-Dateien (DOCX, XLSX, PPTX) werden heruntergeladen. Jeweils bis zu 25 MB; SVG und alles andere wird nur mit Namen angezeigt. Für eine KB können Sie das [abschalten](docs/sources.md#pictures-and-other-files) |
| **Fehlenden Links folgen** | Ein Link zu einer Seite, die noch niemand geschrieben hat, öffnet eine Liste der Seiten, die sie erwähnen |
| **Trends erkennen** | Neue Artikel pro Monat, Schlagwörter nach Monat und welche Werkzeuge und Namen häufiger oder seltener vorkommen (dieser letzte Teil braucht ein Feld `entities:` in den Notizen) |
| **Wissen, wer es geschrieben hat** | In Wikis, die eine KI erstellt hat, sind Seiten als Primärquelle oder als KI-generiert gekennzeichnet. Ihre eigenen Notizen tragen kein solches Etikett |
| **Anpassen** | Ein helles oder dunkles Design oder das Ihres Systems; Text von 14 bis 28 px |

**Sprachen.** Die Oberfläche gibt es auf Englisch, Deutsch, Spanisch, Französisch, Japanisch, Koreanisch,
Kantonesisch und traditionellem Chinesisch. Die letzten beiden sind getrennte Einträge: Kantonesisch, wie
es gesprochen wird, in traditionellen Schriftzeichen, und die chinesische Standardschriftsprache. Die
Oberfläche startet in der ersten Sprache Ihres Browsers, die sie beherrscht, sonst auf Englisch; ändern
können Sie das in den Einstellungen. Ist der Browser auf Kantonesisch (`yue`) eingestellt, startet sie auf
Kantonesisch, bei jedem anderen Chinesisch auf traditionellem Chinesisch. Die Texte auf Deutsch, Spanisch,
Französisch, Japanisch, Koreanisch und traditionellem Chinesisch sowie die Übersetzungen dieser Seite sind
maschinell erstellt und nicht von Muttersprachlern geprüft. Ihre Notizen werden nie übersetzt. Eine
Seite kann ihre eigene Sprache nennen (`lang: ja`), damit chinesische, japanische und koreanische Zeichen
ihre richtige Form bekommen; ohne diese Angabe [erschließt die App sie aus dem
Text](docs/sources.md#the-language-of-a-page).

### Die Karte

Ein paar tausend Notizen, als ein einziges Netz gezeichnet, sind ein Wollknäuel. Diese Karte ist zum Lesen
gemacht:

- **Themen.** Seiten, die aufeinander verlinken, stehen beieinander. Ein Thema heißt nach seiner am besten
  verbundenen Konzeptseite oder, wenn es keine hat, nach seiner am besten verbundenen Seite. Die acht
  größten Themen haben eine Farbe.
- **Hineinzoomen** von der ganzen Karte zu einem Thema, einem Unterthema, dann zu einer Seite und ihren
  Links. Die Zurück-Taste und `Esc` führen wieder hinaus.
- **Sie bleibt gleich.** Dieselben Notizen ergeben dieselbe Karte, und wenn Sie welche hinzufügen, bleibt
  der Rest ungefähr da, wo er war.
- **Ideen.** Neben der Karte: Seiten, die mehrere Themen verbinden, große Themen mit wenigen Links
  zueinander, Themen, die Sie erwähnen, über die Sie aber nie geschrieben haben, und Seiten ohne Links.
- **Filter.** Färben Sie nach Thema, Art oder Alter; blenden Sie Seiten nach Art, Zahl der Links oder
  Datum aus; oder spielen Sie die Monate als Zeitleiste ab.

Originaltexte, gespeicherte Antworten und Überblicke sind nicht auf der Karte. Das erste Zeichnen dauert
bei 3.000 Seiten etwa 10 Sekunden; danach ist das Ergebnis auf dem Gerät gespeichert.

### KI fragen

- **Sie brauchen** einen Schlüssel von Anthropic (für Claude) oder einen beliebigen Dienst mit einer
  OpenAI-kompatiblen Adresse, der Aufrufe aus einem Browser annimmt. Tragen Sie ihn in den Einstellungen
  ein; dort können Sie ihn auch testen. Die Kosten rechnet der Anbieter mit Ihnen ab.
- **Was gesendet wird:** Ihre Frage und die 8 am besten passenden Seiten (einstellbar von 3 bis 15). Die
  Antwort hat nummerierte Quellenangaben, die die Seite öffnen, und eine Liste von allem, was gesendet
  wurde. Eine Folgefrage sendet auch die früheren Fragen und Antworten.
- **Wie Seiten gefunden werden:** über die Wörter Ihrer Frage, nicht über ihre Bedeutung. "log" findet
  auch "logging", aber eine Frage zu einem Auto findet keine Notiz, in der nur "automobile" steht. [Was
  gefunden wird und was nicht](docs/sources.md#what-ask-finds).
- **Antworten können falsch sein.** Öffnen Sie zur Kontrolle die angegebenen Seiten.
- **Eine Antwort behalten:** Laden Sie sie als `.md`-Datei herunter. Oder lassen Sie die App Antworten in
  der KB speichern: Das ist aus, bis Sie mit `--save-answers` starten (in einer Konfigurationsdatei
  `save_answers: true` für die KB); danach ist „Antwort zur Wissensbasis hinzufügen“ standardmäßig
  angekreuzt. Jede Antwort wird eine neue Datei; Ihre Seiten werden nie geändert. [Wohin sie
  kommt](docs/sources.md#saving-answers-into-a-kb).
- **Bleiben Sie auf dem Bildschirm**, während eine Antwort geschrieben wird. Wenn Sie ihn verlassen, ist
  sie verloren.

## Wege, es zu betreiben

Fangen Sie auf Ihrem eigenen Computer an. Um auf dem Telefon oder anderen Computern zu lesen, brauchen Sie
einen der anderen Wege, denn sie geben der App eine Adresse mit HTTPS (das Schloss in der Adressleiste).
Ohne HTTPS behält ein Browser die App weder für die Offline-Nutzung noch installiert er sie wie eine App.

| Weg | Gut für | Was es braucht |
|---|---|---|
| **Ihr eigener Computer** | Lesen auf diesem Computer | die drei Befehle [oben](#ausprobieren) |
| **Ein Server, mit Docker** | Telefon, andere Computer, andere Personen | einen Server und einen Domainnamen für HTTPS. [Anleitung](docs/docker.md) |
| **Zusammen mit agent2kb** | ein Wiki, das eine KI aus Ihren Quellen baut | die Docker-Einrichtung von agent2kb, die diesen Reader für Sie starten kann. [Erste Schritte](https://github.com/jcaol/agent2kb/blob/main/docs/start-here.md), [Reader](https://github.com/jcaol/agent2kb/blob/main/docs/reader.md) |
| **Cloudflare vor Ihrem Computer** | Lesen von überall, während die Notizen zu Hause bleiben | ein Cloudflare-Konto und einen Computer, der eingeschaltet bleibt. [Anleitung](docs/cloudflare.md) |
| **Nur Cloudflare** | kein eigener Computer oder Server, der laufen muss | Notizen in einem Online-Speicher (einem S3-Bucket) und den kostenpflichtigen Tarif von Cloudflare (5 USD im Monat). Eine Kopie des Textes wird bei Cloudflare gespeichert. [Anleitung](docs/cloudflare-d1.md) |

**Anmeldung.** Außerhalb Ihres eigenen Computers startet die App nicht ohne eine Anmeldung mit Passwort
oder ein Zugriffstoken. Ein Befehl erstellt die Anmeldung mit einem zufälligen Passwort. Bei mehreren
Personen geben Sie jeder eine Rolle: *admin* (jede KB), *editor* (einige KBs, darf Antworten speichern)
oder *reader* (einige KBs, nur lesen). [Anleitung](docs/users.md).

**Weitere Einstellungen.** `npm run gateway -- --help` listet die Optionen auf.
[reader.example.yaml](reader.example.yaml) ist eine kommentierte Konfigurationsdatei, für S3-Buckets und
Einstellungen pro KB.

## So funktioniert es

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture-dark.svg">
  <img src="docs/assets/architecture-light.svg" width="100%"
    alt="So funktioniert agent2reader: Ein Gateway (ein Node-Prozess oder ein Cloudflare Worker) liest
    Ihre Notizen aus einem Ordner oder einem S3-Bucket, standardmäßig nur lesend; die App im Browser
    behält eine Kopie auf dem Gerät und kann über das Gateway suchen; „KI fragen“ sendet die Frage und
    die nötigen Seiten vom Gerät an Ihren eigenen LLM-Anbieter">
</picture>
</p>

Es gibt zwei Teile. Das **Gateway** ist ein kleines Programm, das dort läuft, wo Ihre Notizen liegen, und
sie liest. Die **App** läuft in Ihrem Browser: Sie holt die Seiten vom Gateway, behält eine Kopie und
erledigt das Suchen und Zeichnen auf Ihrem Gerät. Bei Cloudflare tritt ein *Worker* (ein kleines Programm,
das Cloudflare für Sie ausführt) an die Stelle des Gateways oder steht davor.

Das Gateway sucht alle 60 Sekunden nach geänderten Dateien, und die App holt nur, was sich geändert hat.
Originaltexte werden geholt, wenn Sie oder „KI fragen“ einen öffnen, und Bilder, wenn Sie sie ansehen;
offline sind sie also erst danach verfügbar. Bis zu 200 MB an Bildern und Dateien werden behalten.

### Was es lesen kann

Ordner auf dem Computer oder jeden S3-kompatiblen Speicher (AWS, Cloudflare R2, MinIO, SeaweedFS). Das
Gateway erkennt diese Layouts von selbst:

| Layout | Was es ist | Erkannt an |
|---|---|---|
| `obsidian` | ein Obsidian-Vault | einem Ordner `.obsidian/` |
| `logseq` | ein als Markdown geführter Logseq-Graph | `logseq/` mit `pages/` oder `journals/` |
| `llm-wiki` | ein von einer KI gepflegtes Wiki nach dem Muster von Andrej Karpathy | `wiki/`, meist mit `raw/` oder einer Datei wie `CLAUDE.md` daneben |
| `llm-wiki-flat` | dasselbe ohne den Ordner `wiki/` | `concepts/` oder `entities/`, mit Dateien wie `index.md` und `log.md` |
| `agent2kb` | eine mit [agent2kb](https://agent2kb.com) erstellte KB | `wiki/` und `outputs/` nebeneinander |
| `markdown` | jeder andere Ordner mit Markdown | allem anderen |

Das ist eine Vermutung, die Sie überstimmen können: Schreiben Sie zum Beispiel `layout: llm-wiki` für das
Wiki einer KI, das in Ihrem Vault liegt. `exclude:` lässt Dateien und Ordner weg. Die genauen Regeln, und
woher Titel, Daten und Schlagwörter kommen: [docs/sources.md](docs/sources.md#layouts).

### Wofür agent2kb nötig ist

Nur für eines: damit gespeicherte Antworten das Wiki verbessern.
[agent2kb](https://github.com/jcaol/agent2kb) ist ein eigenes Programm, in dem eine KI Ihre Quellen in ein
Wiki verwandelt. In einer `agent2kb`-KB wird eine gespeicherte Antwort berücksichtigt, wenn agent2kb das
nächste Mal läuft (`a2kb compile`). Der Reader kann das nicht starten. In jedem anderen Layout bleibt eine
gespeicherte Antwort eine eigene Seite. Alles andere funktioniert ohne agent2kb.

## Datenschutz

Die App verfolgt Sie nicht und braucht kein Konto bei uns. Was Ihr Gerät verlässt, hängt davon ab, was Sie
nutzen:

| Was Sie tun | Was gesendet wird | Wohin |
|---|---|---|
| Lesen, stöbern, die Karte nutzen | Nichts, sobald die Seiten auf dem Gerät sind | — |
| Synchronisieren oder einen Originaltext, ein Bild oder eine Datei zum ersten Mal öffnen | Welche Seite oder Datei Sie möchten | Ihr Gateway |
| Suchen, mit eingeschalteter Gateway-Suche (**Standard**) | Die Suchwörter | Ihr Gateway |
| **KI fragen** | **Ihre Frage und der Text der gefundenen Seiten** (bis zu 15 Seiten, je 12.000 Zeichen, insgesamt 80.000); bei einer Folgefrage auch die früheren Fragen, Antworten und Seitentitel | **Der von Ihnen gewählte KI-Anbieter, direkt von Ihrem Gerät** |
| KI fragen, mit eingeschalteter Gateway-Suche (**Standard**) | Die ganze Frage, um die Seiten zu finden | Ihr Gateway |
| Eine Seite mit Bildern von anderen Websites öffnen (werden standardmäßig geladen) | Ihre IP-Adresse | Diese Websites |

**Wenn Sie Cloudflare nutzen**, läuft alles zwischen Ihnen und dem Gateway dort hindurch, auch Suchwörter
und Fragen. Bei *Cloudflare vor Ihrem Computer* wird davon dort nichts gespeichert. Bei *Nur Cloudflare*
ist der Worker das Gateway: Der Text Ihrer Notizen wird bei Cloudflare in einer Datenbank (D1)
**gespeichert**, und Cloudflare besitzt den Schlüssel zu Ihrem Speicher; Bilder und Dateien laufen nur
hindurch. Das Anfrageprotokoll ist in beiden Fällen ausgeschaltet.

**Damit Suchwörter und Fragen nicht an das Gateway gehen**, schalten Sie „Auch auf dem Gateway suchen“ in
den Einstellungen aus. Die Suche und „KI fragen“ nutzen dann die Kopie auf dem Gerät, und „KI fragen“
wählt möglicherweise andere Seiten. Der KI-Anbieter erhält weiterhin die Frage und die Seiten. Ein
Originaltext, den „KI fragen“ braucht, wird weiterhin geholt, und eine Antwort, die Sie speichern, geht
weiterhin mit ihrer Frage an das Gateway.

**Ihr KI-Schlüssel und das Zugriffstoken** werden in diesem Browser gespeichert. Der Schlüssel geht nur an
den KI-Anbieter, das Token nur an das Gateway. Wenn Sie sich mit einem Passwort anmelden, gibt es kein
Token im Browser. Jeder, der Ihr Browserprofil benutzen kann, kann sie lesen: Entfernen Sie auf einem
gemeinsam genutzten Computer die Verbindung und den Schlüssel in den Einstellungen, wenn Sie fertig sind.

**Kosten, die Sie kennen sollten:** Mit Claude Opus 5.5, Sonnet 5.5 oder Fable 5.2 wird eine Frage, die
das Modell aus Sicherheitsgründen ablehnt, mit einem anderen Modell erneut versucht, und beide Versuche
können berechnet werden. Siehe die [Dokumentation von
Anthropic](https://platform.claude.com/docs/en/build-with-claude/refusals-and-fallback/pricing).

## Sicherheitshinweise

- **Die App kann keine Seite bearbeiten oder löschen.** Mit eingeschaltetem `save_answers` kann sie
  Antwortdateien hinzufügen, sonst nichts.
- **Ausgeliefert wird nur, was zur KB gehört:** ihre Markdown-Seiten sowie die Bilder und Dokumente, die
  eine Seite zeigt oder verlinkt. Versteckte Ordner und Links, die aus dem Ordner hinausführen, werden
  weggelassen.
- **Der Zugriff gilt pro KB, nicht pro Seite.** Wer eine KB lesen darf, kann sie ganz lesen. Wer eine
  Seite darin schreiben kann, kann auf jedes Bild oder Dokument darin verlinken, auch dort, wo Leser den
  Link kaum bemerken. [Einzelheiten](docs/sources.md#pictures-and-other-files).
- **Seiten gelten als nicht vertrauenswürdig**, da sie aus dem Web stammen können: Skripte, Formulare und
  Frames werden entfernt, auch aus den Antworten der KI, und der Browser wird angewiesen, nur die eigenen
  Skripte der App auszuführen.
- **Der KI-Schlüssel wird im Browser verwendet**, mit Absicht: Er bleibt bei Ihnen statt auf einem Server.

[SECURITY.md](SECURITY.md) enthält die Einzelheiten und beschreibt, wie Sie eine Sicherheitslücke
vertraulich melden.

## Vergleich mit anderen Ansätzen

agent2reader ist zum Lesen da, nicht zum Schreiben. Ihre Notizen bleiben in Ihrem Ordner oder Speicher,
und Sie öffnen sie unter einer Webadresse. Im Gegenzug halten Sie etwas in Betrieb: ein Gateway oder einen
Worker.

**Obsidian, mit Sync oder Publish**

- *Besser für* das Schreiben, seine größte Stärke; für Plugins; und auf Geräten, auf denen es sich
  installieren lässt. Es funktioniert offline, und es muss nichts in Betrieb gehalten werden. Die App ist
  kostenlos; Sync und Publish sind kostenpflichtige Zusätze.
- *Wo die Notizen liegen:* auf jedem Gerät. Auf den Servern von Obsidian bewahrt Sync eine
  Ende-zu-Ende-verschlüsselte Kopie auf und Publish die Seiten, die Sie auswählen.
- *Andere Leser:* Sync teilt einen Vault mit Personen, die die App installieren und ein eigenes
  Sync-Abonnement haben. Publish ist die nächste Alternative zu agent2reader: eine gehostete Website unter
  einer Webadresse, für alle oder für Personen mit Passwort, mit Suche, Graph und Vorschau beim
  Darüberfahren.
- *Zusammen:* Schreiben Sie in Obsidian und lesen Sie denselben Vault hier, auf einem Rechner ohne
  Obsidian oder mit einer anderen Auswahl an KBs für jede Person.

**Ein Generator für statische Websites, etwa Quartz oder MkDocs**

- *Besser für* das Veröffentlichen für alle: einfache Dateien, Seiten, die Suchmaschinen finden können,
  Themes, und nur ein Webhost ist zu betreiben. agent2reader ist für Notizen, die privat bleiben: Es hat
  eine Anmeldung, bittet Suchmaschinen, fernzubleiben, und braucht nach einer Änderung keinen Build.
- *Wo die Notizen liegen:* in Ihrem Repository und auf dem Webhost. Sie schreiben in Ihrem eigenen Editor
  und bauen dann neu.
- *Andere Leser:* alle, sofern der Host es nicht einschränkt. Standardmäßig nicht offline.
- *Link-Graph:* bei Quartz ein standardmäßig aktives Plugin; bei MkDocs ist keiner eingebaut.

**Ein gehosteter Notizdienst**

- *Besser für* ein Team, das gemeinsam schreibt, oft mehrere Personen gleichzeitig, und nichts betreiben
  möchte.
- *Wo die Notizen liegen:* auf den Servern des Anbieters. agent2reader belässt sie als Dateien an einem
  Ort Ihrer Wahl.
- *Andere Leser:* Konten und Freigabelinks, unter einer Webadresse oder in einer App. Offline-Nutzung und
  Link-Graphen hängen vom Dienst ab.

## FAQ

**Brauche ich agent2kb?** Nein. Jeder Ordner mit Markdown genügt; siehe [wofür agent2kb nötig
ist](#wofür-agent2kb-nötig-ist).

**Brauche ich eine KI oder einen Schlüssel?** Nur für „KI fragen“.

**Kann „KI fragen“ eine KI auf meinem eigenen Computer nutzen?** Die App kann jede OpenAI-kompatible
Adresse aufrufen, die Aufrufe aus einem Browser annimmt (CORS), etwa ein lokales Ollama; ein Schlüssel ist
dort freiwillig. Mit einem bestimmten lokalen Server wurde es nicht getestet.

**Kann ich darin eine Notiz bearbeiten?** Nein. Bearbeiten Sie sie dort, wo Sie es immer tun; die Änderung
erscheint hier nach der nächsten Synchronisierung.

**Funktioniert es in Safari oder Firefox?** Das ist noch nicht bekannt: Getestet wurde es nur in Chrome.
Berichte sind willkommen.

**Wie bringe ich es auf den Startbildschirm meines Telefons?** Öffnen Sie die HTTPS-Adresse im Browser des
Telefons und wählen Sie „Installieren“ oder „Zum Startbildschirm hinzufügen“. Die automatischen Tests
verwenden ein Chrome-Fenster in Telefongröße, kein echtes Telefon.

**Wie viele Notizen verträgt es?** Die größte KB, mit der es getestet wird, hat 3.300 Seiten.

### Grenzen

- Kein Bearbeiten, kein Import und keine App in den App-Stores.
- Ton und Video werden nur mit Namen angezeigt. Ein PDF wird heruntergeladen, nicht in der App gezeigt.
- Formeln und Mermaid-Diagramme erscheinen so, wie sie geschrieben sind, Code hat keine Farben, und eine
  eingebettete Notiz (`![[note]]`) ist ein Link.
- `#tags` im Text zählen nur in Obsidian-Vaults und Logseq-Graphen; Schlagwörter im Block mit Feldern am
  Anfang einer Datei (dem *Frontmatter*) zählen überall.
- Eine Markdown-Datei über 4 MB wird ausgelassen.
- Die Karte lässt sich nicht bearbeiten. Wie flüssig sie sich auf einer echten Grafikkarte bewegt, wurde
  nicht gemessen.

Was als Nächstes kommen könnte, steht in [ROADMAP.md](ROADMAP.md).

## Dokumentation

Die folgenden Dokumente sind auf Englisch.

| | |
|---|---|
| [docs/sources.md](docs/sources.md) | Ordner und S3-Buckets, die Layouts, Links, Speichern von Antworten, was bei einem Ausfall des Speichers geschieht |
| [docs/docker.md](docs/docker.md) | Auf einem Server mit Docker, HTTPS, das veröffentlichte Image |
| [docs/users.md](docs/users.md) | Mehrere Personen: Rollen, KBs pro Person, Passwörter |
| [docs/cloudflare.md](docs/cloudflare.md) | Ein Cloudflare Worker vor Ihrem Gateway |
| [docs/cloudflare-d1.md](docs/cloudflare-d1.md) | Nur Cloudflare: ein Worker mit einem D1-Index |
| [reader.example.yaml](reader.example.yaml) | Eine kommentierte Konfigurationsdatei |
| [CHANGELOG.md](CHANGELOG.md) | Was jedes Release enthält |
| [ROADMAP.md](ROADMAP.md) | Was als Nächstes kommen könnte |

## Mitwirken

In [CONTRIBUTING.md](CONTRIBUTING.md) finden Sie die Einrichtung, die Befehle, eine Übersicht über den
Quellcode und die auszuführenden Prüfungen. Bitte beachten Sie den [Verhaltenskodex](CODE_OF_CONDUCT.md)
und melden Sie Sicherheitsprobleme vertraulich, wie in [SECURITY.md](SECURITY.md) beschrieben.

## Marken

agent2reader ist ein unabhängiges Open-Source-Projekt. Es ist weder mit Obsidian, Anthropic, OpenAI,
Google, Amazon Web Services, Cloudflare noch mit einem anderen in diesem Repository genannten Unternehmen
oder Produkt verbunden, wird von ihnen nicht unterstützt und nicht gesponsert. Alle Produktnamen, Logos
und Marken sind Eigentum ihrer jeweiligen Inhaber und werden nur zur Beschreibung der Kompatibilität
verwendet.

## Lizenz

[MIT](LICENSE). agent2kb, der Compiler, ist ein eigenes Projekt und bleibt unter der AGPL-3.0. Die
Lizenzen der in die App eingebauten Pakete stehen in `third-party-notices.txt`, neben den Dateien der App.
