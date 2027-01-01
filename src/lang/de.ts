import type { Dictionary } from "../lib/i18n";

// German: du. „…“ for quotes.
export default {
  "Can't reach the gateway (offline, or the address is wrong).":
    "Das Gateway ist nicht erreichbar (offline oder falsche Adresse).",
  "Your login has expired. Please sign in again.":
    "Deine Anmeldung ist abgelaufen. Bitte melde dich erneut an.",
  "Your login has expired. Please sign in again.##on the sign-in page":
    "Deine Anmeldung ist abgelaufen. Bitte melde dich erneut an.",
  "This site isn't connected to a KB gateway yet.": "Diese Website ist noch mit keinem Gateway verbunden.",
  "The KB gateway isn't responding (the server or tunnel may be down).":
    "Das Gateway antwortet nicht (Server oder Tunnel ist möglicherweise ausgefallen).",
  "Too many requests. Wait a minute and try again.":
    "Zu viele Anfragen. Warte eine Minute und versuche es dann erneut.",
  "The server has not read this KB completely yet. Try again later ({why}).":
    "Der Server hat diese Wissensbasis noch nicht vollständig gelesen. Versuche es später erneut ({why}).",
  "Not added to the KB: it does not accept saved answers, or your role is read-only.":
    "Nicht zur Wissensbasis hinzugefügt: Sie nimmt keine Antworten an, oder du hast nur Leserechte.",
  "The storage did not confirm the answer; it may have been saved. You can save it again: the same answer is not stored twice.":
    "Der Speicher hat die Antwort nicht bestätigt; möglicherweise ist sie schon gespeichert. Du kannst sie noch einmal speichern: Dieselbe Antwort wird nicht doppelt abgelegt.",
  "The token is wrong or has been changed.": "Das Token ist falsch oder wurde geändert.",
  "The gateway rejects this origin (add --allow-origin on the server).":
    "Das Gateway lehnt diese Herkunft (Origin) ab (ergänze --allow-origin auf dem Server).",
  "The gateway rejects this host name (add --allow-host on the server).":
    "Das Gateway lehnt diesen Hostnamen ab (ergänze --allow-host auf dem Server).",
  "This KB isn't on the gateway.": "Diese Wissensbasis gibt es auf dem Gateway nicht.",
  "Gateway error {status}: {what}": "Gateway-Fehler {status}: {what}",
  "Signing out…": "Abmeldung läuft\u00a0…",
  "Loading…": "Wird geladen\u00a0…",
  "Couldn't load the KB": "Die Wissensbasis konnte nicht geladen werden",
  "Fetching the KB list…": "Liste der Wissensbasen wird abgerufen\u00a0…",
  "Try again": "Erneut versuchen",
  "Sign out": "Abmelden",
  "This site can't be reached right now": "Diese Website ist gerade nicht erreichbar",
  "It is not known yet whether to sign in. It is tried again by itself; there is no need to reload.":
    "Ob eine Anmeldung nötig ist, steht noch nicht fest. Es wird automatisch erneut versucht; du musst die Seite nicht neu laden.",
  "{language} could not be loaded, so the interface language has not changed. It is tried again when you are back online. If the app has just been updated, it has to be reloaded.":
    "{language} konnte nicht geladen werden, daher bleibt die Sprache der Oberfläche unverändert. Sobald du wieder online bist, wird es automatisch erneut versucht. Wurde die App gerade aktualisiert, muss sie neu geladen werden.",
  "Ctrl K": "Strg K",
  "Try again now": "Jetzt erneut versuchen",
  "Trying again…": "Neuer Versuch läuft\u00a0…",
  "KBs on a gateway at another address? Add it in Settings":
    "Wissensbasen auf einem Gateway mit anderer Adresse? In den Einstellungen hinzufügen",
  "Main menu": "Hauptmenü",
  "Switch KB": "Wissensbasis wechseln",
  "Home": "Start",
  "Map": "Karte",
  "Insights": "Einblicke",
  "Search": "Suche",
  "Ask AI##menu": "KI fragen",
  "Ask AI": "KI fragen",
  "Settings": "Einstellungen",
  "Go to page…": "Gehe zu Seite\u00a0…",
  "Built {date}": "Erstellt am {date}",
  "OK": "OK",
  "Your login has expired; you are viewing the copy on this device. <a>Sign in again</a> to sync.":
    "Deine Anmeldung ist abgelaufen; du siehst die Kopie auf diesem Gerät. <a>Melde dich erneut an</a>, um zu synchronisieren.",
  "This browser's storage can't be opened (a private window, for example). You can read while online, but the copy, highlights and notes are not kept.":
    "Der Speicher dieses Browsers lässt sich nicht öffnen (zum Beispiel in einem privaten Fenster). Online kannst du lesen, aber Kopie, Markierungen und Notizen bleiben nicht erhalten.",
  "This device has no storage space left, so the copy of the KB is incomplete. Everything can be read while online, but not offline, and new highlights may be lost. Free some space, then reload this page.":
    "Auf diesem Gerät ist kein Speicherplatz mehr frei, daher ist die Kopie der Wissensbasis unvollständig. Online kannst du alles lesen, offline nicht, und neue Markierungen können verloren gehen. Schaffe Platz und lade diese Seite dann neu.",
  "Another tab still has an older version of agent2reader open. Close it and this one continues.":
    "In einem anderen Tab ist noch eine ältere Version von agent2reader geöffnet. Schließe ihn, dann geht es hier weiter.",
  "Sign-out is not finished: the site could not be reached, so this browser may still be signed in there. It is tried again when you are back online or next open the app. On a shared computer, wait until it succeeds before you leave.":
    "Die Abmeldung ist nicht abgeschlossen: Die Website war nicht erreichbar, dieser Browser ist dort also vielleicht noch angemeldet. Es wird erneut versucht, sobald du wieder online bist oder die App das nächste Mal öffnest. Warte an einem gemeinsam genutzten Computer, bis es geklappt hat, bevor du gehst.",
  "The browser did not let the copy on this device be deleted. It is tried again when the app next opens; on a shared computer, clear this site's data in the browser's settings.":
    "Der Browser hat das Löschen der Kopie auf diesem Gerät nicht zugelassen. Beim nächsten Öffnen der App wird es erneut versucht; lösche an einem gemeinsam genutzten Computer die Daten dieser Website in den Browser-Einstellungen.",
  "Smaller text": "Kleinere Schrift",
  "Larger text": "Größere Schrift",
  "Larger text (now {size}px)": "Größere Schrift (jetzt {size} px)",
  "Light mode": "Heller Modus",
  "Dark mode": "Dunkler Modus",
  "Switch to {language}": "Zu {language} wechseln",
  "Not synced": "Nicht synchronisiert",
  "Reading local data…": "Lokale Daten werden gelesen\u00a0…",
  "Syncing {done}/{total}": "Synchronisiere {done}/{total}",
  "Checking for updates…": "Suche Updates\u00a0…",
  "Offline: using the local copy": "Offline: lokale Kopie",
  "Sync failed": "Synchronisierung fehlgeschlagen",
  "Synced {ago}": "Stand: {ago}",
  "Tap to sync now": "Tippen, um jetzt zu synchronisieren",
  "The server is not ready with this KB yet": "Der Server ist mit dieser Wissensbasis noch nicht so weit",
  "This device has no copy of this KB yet. Connect to the gateway for the first sync.":
    "Auf diesem Gerät gibt es noch keine Kopie dieser Wissensbasis. Für die erste Synchronisierung ist eine Verbindung zum Gateway nötig.",
  "Check connection settings": "Verbindungseinstellungen prüfen",
  "First sync in progress…": "Erste Synchronisierung läuft\u00a0…",
  "Downloaded {done} / {n} pages": {
    one: "{done} von {n} Seite heruntergeladen",
    other: "{done} von {n} Seiten heruntergeladen",
  },
  "Fetching the catalogue…": "Verzeichnis wird abgerufen\u00a0…",
  "Could not load the code that talks to Anthropic. Check the network and reload this page.":
    "Der Code für die Verbindung zu Anthropic konnte nicht geladen werden. Prüfe das Netzwerk und lade diese Seite neu.",
  "Stopped.": "Gestoppt.",
  "The model declined to answer (safety classifier). Try rephrasing, or another model.":
    "Das Modell hat die Antwort abgelehnt (Sicherheitsfilter). Formuliere die Frage anders oder probiere ein anderes Modell.",
  "The answer hit the length limit and may be cut short.":
    "Die Antwort hat die Längengrenze erreicht und ist möglicherweise abgeschnitten.",
  "The API key was refused. Check it in Settings.":
    "Der API-Schlüssel wurde abgelehnt. Prüfe ihn in den Einstellungen.",
  "This key may not use this model.": "Dieser Schlüssel darf dieses Modell nicht verwenden.",
  "Model \"{model}\" was not found.": "Das Modell „{model}“ wurde nicht gefunden.",
  "Rate or usage limit reached. Try again later.": "Nutzungslimit erreicht. Versuche es später erneut.",
  "Could not reach the Anthropic API. Check the network.":
    "Die Anthropic-API ist nicht erreichbar. Prüfe das Netzwerk.",
  "API error {status}: {what}": "API-Fehler {status}: {what}",
  "Could not reach {url} (network, or it does not accept calls from a browser).":
    "{url} ist nicht erreichbar (Netzwerkproblem, oder der Dienst nimmt keine Aufrufe aus einem Browser an).",
  "The API key was refused or lacks permission.":
    "Der API-Schlüssel wurde abgelehnt oder hat keine Berechtigung.",
  "API error {status}": "API-Fehler {status}",
  "The provider's content filter blocked this answer.":
    "Der Inhaltsfilter des Anbieters hat diese Antwort blockiert.",
  "No API key yet.": "Noch kein API-Schlüssel.",
  "Model \"{model}\" or this address was not found.":
    "Das Modell „{model}“ oder diese Adresse wurde nicht gefunden.",
  "Tap to load the image": "Tippen, um das Bild zu laden",
  "just now": "soeben",
  "# Marks · {kb}": "# Markierungen · {kb}",
  "too many subrequests in one step": "zu viele Unteranfragen in einem Schritt",
  "timed out": "Zeitüberschreitung",
  "the folder or a file in it is missing or not readable":
    "der Ordner oder eine Datei darin fehlt oder ist nicht lesbar",
  "the storage's name did not resolve": "der Name des Speichers konnte nicht aufgelöst werden",
  "a TLS problem": "ein TLS-Problem",
  "the connection failed": "die Verbindung ist fehlgeschlagen",
  "a Worker limit was hit": "ein Worker-Limit wurde erreicht",
  "unexpected error": "unerwarteter Fehler",
  "storage answered {status}": "der Speicher antwortete mit {status}",
  "storage gave something other than a listing": "der Speicher lieferte etwas anderes als eine Dateiliste",
  "storage cut the listing short": "der Speicher lieferte eine unvollständige Dateiliste",
  "storage could not be read ({why})": "der Speicher konnte nicht gelesen werden ({why})",
  "the gateway's log": "Protokoll des Gateways",
  "`detail` in the answer to POST /api/admin/sync": "`detail` in der Antwort auf POST /api/admin/sync",
  "{files} and {n} more; see {where}": {
    one: "{files} und {n} weitere; siehe {where}",
    other: "{files} und {n} weitere; siehe {where}",
  },
  "{n} pages deleted from the storage": {
    one: "{n} Seite im Speicher gelöscht",
    other: "{n} Seiten im Speicher gelöscht",
  },
  "{n} files to go": {
    one: "noch {n} Datei",
    other: "noch {n} Dateien",
  },
  "{failed} of {n} files could not be read: {why} ({files})": {
    one: "{failed} von {n} Datei konnte nicht gelesen werden: {why} ({files})",
    other: "{failed} von {n} Dateien nicht lesbar: {why} ({files})",
  },
  "not shown, because the storage refuses the file: {files} ({why})":
    "nicht angezeigt, weil der Speicher die Datei verweigert: {files} ({why})",
  "shown as plain text, because the frontmatter or the links cannot be understood: {files}":
    "als reiner Text angezeigt, weil Frontmatter oder Links nicht verständlich sind: {files}",
  "{failed} of {n} files could not be stored in the index; they are tried again ({files})": {
    one: "{failed} von {n} Datei konnte nicht im Index gespeichert werden; es wird erneut versucht ({files})",
    other: "{failed} von {n} Dateien nicht im Index gespeichert; es wird erneut versucht ({files})",
  },
  "{n} pages keep the title, date and links an earlier version gave them: the text leaves no room for new ones in the index ({files})": {
    one: "{n} Seite behält Titel, Datum und Links einer früheren Version: Der Text lässt im Index keinen Platz für neue ({files})",
    other: "{n} Seiten behalten Titel, Datum und Links einer früheren Version: Der Text lässt im Index keinen Platz für neue ({files})",
  },
  "{deleted}, still shown until the files waiting to be read have had their turn, in case one is the same page under a new name":
    "{deleted}; die Anzeige bleibt, bis die wartenden Dateien gelesen sind, falls eine davon dieselbe Seite unter neuem Namen ist",
  "{deleted}, may still be shown for up to {n} minutes, in case a file that cannot be read is the same page under a new name": {
    one: "{deleted}; die Anzeige bleibt noch bis zu {n} Minute, falls eine nicht lesbare Datei dieselbe Seite unter neuem Namen ist",
    other: "{deleted}; die Anzeige bleibt noch bis zu {n} Minuten, falls eine nicht lesbare Datei dieselbe Seite unter neuem Namen ist",
  },
  "{deleted}, removed, although not every new file could be read":
    "{deleted}; hier nicht mehr angezeigt, obwohl nicht jede neue Datei gelesen werden konnte",
  "Files the storage lists now: {listed}. Of {total} indexed pages, {missing} are missing, so the index was kept and nothing removed. If they were moved or deleted on purpose, an admin has to confirm it: {call}":
    "Dateien, die der Speicher jetzt auflistet: {listed}. Von {total} Seiten im Index fehlen {missing}; der Index wurde daher behalten und nichts entfernt. Wurden sie absichtlich verschoben oder gelöscht, muss eine Person mit Administratorrechten das bestätigen: {call}",
  "it is large, or its storage does not answer": "sie ist groß, oder ihr Speicher antwortet nicht",
  "it is still being indexed": "sie wird noch indexiert",
  "the catalogue is being rebuilt": "das Verzeichnis wird neu aufgebaut",
  "the KB's storage did not accept the file (is its key read-only?)":
    "der Speicher der Wissensbasis hat die Datei nicht angenommen (hat der Schlüssel nur Leserechte?)",
  "the KB's storage could not be read": "der Speicher der Wissensbasis konnte nicht gelesen werden",
  "the answer is too long (at most {n} characters)": "die Antwort ist zu lang (höchstens {n} Zeichen)",
  "the question is too long (at most {n} characters)": "die Frage ist zu lang (höchstens {n} Zeichen)",
  "the folder {folder} can no longer be opened; nothing is updated until it can, or is left out with exclude":
    "der Ordner {folder} lässt sich nicht mehr öffnen; bis er sich öffnen lässt oder mit exclude ausgeschlossen wird, wird nichts aktualisiert",
  "request too large": "Anfrage zu groß",
  "request failed": "Anfrage fehlgeschlagen",
  "the Worker is set to SIGN_IN \"gateway\", but the gateway has no users":
    "der Worker ist auf SIGN_IN \"gateway\" eingestellt, aber das Gateway hat keine Benutzer",
  "no sign-in has been set up for this site": "für diese Website ist keine Anmeldung eingerichtet",
  "the gateway returned no pages": "das Gateway hat keine Seiten geliefert",
  "too many files at once; try again in a moment": "zu viele Dateien auf einmal; versuche es gleich noch einmal",
  "too many long pages at once; try again in a minute": "zu viele lange Seiten auf einmal; versuche es in einer Minute erneut",
  "the knowledge base gateway answered {status}": "das Gateway der Wissensbasis antwortete mit {status}",
  "The answer to your last question: {what}": "Die Antwort auf deine letzte Frage: {what}",
  "You left Ask before the answer was finished, so it was not added to the KB.":
    "Du hast „KI fragen“ verlassen, bevor die Antwort fertig war; sie wurde daher nicht zur Wissensbasis hinzugefügt.",
  "your configured endpoint": "dein eingerichteter Endpunkt",
  "It is not a finished answer, so it was not added to the KB by itself.":
    "Die Antwort ist nicht vollständig und wurde daher nicht automatisch zur Wissensbasis hinzugefügt.",
  "{n} pages were not sent to the model due to the length limit: {titles}": {
    one: "{n} Seite wurde wegen der Längengrenze nicht an das Modell gesendet: {titles}",
    other: "{n} Seiten wurden wegen der Längengrenze nicht an das Modell gesendet: {titles}",
  },
  "No relevant pages found in the KB; the model has no sources to cite.":
    "In der Wissensbasis wurden keine passenden Seiten gefunden; das Modell hat keine Quellen zum Zitieren.",
  "Error: {what}": "Fehler: {what}",
  "The unfinished answer was not added to the KB by itself.":
    "Die unvollständige Antwort wurde nicht automatisch zur Wissensbasis hinzugefügt.",
  "Ask this KB with your own key. Each question finds the {n} most relevant pages and sends them with the question <b>directly</b> from this device to {provider} ({model}). The key is stored only in this browser and never passes through the gateway.":
    "Befrage diese Wissensbasis mit deinem eigenen Schlüssel. Zu jeder Frage werden die {n} passendsten Seiten gesucht und zusammen mit der Frage <b>direkt</b> von diesem Gerät an {provider} ({model}) gesendet. Der Schlüssel wird nur in diesem Browser gespeichert und läuft nie über das Gateway.",
  "no model chosen": "kein Modell gewählt",
  "To find the pages, the question also goes to your gateway's search; turn server search off in Settings to avoid that.":
    "Um die Seiten zu finden, geht die Frage auch an die Suche deines Gateways. Wenn du das nicht möchtest, schalte die Gateway-Suche in den Einstellungen aus.",
  "Server search is off: the pages are found on this device, and the question does not go to your gateway unless you add the answer to the KB. A source page that is picked and not on this device is still fetched from the gateway.":
    "Die Gateway-Suche ist aus: Die Seiten werden auf diesem Gerät gesucht, und die Frage geht nicht an dein Gateway, außer du fügst die Antwort zur Wissensbasis hinzu. Ein ausgewählter Originaltext, der nicht auf diesem Gerät liegt, wird weiterhin vom Gateway geholt.",
  "Not set up yet: go to <a>Settings → Ask AI</a> and enter an API key and model.":
    "Noch nicht eingerichtet: Gib unter <a>Einstellungen → KI fragen</a> einen API-Schlüssel und ein Modell ein.",
  "Finding relevant pages…": "Passende Seiten werden gesucht\u00a0…",
  "Ask a follow-up…": "Weiterfragen\u00a0…",
  "e.g. What do we know about Redis Cluster?": "z. B. Was wissen wir über Redis Cluster?",
  "This KB does not accept saved answers, or your role is read-only":
    "Diese Wissensbasis nimmt keine Antworten an, oder du hast nur Leserechte",
  "Add answer to KB": "Antwort zur Wissensbasis hinzufügen",
  "Add answer to KB (the server has not said yet whether it takes answers)":
    "Antwort zur Wissensbasis hinzufügen (der Server hat noch nicht mitgeteilt, ob er Antworten annimmt)",
  "Cannot add to KB right now (the server has not read it completely)":
    "Hinzufügen zur Wissensbasis gerade nicht möglich (der Server hat sie noch nicht vollständig gelesen)",
  "Cannot add to KB (not enabled, or read-only)":
    "Hinzufügen zur Wissensbasis nicht möglich (nicht aktiviert oder nur Leserechte)",
  "New conversation": "Neue Unterhaltung",
  "Stop": "Stopp",
  "Ask": "Fragen",
  "If {model}'s safety classifier refuses, the API retries once with a fallback model (may cost extra).":
    "Wenn der Sicherheitsfilter von {model} ablehnt, versucht es die API einmal mit einem Ersatzmodell (kann zusätzlich kosten).",
  "Not added to the KB: the server has not read it completely yet. Try again in a while.":
    "Nicht zur Wissensbasis hinzugefügt: Der Server hat sie noch nicht vollständig gelesen. Versuche es in einer Weile erneut.",
  "✓ Added to KB: <a>file</a>. It is searchable now; it is folded into the wiki pages when a2kb compile next runs on the backend (as derived context, never as a source).":
    "✓ Zur Wissensbasis hinzugefügt: <a>Datei</a>. Sie ist jetzt durchsuchbar; in die Wiki-Seiten fließt sie ein, wenn a2kb compile das nächste Mal im Backend läuft (als abgeleiteter Kontext, nie als Quelle).",
  "✓ Added to KB: <a>file</a>. Saved as a note of its own; no other page changes.":
    "✓ Zur Wissensbasis hinzugefügt: <a>Datei</a>. Als eigene Notiz gespeichert; keine andere Seite ändert sich.",
  "Thinking…": "Denkt nach\u00a0…",
  "Adding to the KB…": "Wird zur Wissensbasis hinzugefügt\u00a0…",
  "Retry adding to KB": "Hinzufügen erneut versuchen",
  "Add to KB": "Zur Wissensbasis hinzufügen",
  "Download .md": ".md herunterladen",
  "Pages sent to the model": "An das Modell gesendete Seiten",
  "Topic without a page": "Thema ohne Seite",
  "The KB has no page on this topic yet. It may appear after the next compile or <code>a2kb stubs</code>.":
    "Die Wissensbasis hat noch keine Seite zu diesem Thema. Sie kann nach dem nächsten Kompilieren oder nach <code>a2kb stubs</code> erscheinen.",
  "{n} pages mention it:": {
    one: "{n} Seite erwähnt es:",
    other: "{n} Seiten erwähnen es:",
  },
  "No pages mention this topic yet.": "Noch keine Seite erwähnt dieses Thema.",
  "Search all text for “{text}”": "Im gesamten Text nach „{text}“ suchen",
  "Weekly digest": "Wochenüberblick",
  "New##pages": "Neu",
  "Articles": "Artikel",
  "Concepts": "Konzepte",
  "Q&A": "Fragen & Antworten",
  "Sources": "Originaltexte",
  "← Back to all": "← Zurück zu allen",
  "{n} pages": {
    one: "{n} Seite",
    other: "{n} Seiten",
  },
  "{n} pages##on the map": {
    one: "{n} Seite",
    other: "{n} Seiten",
  },
  "{n} articles": {
    one: "{n} Artikel",
    other: "{n} Artikel",
  },
  "{n} articles##in Insights": {
    one: "{n} Artikel",
    other: "{n} Artikel",
  },
  "{n} concepts": {
    one: "{n} Konzept",
    other: "{n} Konzepte",
  },
  "{n} sources": {
    one: "{n} Originaltext",
    other: "{n} Originaltexte",
  },
  "My highlights": "Meine Markierungen",
  "This KB is not available on the server right now: still reading {n} files.": {
    one: "Diese Wissensbasis ist auf dem Server gerade nicht verfügbar: Noch {n} Datei wird gelesen.",
    other: "Diese Wissensbasis ist auf dem Server gerade nicht verfügbar: Noch {n} Dateien werden gelesen.",
  },
  "This KB is not available on the server right now; it may still be reading it.":
    "Diese Wissensbasis ist auf dem Server gerade nicht verfügbar; vielleicht wird sie noch gelesen.",
  "You see the copy on this device, with your highlights and stars. The next sync after the server is ready updates it.":
    "Du siehst die Kopie auf diesem Gerät mit deinen Markierungen und Favoriten. Sobald der Server bereit ist, bringt die nächste Synchronisierung sie auf den neuesten Stand.",
  "The server cannot read this KB's storage (last success: {when}), so what you see here may be incomplete or out of date: {why}. Please tell an admin.":
    "Der Server kann den Speicher dieser Wissensbasis nicht lesen (zuletzt erfolgreich: {when}); was du hier siehst, ist möglicherweise unvollständig oder veraltet: {why}. Bitte informiere die Administration.",
  "The server cannot read this KB's storage, so what you see here may be incomplete or out of date: {why}. Please tell an admin.":
    "Der Server kann den Speicher dieser Wissensbasis nicht lesen; was du hier siehst, ist möglicherweise unvollständig oder veraltet: {why}. Bitte informiere die Administration.",
  "This KB is empty on the server.": "Diese Wissensbasis ist auf dem Server leer.",
  "{n} new pages since last visit ({ago})": {
    one: "{n} neue Seite seit dem letzten Besuch ({ago})",
    other: "{n} neue Seiten seit dem letzten Besuch ({ago})",
  },
  "{n} new pages since last visit": {
    one: "{n} neue Seite seit dem letzten Besuch",
    other: "{n} neue Seiten seit dem letzten Besuch",
  },
  "Show new pages": "Neue Seiten anzeigen",
  "Mark all as seen": "Alle als gelesen markieren",
  "Starred": "Favoriten",
  "Filter concepts…": "Konzepte filtern\u00a0…",
  "Filter titles…": "Titel filtern\u00a0…",
  "mentioned in {n}": {
    one: "auf {n} Seite erwähnt",
    other: "auf {n} Seiten erwähnt",
  },
  "No matching pages.": "Keine passenden Seiten.",
  "Show more ({n} left)": "Mehr anzeigen (noch {n})",
  "Latest issue": "Neueste Ausgabe",
  "Read in full (key entities, new concepts, follow-ups) →":
    "Vollständig lesen (wichtige Namen, neue Konzepte, nächste Schritte) →",
  "Open this issue →": "Diese Ausgabe öffnen →",
  "Undated": "Ohne Datum",
  "{month}: {count}": "{month}: {count}",
  "{n} in the last 30 days": {
    one: "{n} in den letzten 30 Tagen",
    other: "{n} in den letzten 30 Tagen",
  },
  "Trends": "Trends",
  "Tool radar": "Tool-Radar",
  "New articles, last 30 days": "Neue Artikel, letzte 30 Tage",
  "Same as previous 30 days": "Wie in den 30 Tagen davor",
  "{change} (previous 30 days: {before})": "{change} (30 Tage davor: {before})",
  "Top tag (12 months)": "Häufigstes Schlagwort (12 Monate)",
  "No tags yet": "Noch keine Schlagwörter",
  "New tools (60 days)": "Neue Tools (60 Tage)",
  "See tool radar →": "Tool-Radar ansehen →",
  "New articles per month": "Neue Artikel pro Monat",
  "Tag × month": "Schlagwort × Monat",
  "Show numbers": "Zahlen anzeigen",
  "No tagged articles in the last 12 months.": "Keine Artikel mit Schlagwörtern in den letzten 12 Monaten.",
  "Articles per tag per month": "Artikel pro Schlagwort und Monat",
  "Tag": "Schlagwort",
  "Total": "Gesamt",
  "Fewer": "Weniger",
  "More": "Mehr",
  "Rising tags": "Schlagwörter im Aufwind",
  "Last 30 days above the monthly average of the 90 days before":
    "Letzte 30 Tage über dem Monatsdurchschnitt der 90 Tage davor",
  "Rising tools and names": "Tools und Namen im Aufwind",
  "Counted from the entities in article frontmatter": "Gezählt aus den entities im Frontmatter der Artikel",
  "Last 30 days": "Letzte 30 Tage",
  "Previous monthly average": "Monatsdurchschnitt davor",
  "Nothing notably rising in the last 30 days.": "In den letzten 30 Tagen kein auffälliger Anstieg.",
  "(before: {n}/month)": "(davor: {n}/Monat)",
  "Emerging": "Neu aufgetaucht",
  "First seen within 60 days, mentioned twice or more":
    "In den letzten 60 Tagen erstmals gesehen, mindestens zweimal erwähnt",
  "Hot": "Gefragt",
  "Mentioned three times or more in the last 30 days": "In den letzten 30 Tagen mindestens dreimal erwähnt",
  "Steady": "Beständig",
  "Comes up now and then": "Kommt ab und zu vor",
  "Fading": "Rückläufig",
  "Not seen for 90 days": "Seit 90 Tagen nicht gesehen",
  "No tools for the radar yet. The radar reads the <code>entities:</code> list in article frontmatter (written by agent2kb when compiling); a name counts only once it appears in two or more articles.":
    "Noch keine Tools für das Radar. Das Radar liest die Liste <code>entities:</code> im Frontmatter der Artikel (von agent2kb beim Kompilieren geschrieben); ein Name zählt erst, wenn er in mindestens zwei Artikeln vorkommt.",
  "From the <code>entities</code> of {articles} articles: {names} tools, products and names (mentioned in at least two). Tap one to see the articles that mention it.":
    "Gezählt aus den <code>entities</code> der Artikel. Artikel: {articles}. Tools, Produkte und Namen (in mindestens zwei erwähnt): {names}. Tippe auf einen Eintrag, um die Artikel dazu zu sehen.",
  "Find a tool…": "Tool suchen\u00a0…",
  "{n} more; use the search above.": "{n} weitere; nutze die Suche oben.",
  "← Back to tool radar": "← Zurück zum Tool-Radar",
  "Mentioned in {n} articles": {
    one: "In {n} Artikel erwähnt",
    other: "In {n} Artikeln erwähnt",
  },
  "first {date}": "zuerst {date}",
  "latest {date}": "zuletzt {date}",
  "Concept page: {title}": "Konzeptseite: {title}",
  "What does our KB know about {name}? How is it used, and what are its limits?":
    "Was wissen wir über {name}? Wie wird es eingesetzt, und wo liegen die Grenzen?",
  "Ask AI about {name}": "KI zu {name} fragen",
  "Show all {n}": "Alle {n} anzeigen",
  "Show all {n}##articles": "Alle {n} anzeigen",
  "Local link graph": "Lokales Linknetz",
  "Wrong username or password.": "Benutzername oder Passwort ist falsch.",
  "Too many attempts. Wait a minute and try again.":
    "Zu viele Versuche. Warte eine Minute und versuche es dann erneut.",
  "Sign-in isn't set up on this site yet.": "Auf dieser Website ist noch keine Anmeldung eingerichtet.",
  "Please sign in on this site directly.": "Bitte melde dich direkt auf dieser Website an.",
  "Can't reach the site. Check your network.": "Die Website ist nicht erreichbar. Prüfe dein Netzwerk.",
  "Couldn't sign in. Please try again later.": "Anmeldung nicht möglich. Bitte versuche es später erneut.",
  "Please sign in.": "Bitte melde dich an.",
  "Username": "Benutzername",
  "Password": "Passwort",
  "Remember me": "Angemeldet bleiben",
  "Stay signed in while you use it at least every 30 days; leave unticked on a shared computer":
    "Du bleibst angemeldet, solange du die App mindestens alle 30 Tage nutzt; an einem gemeinsam genutzten Computer nicht ankreuzen",
  "Signing in…": "Anmeldung läuft\u00a0…",
  "Sign in": "Anmelden",
  "Hide details": "Details ausblenden",
  "Show details": "Details einblenden",
  "Knowledge map": "Wissenskarte",
  "{n} links": {
    one: "{n} Link",
    other: "{n} Links",
  },
  "{n} main topics": {
    one: "{n} Hauptthema",
    other: "{n} Hauptthemen",
  },
  "Click a topic name to zoom in; click a dot to see which pages it links to; double-click to open a page.":
    "Klicke auf einen Themennamen, um hineinzuzoomen, und auf einen Punkt, um die verlinkten Seiten zu sehen; ein Doppelklick öffnet die Seite.",
  "Topics": "Themen",
  "{n} other small topics": {
    one: "{n} weiteres kleines Thema",
    other: "{n} weitere kleine Themen",
  },
  "Ideas": "Ideen",
  "Bridge pages": "Brückenseiten",
  "Pages that link several topics; new ideas often appear where they meet.":
    "Seiten, die mehrere Themen verbinden; neue Ideen entstehen oft dort, wo sie sich treffen.",
  "Links to {topics}": "Verbunden mit {topics}",
  "Unconnected topics": "Unverbundene Themen",
  "Neither is small, but they have far fewer links between them than expected. Worth asking why.":
    "Beide sind nicht klein, haben aber viel weniger Links untereinander als zu erwarten. Die Frage nach dem Warum lohnt sich.",
  "The topics \"{a}\" and \"{b}\" are barely connected in my KB. How are they related? Are there approaches or conclusions one could borrow from the other?":
    "Die Themen „{a}“ und „{b}“ sind in meiner Wissensbasis kaum verbunden. Wie hängen sie zusammen? Gibt es Ansätze oder Ergebnisse, die sich vom einen auf das andere übertragen lassen?",
  "{n} links (about {expected} expected for their size)": {
    one: "{n} Link (bei dieser Größe wären etwa {expected} zu erwarten)",
    other: "{n} Links (bei dieser Größe wären etwa {expected} zu erwarten)",
  },
  "Often mentioned, no page yet": "Oft erwähnt, noch ohne Seite",
  "The KB telling you what it is still missing.": "Hier zeigt die Wissensbasis, was ihr noch fehlt.",
  "Pages with no links ({n})": "Seiten ohne Links ({n})",
  "They are not on the map.": "Sie sind nicht auf der Karte.",
  "Take me to a random page": "Zu einer zufälligen Seite",
  "Summarise the key points on the topic \"{topic}\" in my KB: what conclusions are shared, what claims contradict each other, and what deserves further research?":
    "Fasse die wichtigsten Punkte zum Thema „{topic}“ in meiner Wissensbasis zusammen: Welche Schlussfolgerungen stimmen überein, welche Aussagen widersprechen sich, und was verdient weitere Recherche?",
  "Whole map": "Ganze Karte",
  "{n} pages, {articles} of them articles": {
    one: "{n} Seite, davon Artikel: {articles}",
    other: "{n} Seiten, davon Artikel: {articles}",
  },
  "Ask AI about this topic": "KI zu diesem Thema fragen",
  "Subtopics": "Unterthemen",
  "Shown in different colours on the map. Click one to zoom in further.":
    "Auf der Karte farblich unterschieden. Klicke auf eines, um weiter hineinzuzoomen.",
  "Core pages": "Kernseiten",
  "The most linked pages in this topic.": "Die am stärksten verlinkten Seiten in diesem Thema.",
  "Latest articles": "Neueste Artikel",
  "Paths to other topics": "Wege zu anderen Themen",
  "Pages in this topic with the most links outside it.":
    "Seiten in diesem Thema mit den meisten Links nach außen.",
  "Pages this topic still lacks": "Seiten, die diesem Thema noch fehlen",
  "Back to topic": "Zurück zum Thema",
  "Open page": "Seite öffnen",
  "Linked topics": "Verlinkte Themen",
  "Linked pages ({n})": "Verlinkte Seiten ({n})",
  "Click one to walk over to it and keep exploring.":
    "Klicke auf eine Seite, um dorthin zu gehen und weiter zu stöbern.",
  "Article": "Artikel",
  "How does it connect to another page?": "Wie hängt sie mit einer anderen Seite zusammen?",
  "Pick another page and the map draws the most direct chain of links between them.":
    "Wähle eine andere Seite, und die Karte zeichnet die direkteste Linkkette zwischen beiden.",
  "Title of the other page…": "Titel der anderen Seite\u00a0…",
  "Other page": "Andere Seite",
  "Back": "Zurück",
  "The other page is not on the map (it may have no links).":
    "Die andere Seite ist nicht auf der Karte (vielleicht hat sie keine Links).",
  "How are \"{a}\" and \"{b}\" related?": "Wie hängen „{a}“ und „{b}“ zusammen?",
  "Back to \"{title}\"": "Zurück zu „{title}“",
  "Chain of links between the two pages": "Linkkette zwischen den beiden Seiten",
  "No path of links connects these two pages: they are in separate parts of the map.":
    "Keine Linkkette verbindet diese beiden Seiten: Sie liegen in getrennten Teilen der Karte.",
  "{n} steps. The route avoids large overview pages that link to everything and prefers more specific pages.": {
    one: "{n} Schritt. Der Weg meidet große Übersichtsseiten, die auf alles verlinken, und bevorzugt konkretere Seiten.",
    other: "{n} Schritte. Der Weg meidet große Übersichtsseiten, die auf alles verlinken, und bevorzugt konkretere Seiten.",
  },
  "Reverse": "Umkehren",
  "Ask AI how they relate": "KI nach dem Zusammenhang fragen",
  "7 days": "7 Tage",
  "30 days": "30 Tage",
  "90 days": "90 Tage",
  "1 year": "1 Jahr",
  "Layout failed": "Anordnen fehlgeschlagen",
  "No links to draw yet": "Noch keine Links zum Zeichnen",
  "The pages in this KB are not linked to each other yet.":
    "Die Seiten dieser Wissensbasis sind noch nicht miteinander verlinkt.",
  "{n} pages · click to zoom in": {
    one: "{n} Seite · zum Zoomen klicken",
    other: "{n} Seiten · zum Zoomen klicken",
  },
  "Location": "Position",
  "Find a page on the map…": "Auf der Karte suchen\u00a0…",
  "Find a page on the map": "Seite auf der Karte suchen",
  "Colour by": "Einfärben nach",
  "Topic##cluster": "Thema",
  "Type": "Art",
  "Age": "Alter",
  "Filter": "Filter",
  "Zoom in": "Vergrößern",
  "Zoom out": "Verkleinern",
  "Show all": "Alles anzeigen",
  "Stubs (no content yet)": "Platzhalter (noch ohne Inhalt)",
  "Minimum links: {n}": "Mindestzahl Links: {n}",
  "Show cross-topic links on the whole map": "Themenübergreifende Links auf der ganzen Karte zeigen",
  "Time": "Zeitraum",
  "All": "Alle",
  "Pages added since your last visit": "Seit deinem letzten Besuch hinzugefügte Seiten",
  "Watch the KB grow month by month from the first month":
    "Sieh zu, wie die Wissensbasis ab dem ersten Monat Monat für Monat wächst",
  "Timeline": "Zeitleiste",
  "Pause": "Pause",
  "Play": "Abspielen",
  "Go to month": "Gehe zu Monat",
  "Showing {shown} / {n} pages": {
    one: "{shown} von {n} Seite angezeigt",
    other: "{shown} von {n} Seiten angezeigt",
  },
  "Concept": "Konzept",
  "Stub": "Platzhalter",
  "Stub##badge": "Platzhalter",
  "Within 7 days": "Bis 7 Tage",
  "Within 30 days": "Bis 30 Tage",
  "Within 90 days": "Bis 90 Tage",
  "Older": "Älter",
  "Building the map…": "Karte wird erstellt\u00a0…",
  "Could not draw the map: {why}": "Die Karte konnte nicht gezeichnet werden: {why}",
  "My marks": "Meine Markierungen",
  "← Back to home": "← Zurück zum Start",
  "{n} marks. Stored only on this device; the KB itself is not changed. Signing out clears them, so export first to keep them.": {
    one: "{n} Markierung. Nur auf diesem Gerät gespeichert; die Wissensbasis selbst wird nicht verändert. Beim Abmelden wird sie gelöscht; exportiere sie vorher, wenn du sie behalten möchtest.",
    other: "{n} Markierungen. Nur auf diesem Gerät gespeichert; die Wissensbasis selbst wird nicht verändert. Beim Abmelden werden sie gelöscht; exportiere sie vorher, wenn du sie behalten möchtest.",
  },
  "No marks yet. Select some text on any page and tap “Highlight”.":
    "Noch keine Markierungen. Wähle auf einer Seite Text aus und tippe auf „Markieren“.",
  "Filter marks…": "Markierungen filtern\u00a0…",
  "Export Markdown": "Als Markdown exportieren",
  "(page no longer in the KB)": "(Seite nicht mehr in der Wissensbasis)",
  "Delete": "Löschen",
  "Page not found": "Seite nicht gefunden",
  "It may have been deleted or renamed in the KB.":
    "Vielleicht wurde sie in der Wissensbasis gelöscht oder umbenannt.",
  "Back to home": "Zurück zum Start",
  "Star": "Zu Favoriten hinzufügen",
  "Original link": "Ursprünglicher Link",
  "View source (raw)": "Originaltext ansehen (raw)",
  "Show on map": "Auf der Karte zeigen",
  "This page was written by AI from the wiki's sources and is not a primary source. Where they differ, trust the sources (raw/).":
    "Diese Seite hat eine KI aus den Quellen des Wikis geschrieben; sie ist keine Primärquelle. Bei Abweichungen gelten die Originaltexte (raw/).",
  "This page was synthesised by AI from other pages and is not a primary source. Where they differ, trust the articles and sources.":
    "Diese Seite hat eine KI aus anderen Seiten zusammengefasst; sie ist keine Primärquelle. Bei Abweichungen gelten die Artikel und Originaltexte.",
  "Stored on this device only": "Nur auf diesem Gerät gespeichert",
  "The page has changed; this passage can no longer be found.":
    "Die Seite wurde geändert; diese Stelle ist nicht mehr zu finden.",
  "Edit note": "Notiz bearbeiten",
  "Add note": "Notiz hinzufügen",
  "Backlinks": "Rückverweise",
  "Pages that mention this page": "Seiten, die diese Seite erwähnen",
  "Outgoing links": "Ausgehende Links",
  "Pages this page mentions": "Seiten, die diese Seite erwähnt",
  "Topics without a page": "Themen ohne Seite",
  "Contents": "Inhalt",
  "Link graph": "Linknetz",
  "Links here": "Verlinkt hierher",
  "Linked from here": "Von hier verlinkt",
  "Both": "Beides",
  "Highlight": "Markieren",
  "Highlight note": "Notiz zur Markierung",
  "Why highlight this? (optional)": "Warum markierst du das? (optional)",
  "Save": "Speichern",
  "Close": "Schließen",
  "Delete highlight": "Markierung löschen",
  "Go to page": "Gehe zu Seite",
  "Type a title to jump to a page…": "Titel eingeben, um zu einer Seite zu springen\u00a0…",
  "Recently viewed": "Zuletzt angesehen",
  "Search all text…": "Gesamten Text durchsuchen\u00a0…",
  "Also search via the gateway (by keyword, including sources not kept on this device; your search words, and each whole question you put to Ask AI, are sent to your gateway)":
    "Auch über das Gateway suchen (nach Stichwörtern, auch in Originaltexten, die nicht auf diesem Gerät liegen; deine Suchwörter und jede vollständige Frage an „KI fragen“ werden an dein Gateway gesendet)",
  "Gateway results": "Treffer vom Gateway",
  "Searching the gateway…": "Gateway wird durchsucht\u00a0…",
  "Can't reach the gateway; showing local results only.":
    "Das Gateway ist nicht erreichbar; es werden nur lokale Treffer angezeigt.",
  "On this device ({n})": "Auf diesem Gerät ({n})",
  "On this device": "Auf diesem Gerät",
  "No results for “{text}”. Every word must appear; try fewer words.":
    "Keine Treffer für „{text}“. Jedes Wort muss vorkommen; versuche es mit weniger Wörtern.",
  "Start typing to search the copy on this device. Works offline too.":
    "Tippe los, um die Kopie auf diesem Gerät zu durchsuchen. Das geht auch offline.",
  "Remove \"{name}\" and its copy on this device? (The KB itself is not affected.)":
    "„{name}“ und die Kopie auf diesem Gerät entfernen? (Die Wissensbasis selbst bleibt unverändert.)",
  "Clear the copy on this device and download it again?":
    "Die Kopie auf diesem Gerät löschen und neu herunterladen?",
  "The browser did not let the copy on this device be deleted.":
    "Der Browser hat das Löschen der Kopie auf diesem Gerät nicht zugelassen.",
  "Admin": "Administration",
  "Editor (can add answers)": "Bearbeiten (kann Antworten hinzufügen)",
  "Read only": "Nur lesen",
  "Same as the interface": "Wie die Oberfläche",
  "Same as the question": "Wie die Frage",
  "Connect your KB": "Verbinde deine Wissensbasis",
  "This app reads your notes (a folder or S3) through a reader gateway. Storage access stays on the server; here you only need the gateway's address and token. For a gateway on this machine (loopback) the token can be left empty.":
    "Diese App liest deine Notizen (ein Ordner oder S3) über ein Reader-Gateway. Der Zugriff auf den Speicher bleibt auf dem Server; hier brauchst du nur Adresse und Token des Gateways. Bei einem Gateway auf diesem Computer (Loopback) kann das Token leer bleiben.",
  "Account": "Konto",
  "Signed in: <b>{user}</b>": "Angemeldet: <b>{user}</b>",
  "Set by an admin": "Von der Administration festgelegt",
  "The site can't be reached right now to confirm who is signed in. You can still sign out.":
    "Die Website ist gerade nicht erreichbar, daher lässt sich nicht feststellen, wer angemeldet ist. Abmelden kannst du dich trotzdem.",
  "Sign out, and clear the KB copy, highlights and AI key on this device?":
    "Abmelden und die Kopie der Wissensbasis, die Markierungen und den KI-Schlüssel auf diesem Gerät löschen?",
  "Signing out deletes from this device: the KB copy with the pictures you looked at, your highlights and notes, starred and recently opened pages, the last place you were reading, and the Ask AI key, provider, address and model. The interface and answer languages, the appearance, the number of pages per question and the fact that this site has a sign-in stay; so do gateways you added yourself and their copies, which you remove separately. Sign out when you finish on a shared computer.":
    "Beim Abmelden wird von diesem Gerät gelöscht: die Kopie der Wissensbasis samt den angesehenen Bildern, deine Markierungen und Notizen, Favoriten und zuletzt geöffnete Seiten, die letzte Leseposition sowie Schlüssel, Anbieter, Adresse und Modell von „KI fragen“. Erhalten bleiben die Sprache der Oberfläche und der Antworten, das Erscheinungsbild, die Seitenzahl pro Frage und die Information, dass diese Website eine Anmeldung hat; ebenso selbst hinzugefügte Gateways und deren Kopien, die du separat entfernst. Melde dich an einem gemeinsam genutzten Computer ab, wenn du fertig bist.",
  "Language": "Sprache",
  "Interface": "Oberfläche",
  "AI answers": "KI-Antworten",
  "Pages and search snippets stay in their own language; AI answers are written in the language chosen here.":
    "Seiten und Suchauszüge bleiben in ihrer eigenen Sprache; KI-Antworten werden in der hier gewählten Sprache geschrieben.",
  "KB connections": "Verbindungen",
  "signed in on this site": "auf dieser Website angemeldet",
  "KB “{name}”": "Wissensbasis „{name}“",
  "In use": "In Verwendung",
  "Use": "Verwenden",
  "Remove": "Entfernen",
  "Add another gateway (advanced)": "Weiteres Gateway hinzufügen (für Fortgeschrittene)",
  "Sync now": "Jetzt synchronisieren",
  "Clear this copy and sync again": "Kopie löschen und neu synchronisieren",
  "Reading": "Lesen",
  "Appearance": "Erscheinungsbild",
  "Light": "Hell",
  "Dark": "Dunkel",
  "System##theme": "Wie das System",
  "Text size {size}px (lists, menus and pages scale together)":
    "Schriftgröße {size} px (Listen, Menüs und Seiten ändern sich gemeinsam)",
  "Load images from other sites (those sites see your IP address; when off, tap an image to load it)":
    "Bilder von anderen Websites laden (diese sehen deine IP-Adresse; wenn ausgeschaltet, lädt ein Bild erst nach dem Antippen)",
  "Also search on the gateway (by keyword): your search words, and each whole question you put to Ask AI, are sent to it. When off, only the copy on this device is searched and neither goes to the gateway's search; a source page that Ask AI picks and this device does not hold is still fetched from the gateway.":
    "Auch auf dem Gateway suchen (nach Stichwörtern): Deine Suchwörter und jede vollständige Frage an „KI fragen“ werden dorthin gesendet. Wenn ausgeschaltet, wird nur die Kopie auf diesem Gerät durchsucht, und nichts davon geht an die Suche des Gateways; ein Originaltext, den „KI fragen“ auswählt und der nicht auf diesem Gerät liegt, wird weiterhin vom Gateway geholt.",
  "Ask AI (with your own key)": "KI fragen (mit eigenem Schlüssel)",
  "The key is kept in this browser's localStorage only and goes straight from this device to the provider you choose, never through the server or into storage. When you ask, the question and the pages found go to that provider.":
    "Der Schlüssel liegt nur im localStorage dieses Browsers und geht von diesem Gerät direkt an den gewählten Anbieter, nie über den Server oder in den Speicher. Wenn du fragst, gehen die Frage und die gefundenen Seiten an diesen Anbieter.",
  "Provider": "Anbieter",
  "OpenAI-compatible endpoint (OpenRouter, Groq, local Ollama…)":
    "OpenAI-kompatibler Endpunkt (OpenRouter, Groq, lokales Ollama\u00a0…)",
  "Base URL": "Basis-URL",
  "API key": "API-Schlüssel",
  "May be empty for a local Ollama": "Kann bei lokalem Ollama leer bleiben",
  "Model": "Modell",
  "Other (enter a model ID)": "Anderes (Modell-ID eingeben)",
  "Model ID": "Modell-ID",
  "e.g. llama3.1": "z. B. llama3.1",
  "Pages sent per question: {n}": "Seiten pro Frage: {n}",
  "built {date}##after the version": "erstellt am {date}",
  "The test failed.": "Der Test ist fehlgeschlagen.",
  "Testing…": "Test läuft\u00a0…",
  "Test key": "Schlüssel testen",
  "Works ({model}, {ms} ms)": "Funktioniert ({model}, {ms} ms)",
  "Sends one tiny request, with the key, to {host} to confirm the key and model work.":
    "Sendet eine winzige Anfrage mit dem Schlüssel an {host}, um zu prüfen, ob Schlüssel und Modell funktionieren.",
  "This gateway has not read its KBs completely yet. Try again in a minute ({why}).":
    "Dieses Gateway hat seine Wissensbasen noch nicht vollständig gelesen. Versuche es in einer Minute erneut ({why}).",
  "This gateway has not read its KBs completely yet. Try again in a minute.":
    "Dieses Gateway hat seine Wissensbasen noch nicht vollständig gelesen. Versuche es in einer Minute erneut.",
  "This gateway offers no KB.": "Dieses Gateway bietet keine Wissensbasis an.",
  "Add a KB": "Wissensbasis hinzufügen",
  "Gateway address": "Gateway-Adresse",
  "Empty = {url}": "Leer = {url}",
  "Token": "Token",
  "The gateway's bearer token (may be empty on this machine)":
    "Bearer-Token (lokal auch leer)",
  "Display name (optional)": "Anzeigename (optional)",
  "Connecting…": "Verbindung wird hergestellt\u00a0…",
  "Connect": "Verbinden",
  "Editor": "Bearbeiten",
  "Reader##role": "Lesen",
  "Could not reach the site; try again.": "Die Website war nicht erreichbar; versuche es erneut.",
  "That user name is taken.": "Dieser Benutzername ist schon vergeben.",
  "A user name is 1–64 letters, digits or . _ @ -.":
    "Ein Benutzername besteht aus 1 bis 64 Buchstaben (ohne Umlaute), Ziffern oder . _ @ -.",
  "An editor or reader needs at least one KB.":
    "Für die Rollen „Bearbeiten“ und „Lesen“ ist mindestens eine Wissensbasis nötig.",
  "You cannot remove or demote yourself.": "Du kannst dich nicht selbst entfernen oder herabstufen.",
  "The site must keep at least one admin.":
    "Mindestens ein Konto muss die Rolle „Administration“ behalten.",
  "One of those KBs does not exist.": "Eine dieser Wissensbasen gibt es nicht.",
  "Users": "Benutzer",
  "Admins see every KB, can save answers and manage users; editors see their KBs and can save answers; readers can only read. Changes apply at once.":
    "„Administration“ sieht alle Wissensbasen, kann Antworten speichern und Benutzer verwalten; „Bearbeiten“ sieht die zugewiesenen Wissensbasen und kann Antworten speichern; „Lesen“ kann nur lesen. Änderungen gelten sofort.",
  "Password for \"{name}\" (shown this once; hand it over privately):":
    "Passwort für „{name}“ (wird nur dieses eine Mal angezeigt; gib es vertraulich weiter):",
  "Copy": "Kopieren",
  "Hide": "Ausblenden",
  "You": "Du",
  "Role of {name}": "Rolle von {name}",
  "Make a new password for \"{name}\"? Their current sign-ins end at once.":
    "Neues Passwort für „{name}“ erstellen? Bestehende Anmeldungen enden sofort.",
  "New password": "Neues Passwort",
  "Remove \"{name}\"? They are signed out at once and can no longer sign in.":
    "„{name}“ entfernen? Das Konto wird sofort abgemeldet und kann sich nicht mehr anmelden.",
  "Every KB": "Alle Wissensbasen",
  "KBs they may see": "Sichtbare Wissensbasen",
  "Add a user": "Benutzer hinzufügen",
  "User name": "Benutzername",
  "Role": "Rolle",
  "Add and make a password": "Hinzufügen und Passwort erstellen",
  "Could not load this view": "Diese Ansicht konnte nicht geladen werden",
  "The app may have just been updated, or you are offline. Reloading usually fixes it; your copy and highlights are not affected.":
    "Vielleicht wurde die App gerade aktualisiert, oder du bist offline. Neu laden hilft meistens; deine Kopie und deine Markierungen sind nicht betroffen.",
  "Reload": "Neu laden",
  "Topic": "Thema",
  "Raw": "Original",
  "Digest": "Überblick",
  "System": "System",
  "Primary source": "Primärquelle",
  "AI-derived": "KI-generiert",
  "Placeholder page": "Platzhalterseite",
  "System page": "Systemseite",
  "New since last visit": "Neu seit dem letzten Besuch",
  "New##badge": "Neu",
  // pictures and files
  "This file is not in the KB.": "Diese Datei ist nicht in der Wissensbasis.",
  "This file is too large (25 MB at most).": "Diese Datei ist zu groß (höchstens 25\u00a0MB).",
  "This file is not what its name says, so it is not opened.": "Der Inhalt der Datei passt nicht zu ihrer Endung, deshalb wird sie nicht geöffnet.",
  "The KB's storage did not answer, or refused.": "Der Speicher der Wissensbasis hat nicht geantwortet oder den Zugriff verweigert.",
  "Could not be loaded; click to try again": "Konnte nicht geladen werden; zum Wiederholen klicken",
  "The browser cannot show this picture.": "Der Browser kann dieses Bild nicht anzeigen.",
  "Download": "Herunterladen",
  "{name}: {why}": "{name}: {why}",
} satisfies Dictionary;
