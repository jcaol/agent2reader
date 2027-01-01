import type { Dictionary } from "../lib/i18n";

// French: vous. A no-break space before : ; ! ? and inside « ».
export default {
  "Can't reach the gateway (offline, or the address is wrong).":
    "Passerelle injoignable (hors ligne, ou adresse incorrecte).",
  "Your login has expired. Please sign in again.": "Votre session a expiré. Reconnectez-vous.",
  "Your login has expired. Please sign in again.##on the sign-in page": "Votre session a expiré. Reconnectez-vous.",
  "This site isn't connected to a KB gateway yet.": "Ce site n’est encore relié à aucune passerelle.",
  "The KB gateway isn't responding (the server or tunnel may be down).":
    "La passerelle ne répond pas (le serveur ou le tunnel est peut-être arrêté).",
  "Too many requests. Wait a minute and try again.":
    "Trop de requêtes. Attendez une minute, puis réessayez.",
  "The server has not read this KB completely yet. Try again later ({why}).":
    "Le serveur n’a pas encore lu toute cette base. Réessayez plus tard ({why}).",
  "Not added to the KB: it does not accept saved answers, or your role is read-only.":
    "Réponse non ajoutée à la base\u00a0: elle n’accepte pas les réponses, ou votre rôle est en lecture seule.",
  "The storage did not confirm the answer; it may have been saved. You can save it again: the same answer is not stored twice.":
    "Le stockage n’a pas confirmé la réponse\u00a0; elle est peut-être déjà enregistrée. Vous pouvez l’enregistrer de nouveau\u00a0: la même réponse n’est pas stockée deux fois.",
  "The token is wrong or has been changed.": "Le jeton est incorrect ou a été changé.",
  "The gateway rejects this origin (add --allow-origin on the server).":
    "La passerelle refuse cette origine (ajoutez --allow-origin sur le serveur).",
  "The gateway rejects this host name (add --allow-host on the server).":
    "La passerelle refuse ce nom d’hôte (ajoutez --allow-host sur le serveur).",
  "This KB isn't on the gateway.": "Cette base n’existe pas sur la passerelle.",
  "Gateway error {status}: {what}": "Erreur de la passerelle {status}\u00a0: {what}",
  "Signing out…": "Déconnexion…",
  "Loading…": "Chargement…",
  "Couldn't load the KB": "Impossible de charger la base",
  "Fetching the KB list…": "Récupération de la liste des bases…",
  "Try again": "Réessayer",
  "Sign out": "Se déconnecter",
  "This site can't be reached right now": "Ce site est injoignable pour le moment",
  "It is not known yet whether to sign in. It is tried again by itself; there is no need to reload.":
    "On ne sait pas encore s’il faut se connecter. Un nouvel essai est fait automatiquement\u00a0; inutile de recharger la page.",
  "{language} could not be loaded, so the interface language has not changed. It is tried again when you are back online. If the app has just been updated, it has to be reloaded.":
    "Impossible de charger {language}\u00a0; la langue de l’interface n’a donc pas changé. Une nouvelle tentative aura lieu dès le retour de la connexion. Si l’application vient d’être mise à jour, il faut la recharger.",
  "Ctrl K": "Ctrl K",
  "Try again now": "Réessayer maintenant",
  "Trying again…": "Nouvel essai en cours…",
  "KBs on a gateway at another address? Add it in Settings":
    "Des bases sur une passerelle à une autre adresse\u00a0? Ajoutez-la dans les Réglages",
  "Main menu": "Menu principal",
  "Switch KB": "Changer de base",
  "Home": "Accueil",
  "Map": "Carte",
  "Insights": "Analyses",
  "Search": "Recherche",
  "Ask AI##menu": "IA",
  "Ask AI": "Demander à l’IA",
  "Settings": "Réglages",
  "Go to page…": "Aller à la page…",
  "Built {date}": "Compilé le {date}",
  "OK": "OK",
  "Your login has expired; you are viewing the copy on this device. <a>Sign in again</a> to sync.":
    "Votre session a expiré\u00a0; vous consultez la copie de cet appareil. <a>Reconnectez-vous</a> pour synchroniser.",
  "This browser's storage can't be opened (a private window, for example). You can read while online, but the copy, highlights and notes are not kept.":
    "Le stockage de ce navigateur est inaccessible (fenêtre privée, par exemple). Vous pouvez lire en ligne, mais la copie, les surlignages et les notes ne seront pas conservés.",
  "This device has no storage space left, so the copy of the KB is incomplete. Everything can be read while online, but not offline, and new highlights may be lost. Free some space, then reload this page.":
    "Cet appareil n’a plus d’espace libre\u00a0: la copie de la base est incomplète. Tout est lisible en ligne, mais pas hors ligne, et de nouveaux surlignages peuvent être perdus. Libérez de l’espace, puis rechargez cette page.",
  "Another tab still has an older version of agent2reader open. Close it and this one continues.":
    "Une ancienne version d’agent2reader est encore ouverte dans un autre onglet. Fermez-le et celui-ci reprendra.",
  "Sign-out is not finished: the site could not be reached, so this browser may still be signed in there. It is tried again when you are back online or next open the app. On a shared computer, wait until it succeeds before you leave.":
    "La déconnexion n’est pas terminée\u00a0: le site était injoignable, ce navigateur y est donc peut-être encore connecté. Un nouvel essai aura lieu à votre retour en ligne ou à la prochaine ouverture de l’application. Sur un ordinateur partagé, attendez que la déconnexion aboutisse avant de partir.",
  "The browser did not let the copy on this device be deleted. It is tried again when the app next opens; on a shared computer, clear this site's data in the browser's settings.":
    "Le navigateur n’a pas permis de supprimer la copie de cet appareil. Un nouvel essai aura lieu à la prochaine ouverture de l’application\u00a0; sur un ordinateur partagé, effacez les données de ce site dans les réglages du navigateur.",
  "Smaller text": "Texte plus petit",
  "Larger text": "Texte plus grand",
  "Larger text (now {size}px)": "Texte plus grand (actuellement {size}\u00a0px)",
  "Light mode": "Mode clair",
  "Dark mode": "Mode sombre",
  "Switch to {language}": "Changer de langue\u00a0: {language}",
  "Not synced": "Non synchronisé",
  "Reading local data…": "Lecture des données locales…",
  "Syncing {done}/{total}": "Synchronisation {done}/{total}",
  "Checking for updates…": "Recherche de mises à jour…",
  "Offline: using the local copy": "Hors ligne\u00a0: copie locale",
  "Sync failed": "Échec de la synchronisation",
  "Synced {ago}": "Synchro {ago}",
  "Tap to sync now": "Toucher pour synchroniser maintenant",
  "The server is not ready with this KB yet": "Le serveur n’est pas encore prêt pour cette base",
  "This device has no copy of this KB yet. Connect to the gateway for the first sync.":
    "Cet appareil n’a pas encore de copie de cette base. La première synchronisation nécessite une connexion à la passerelle.",
  "Check connection settings": "Vérifier les réglages de connexion",
  "First sync in progress…": "Première synchronisation en cours…",
  "Downloaded {done} / {n} pages": {
    one: "Téléchargement\u00a0: {done} sur {n} page",
    other: "Téléchargement\u00a0: {done} sur {n} pages",
  },
  "Fetching the catalogue…": "Récupération du catalogue…",
  "Could not load the code that talks to Anthropic. Check the network and reload this page.":
    "Impossible de charger le code qui communique avec Anthropic. Vérifiez le réseau et rechargez cette page.",
  "Stopped.": "Arrêté.",
  "The model declined to answer (safety classifier). Try rephrasing, or another model.":
    "Le modèle a refusé de répondre (filtre de sécurité). Reformulez la question ou essayez un autre modèle.",
  "The answer hit the length limit and may be cut short.":
    "La réponse a atteint la longueur maximale et peut être incomplète.",
  "The API key was refused. Check it in Settings.":
    "La clé API a été refusée. Vérifiez-la dans les Réglages.",
  "This key may not use this model.": "Cette clé ne permet pas d’utiliser ce modèle.",
  "Model \"{model}\" was not found.": "Modèle «\u00a0{model}\u00a0» introuvable.",
  "Rate or usage limit reached. Try again later.": "Limite d’utilisation atteinte. Réessayez plus tard.",
  "Could not reach the Anthropic API. Check the network.":
    "L’API d’Anthropic est injoignable. Vérifiez le réseau.",
  "API error {status}: {what}": "Erreur de l’API {status}\u00a0: {what}",
  "Could not reach {url} (network, or it does not accept calls from a browser).":
    "{url} est injoignable (problème de réseau, ou le service refuse les appels depuis un navigateur).",
  "The API key was refused or lacks permission.":
    "La clé API a été refusée ou n’a pas les droits nécessaires.",
  "API error {status}": "Erreur de l’API {status}",
  "The provider's content filter blocked this answer.":
    "Le filtre de contenu du fournisseur a bloqué cette réponse.",
  "No API key yet.": "Aucune clé API pour l’instant.",
  "Model \"{model}\" or this address was not found.": "Modèle «\u00a0{model}\u00a0» ou adresse introuvable.",
  "Tap to load the image": "Toucher pour charger l’image",
  "just now": "à l’instant",
  "# Marks · {kb}": "# Surlignages · {kb}",
  "too many subrequests in one step": "trop de sous-requêtes en une étape",
  "timed out": "délai dépassé",
  "the folder or a file in it is missing or not readable":
    "le dossier ou l’un de ses fichiers est absent ou illisible",
  "the storage's name did not resolve": "le nom du stockage n’a pas pu être résolu",
  "a TLS problem": "un problème TLS",
  "the connection failed": "la connexion a échoué",
  "a Worker limit was hit": "une limite du Worker a été atteinte",
  "unexpected error": "erreur inattendue",
  "storage answered {status}": "le stockage a répondu {status}",
  "storage gave something other than a listing":
    "le stockage a renvoyé autre chose qu’une liste de fichiers",
  "storage cut the listing short": "le stockage a renvoyé une liste de fichiers tronquée",
  "storage could not be read ({why})": "le stockage n’a pas pu être lu ({why})",
  "the gateway's log": "le journal de la passerelle",
  "`detail` in the answer to POST /api/admin/sync": "`detail` dans la réponse à POST /api/admin/sync",
  "{files} and {n} more; see {where}": {
    one: "{files} et {n} autre\u00a0; voir {where}",
    other: "{files} et {n} autres\u00a0; voir {where}",
  },
  "{n} pages deleted from the storage": {
    one: "{n} page supprimée du stockage",
    other: "{n} pages supprimées du stockage",
  },
  "{n} files to go": {
    one: "encore {n} fichier",
    other: "encore {n} fichiers",
  },
  "{failed} of {n} files could not be read: {why} ({files})": {
    one: "{failed} fichier sur {n} n’a pas pu être lu\u00a0: {why} ({files})",
    other: "lecture impossible de {failed} des {n} fichiers\u00a0: {why} ({files})",
  },
  "not shown, because the storage refuses the file: {files} ({why})":
    "non affiché, car le stockage refuse le fichier\u00a0: {files} ({why})",
  "shown as plain text, because the frontmatter or the links cannot be understood: {files}":
    "affiché en texte brut, car le frontmatter ou les liens sont incompréhensibles\u00a0: {files}",
  "{failed} of {n} files could not be stored in the index; they are tried again ({files})": {
    one: "{failed} fichier sur {n} n’a pas pu être ajouté à l’index\u00a0; nouvel essai prévu ({files})",
    other: "fichiers non ajoutés à l’index\u00a0: {failed} sur {n}\u00a0; nouvel essai prévu ({files})",
  },
  "{n} pages keep the title, date and links an earlier version gave them: the text leaves no room for new ones in the index ({files})": {
    one: "{n} page garde le titre, la date et les liens d’une version antérieure\u00a0: le texte ne laisse pas de place aux nouveaux dans l’index ({files})",
    other: "{n} pages gardent le titre, la date et les liens d’une version antérieure\u00a0: le texte ne laisse pas de place aux nouveaux dans l’index ({files})",
  },
  "{deleted}, still shown until the files waiting to be read have had their turn, in case one is the same page under a new name":
    "{deleted}\u00a0; affichage maintenu jusqu’à la lecture des fichiers en attente, au cas où l’un d’eux serait la même page sous un nouveau nom",
  "{deleted}, may still be shown for up to {n} minutes, in case a file that cannot be read is the same page under a new name": {
    one: "{deleted}\u00a0; affichage maintenu pendant {n} minute au plus, au cas où un fichier illisible serait la même page sous un nouveau nom",
    other: "{deleted}\u00a0; affichage maintenu pendant {n} minutes au plus, au cas où un fichier illisible serait la même page sous un nouveau nom",
  },
  "{deleted}, removed, although not every new file could be read":
    "{deleted}\u00a0; affichage supprimé, bien que certains nouveaux fichiers n’aient pas pu être lus",
  "Files the storage lists now: {listed}. Of {total} indexed pages, {missing} are missing, so the index was kept and nothing removed. If they were moved or deleted on purpose, an admin has to confirm it: {call}":
    "Fichiers listés actuellement par le stockage\u00a0: {listed}. Sur {total} pages de l’index, {missing} manquent\u00a0; l’index a donc été conservé et rien n’a été retiré. Si elles ont été déplacées ou supprimées volontairement, un administrateur doit le confirmer\u00a0: {call}",
  "it is large, or its storage does not answer": "elle est volumineuse, ou son stockage ne répond pas",
  "it is still being indexed": "l’indexation est en cours",
  "the catalogue is being rebuilt": "le catalogue est en cours de reconstruction",
  "the KB's storage did not accept the file (is its key read-only?)":
    "le stockage de la base n’a pas accepté le fichier (sa clé est-elle en lecture seule\u00a0?)",
  "the KB's storage could not be read": "le stockage de la base n’a pas pu être lu",
  "the answer is too long (at most {n} characters)": "la réponse est trop longue ({n} caractères au plus)",
  "the question is too long (at most {n} characters)": "la question est trop longue ({n} caractères au plus)",
  "the folder {folder} can no longer be opened; nothing is updated until it can, or is left out with exclude":
    "le dossier {folder} ne peut plus être ouvert\u00a0; rien n’est mis à jour tant qu’il ne s’ouvre pas ou n’est pas écarté avec exclude",
  "request too large": "requête trop volumineuse",
  "request failed": "la requête a échoué",
  "the Worker is set to SIGN_IN \"gateway\", but the gateway has no users":
    "le Worker est réglé sur SIGN_IN \"gateway\", mais la passerelle n’a aucun utilisateur",
  "no sign-in has been set up for this site": "aucune connexion n’est configurée pour ce site",
  "the gateway returned no pages": "la passerelle n’a renvoyé aucune page",
  "too many files at once; try again in a moment": "trop de fichiers à la fois\u00a0; réessayez dans un instant",
  "too many long pages at once; try again in a minute": "trop de longues pages à la fois\u00a0; réessayez dans une minute",
  "the knowledge base gateway answered {status}": "la passerelle de la base a répondu {status}",
  "The answer to your last question: {what}": "La réponse à votre dernière question\u00a0: {what}",
  "You left Ask before the answer was finished, so it was not added to the KB.":
    "Vous avez quitté «\u00a0Demander à l’IA\u00a0» avant la fin de la réponse\u00a0; elle n’a donc pas été ajoutée à la base.",
  "your configured endpoint": "le point d’accès que vous avez configuré",
  "It is not a finished answer, so it was not added to the KB by itself.":
    "La réponse n’est pas complète\u00a0; elle n’a donc pas été ajoutée automatiquement à la base.",
  "{n} pages were not sent to the model due to the length limit: {titles}": {
    one: "{n} page n’a pas été envoyée au modèle à cause de la limite de longueur\u00a0: {titles}",
    other: "{n} pages n’ont pas été envoyées au modèle à cause de la limite de longueur\u00a0: {titles}",
  },
  "No relevant pages found in the KB; the model has no sources to cite.":
    "Aucune page pertinente dans la base\u00a0; le modèle n’a aucune source à citer.",
  "Error: {what}": "Erreur\u00a0: {what}",
  "The unfinished answer was not added to the KB by itself.":
    "La réponse incomplète n’a pas été ajoutée automatiquement à la base.",
  "Ask this KB with your own key. Each question finds the {n} most relevant pages and sends them with the question <b>directly</b> from this device to {provider} ({model}). The key is stored only in this browser and never passes through the gateway.":
    "Interrogez cette base avec votre propre clé. Pour chaque question, les {n} pages les plus pertinentes sont recherchées et envoyées avec la question <b>directement</b> depuis cet appareil à {provider} ({model}). La clé est conservée uniquement dans ce navigateur et ne passe jamais par la passerelle.",
  "no model chosen": "aucun modèle choisi",
  "To find the pages, the question also goes to your gateway's search; turn server search off in Settings to avoid that.":
    "Pour trouver les pages, la question est aussi envoyée à la recherche de votre passerelle\u00a0; pour l’éviter, désactivez la recherche sur la passerelle dans les Réglages.",
  "Server search is off: the pages are found on this device, and the question does not go to your gateway unless you add the answer to the KB. A source page that is picked and not on this device is still fetched from the gateway.":
    "La recherche sur la passerelle est désactivée\u00a0: les pages sont recherchées sur cet appareil, et la question n’est pas envoyée à votre passerelle, sauf si vous ajoutez la réponse à la base. Un texte original retenu mais absent de cet appareil est tout de même récupéré auprès de la passerelle.",
  "Not set up yet: go to <a>Settings → Ask AI</a> and enter an API key and model.":
    "Pas encore configuré\u00a0: allez dans <a>Réglages → Demander à l’IA</a> pour saisir une clé API et un modèle.",
  "Finding relevant pages…": "Recherche des pages pertinentes…",
  "Ask a follow-up…": "Poser une autre question…",
  "e.g. What do we know about Redis Cluster?": "p. ex. Que savons-nous de Redis Cluster\u00a0?",
  "This KB does not accept saved answers, or your role is read-only":
    "Cette base n’accepte pas les réponses, ou votre rôle est en lecture seule",
  "Add answer to KB": "Ajouter la réponse à la base",
  "Add answer to KB (the server has not said yet whether it takes answers)":
    "Ajouter la réponse à la base (le serveur n’a pas encore indiqué s’il accepte les réponses)",
  "Cannot add to KB right now (the server has not read it completely)":
    "Ajout à la base impossible pour le moment (le serveur ne l’a pas encore lue en entier)",
  "Cannot add to KB (not enabled, or read-only)":
    "Ajout à la base impossible (non activé, ou lecture seule)",
  "New conversation": "Nouvelle conversation",
  "Stop": "Arrêter",
  "Ask": "Demander",
  "If {model}'s safety classifier refuses, the API retries once with a fallback model (may cost extra).":
    "Si le filtre de sécurité de {model} refuse, l’API réessaie une fois avec un modèle de secours (coût supplémentaire possible).",
  "Not added to the KB: the server has not read it completely yet. Try again in a while.":
    "Réponse non ajoutée à la base\u00a0: le serveur ne l’a pas encore lue en entier. Réessayez dans un moment.",
  "✓ Added to KB: <a>file</a>. It is searchable now; it is folded into the wiki pages when a2kb compile next runs on the backend (as derived context, never as a source).":
    "✓ Réponse ajoutée à la base\u00a0: <a>fichier</a>. On peut déjà la rechercher\u00a0; elle sera intégrée aux pages du wiki à la prochaine exécution d’a2kb compile sur le serveur (comme contexte dérivé, jamais comme source).",
  "✓ Added to KB: <a>file</a>. Saved as a note of its own; no other page changes.":
    "✓ Réponse ajoutée à la base\u00a0: <a>fichier</a>. Elle est enregistrée comme note à part\u00a0; aucune autre page ne change.",
  "Thinking…": "Réflexion en cours…",
  "Adding to the KB…": "Ajout à la base…",
  "Retry adding to KB": "Réessayer l’ajout à la base",
  "Add to KB": "Ajouter à la base",
  "Download .md": "Télécharger le .md",
  "Pages sent to the model": "Pages envoyées au modèle",
  "Topic without a page": "Sujet sans page",
  "The KB has no page on this topic yet. It may appear after the next compile or <code>a2kb stubs</code>.":
    "La base n’a pas encore de page sur ce sujet. Elle apparaîtra peut-être après la prochaine compilation ou après <code>a2kb stubs</code>.",
  "{n} pages mention it:": {
    one: "{n} page le mentionne\u00a0:",
    other: "{n} pages le mentionnent\u00a0:",
  },
  "No pages mention this topic yet.": "Aucune page ne mentionne encore ce sujet.",
  "Search all text for “{text}”": "Rechercher «\u00a0{text}\u00a0» dans tout le texte",
  "Weekly digest": "Résumé hebdomadaire",
  "New##pages": "Nouveautés",
  "Articles": "Articles",
  "Concepts": "Concepts",
  "Q&A": "Questions-réponses",
  "Sources": "Originaux",
  "← Back to all": "← Retour à tout",
  "{n} pages": {
    one: "{n} page",
    other: "{n} pages",
  },
  "{n} pages##on the map": {
    one: "{n} page",
    other: "{n} pages",
  },
  "{n} articles": {
    one: "{n} article",
    other: "{n} articles",
  },
  "{n} articles##in Insights": {
    one: "{n} article",
    other: "{n} articles",
  },
  "{n} concepts": {
    one: "{n} concept",
    other: "{n} concepts",
  },
  "{n} sources": {
    one: "{n} original",
    other: "{n} originaux",
  },
  "My highlights": "Mes surlignages",
  "This KB is not available on the server right now: still reading {n} files.": {
    one: "Cette base n’est pas disponible sur le serveur pour le moment\u00a0: encore {n} fichier à lire.",
    other: "Cette base n’est pas disponible sur le serveur pour le moment\u00a0: encore {n} fichiers à lire.",
  },
  "This KB is not available on the server right now; it may still be reading it.":
    "Cette base n’est pas disponible sur le serveur pour le moment\u00a0; la lecture est peut-être encore en cours.",
  "You see the copy on this device, with your highlights and stars. The next sync after the server is ready updates it.":
    "Vous consultez la copie de cet appareil, avec vos surlignages et vos favoris. Dès que le serveur sera prêt, la prochaine synchronisation la mettra à jour.",
  "The server cannot read this KB's storage (last success: {when}), so what you see here may be incomplete or out of date: {why}. Please tell an admin.":
    "Le serveur ne peut pas lire le stockage de cette base (dernière lecture réussie\u00a0: {when})\u00a0; ce que vous voyez ici peut être incomplet ou ancien\u00a0: {why}. Prévenez un administrateur.",
  "The server cannot read this KB's storage, so what you see here may be incomplete or out of date: {why}. Please tell an admin.":
    "Le serveur ne peut pas lire le stockage de cette base\u00a0; ce que vous voyez ici peut être incomplet ou ancien\u00a0: {why}. Prévenez un administrateur.",
  "This KB is empty on the server.": "Cette base est vide sur le serveur.",
  "{n} new pages since last visit ({ago})": {
    one: "{n} nouvelle page depuis la dernière visite ({ago})",
    other: "{n} nouvelles pages depuis la dernière visite ({ago})",
  },
  "{n} new pages since last visit": {
    one: "{n} nouvelle page depuis la dernière visite",
    other: "{n} nouvelles pages depuis la dernière visite",
  },
  "Show new pages": "Voir les nouvelles pages",
  "Mark all as seen": "Tout marquer comme vu",
  "Starred": "Favoris",
  "Filter concepts…": "Filtrer les concepts…",
  "Filter titles…": "Filtrer les titres…",
  "mentioned in {n}": {
    one: "mentionné dans {n} page",
    other: "mentionné dans {n} pages",
  },
  "No matching pages.": "Aucune page correspondante.",
  "Show more ({n} left)": "Afficher plus (encore {n})",
  "Latest issue": "Dernier numéro",
  "Read in full (key entities, new concepts, follow-ups) →":
    "Lire en entier (entités clés, nouveaux concepts, pistes à suivre) →",
  "Open this issue →": "Ouvrir ce numéro →",
  "Undated": "Sans date",
  "{month}: {count}": "{month}\u00a0: {count}",
  "{n} in the last 30 days": {
    one: "{n} ces 30 derniers jours",
    other: "{n} ces 30 derniers jours",
  },
  "Trends": "Tendances",
  "Tool radar": "Radar des outils",
  "New articles, last 30 days": "Nouveaux articles, 30 derniers jours",
  "Same as previous 30 days": "Comme les 30 jours précédents",
  "{change} (previous 30 days: {before})": "{change} (30 jours précédents\u00a0: {before})",
  "Top tag (12 months)": "Étiquette la plus fréquente (12 mois)",
  "No tags yet": "Pas encore d’étiquettes",
  "New tools (60 days)": "Nouveaux outils (60 jours)",
  "See tool radar →": "Voir le radar des outils →",
  "New articles per month": "Nouveaux articles par mois",
  "Tag × month": "Étiquette × mois",
  "Show numbers": "Afficher les nombres",
  "No tagged articles in the last 12 months.": "Aucun article étiqueté ces 12 derniers mois.",
  "Articles per tag per month": "Articles par étiquette et par mois",
  "Tag": "Étiquette",
  "Total": "Total",
  "Fewer": "Moins",
  "More": "Plus",
  "Rising tags": "Étiquettes en hausse",
  "Last 30 days above the monthly average of the 90 days before":
    "30 derniers jours au-dessus de la moyenne mensuelle des 90 jours précédents",
  "Rising tools and names": "Outils et noms en hausse",
  "Counted from the entities in article frontmatter":
    "Comptés d’après les entities du frontmatter des articles",
  "Last 30 days": "30 derniers jours",
  "Previous monthly average": "Moyenne mensuelle précédente",
  "Nothing notably rising in the last 30 days.": "Aucune hausse notable ces 30 derniers jours.",
  "(before: {n}/month)": "(avant\u00a0: {n}/mois)",
  "Emerging": "Émergent",
  "First seen within 60 days, mentioned twice or more":
    "Apparu depuis moins de 60 jours, mentionné au moins deux fois",
  "Hot": "En vogue",
  "Mentioned three times or more in the last 30 days":
    "Mentionné au moins trois fois ces 30 derniers jours",
  "Steady": "Régulier",
  "Comes up now and then": "Revient de temps en temps",
  "Fading": "En recul",
  "Not seen for 90 days": "Absent depuis 90 jours",
  "No tools for the radar yet. The radar reads the <code>entities:</code> list in article frontmatter (written by agent2kb when compiling); a name counts only once it appears in two or more articles.":
    "Pas encore d’outils pour le radar. Le radar lit la liste <code>entities:</code> du frontmatter des articles (écrite par agent2kb à la compilation)\u00a0; un nom ne compte qu’à partir de deux articles.",
  "From the <code>entities</code> of {articles} articles: {names} tools, products and names (mentioned in at least two). Tap one to see the articles that mention it.":
    "Compté d’après les <code>entities</code> des articles. Articles\u00a0: {articles}. Outils, produits et noms (mentionnés dans au moins deux articles)\u00a0: {names}. Touchez-en un pour voir les articles qui le mentionnent.",
  "Find a tool…": "Chercher un outil…",
  "{n} more; use the search above.": "{n} de plus\u00a0; utilisez la recherche ci-dessus.",
  "← Back to tool radar": "← Retour au radar des outils",
  "Mentioned in {n} articles": {
    one: "Mentionné dans {n} article",
    other: "Mentionné dans {n} articles",
  },
  "first {date}": "première fois\u00a0: {date}",
  "latest {date}": "dernière fois\u00a0: {date}",
  "Concept page: {title}": "Page du concept\u00a0: {title}",
  "What does our KB know about {name}? How is it used, and what are its limits?":
    "Que savons-nous de {name}\u00a0? Comment s’en sert-on, et quelles sont ses limites\u00a0?",
  "Ask AI about {name}": "Interroger l’IA sur {name}",
  "Show all {n}": "Tout afficher ({n})",
  "Show all {n}##articles": "Tout afficher ({n})",
  "Local link graph": "Graphe des liens proches",
  "Wrong username or password.": "Nom d’utilisateur ou mot de passe incorrect.",
  "Too many attempts. Wait a minute and try again.":
    "Trop de tentatives. Attendez une minute, puis réessayez.",
  "Sign-in isn't set up on this site yet.": "La connexion n’est pas encore configurée sur ce site.",
  "Please sign in on this site directly.": "Connectez-vous directement sur ce site.",
  "Can't reach the site. Check your network.": "Site injoignable. Vérifiez votre réseau.",
  "Couldn't sign in. Please try again later.": "Connexion impossible. Réessayez plus tard.",
  "Please sign in.": "Connectez-vous.",
  "Username": "Nom d’utilisateur",
  "Password": "Mot de passe",
  "Remember me": "Rester connecté",
  "Stay signed in while you use it at least every 30 days; leave unticked on a shared computer":
    "La session reste ouverte si vous utilisez l’application au moins une fois tous les 30 jours\u00a0; ne cochez pas sur un ordinateur partagé",
  "Signing in…": "Connexion…",
  "Sign in": "Se connecter",
  "Hide details": "Masquer les détails",
  "Show details": "Afficher les détails",
  "Knowledge map": "Carte des connaissances",
  "{n} links": {
    one: "{n} lien",
    other: "{n} liens",
  },
  "{n} main topics": {
    one: "{n} sujet principal",
    other: "{n} sujets principaux",
  },
  "Click a topic name to zoom in; click a dot to see which pages it links to; double-click to open a page.":
    "Cliquez sur le nom d’un sujet pour zoomer, sur un point pour voir les pages liées\u00a0; double-cliquez pour ouvrir une page.",
  "Topics": "Sujets",
  "{n} other small topics": {
    one: "{n} autre petit sujet",
    other: "{n} autres petits sujets",
  },
  "Ideas": "Idées",
  "Bridge pages": "Pages passerelles",
  "Pages that link several topics; new ideas often appear where they meet.":
    "Des pages qui relient plusieurs sujets\u00a0; les idées nouvelles naissent souvent à leur rencontre.",
  "Links to {topics}": "Relie\u00a0: {topics}",
  "Unconnected topics": "Sujets non reliés",
  "Neither is small, but they have far fewer links between them than expected. Worth asking why.":
    "Aucun des deux n’est petit, mais ils ont bien moins de liens entre eux que prévu. Il vaut la peine de se demander pourquoi.",
  "The topics \"{a}\" and \"{b}\" are barely connected in my KB. How are they related? Are there approaches or conclusions one could borrow from the other?":
    "Les sujets «\u00a0{a}\u00a0» et «\u00a0{b}\u00a0» sont à peine reliés dans ma base. Quel est leur rapport\u00a0? Y a-t-il des approches ou des conclusions que l’un pourrait emprunter à l’autre\u00a0?",
  "{n} links (about {expected} expected for their size)": {
    one: "{n} lien (environ {expected} attendus vu leur taille)",
    other: "{n} liens (environ {expected} attendus vu leur taille)",
  },
  "Often mentioned, no page yet": "Souvent mentionné, sans page",
  "The KB telling you what it is still missing.": "La base vous indique ce qui lui manque encore.",
  "Pages with no links ({n})": "Pages sans lien ({n})",
  "They are not on the map.": "Elles ne figurent pas sur la carte.",
  "Take me to a random page": "Aller à une page au hasard",
  "Summarise the key points on the topic \"{topic}\" in my KB: what conclusions are shared, what claims contradict each other, and what deserves further research?":
    "Résume les points clés du sujet «\u00a0{topic}\u00a0» dans ma base\u00a0: quelles conclusions sont partagées, quelles affirmations se contredisent, et qu’est-ce qui mérite d’être approfondi\u00a0?",
  "Whole map": "Carte entière",
  "{n} pages, {articles} of them articles": {
    one: "{n} page, dont articles\u00a0: {articles}",
    other: "{n} pages, dont articles\u00a0: {articles}",
  },
  "Ask AI about this topic": "Interroger l’IA sur ce sujet",
  "Subtopics": "Sous-sujets",
  "Shown in different colours on the map. Click one to zoom in further.":
    "Distingués par couleur sur la carte. Cliquez sur l’un d’eux pour zoomer davantage.",
  "Core pages": "Pages centrales",
  "The most linked pages in this topic.": "Les pages les plus liées de ce sujet.",
  "Latest articles": "Derniers articles",
  "Paths to other topics": "Chemins vers d’autres sujets",
  "Pages in this topic with the most links outside it.":
    "Les pages de ce sujet qui ont le plus de liens vers l’extérieur.",
  "Pages this topic still lacks": "Pages qui manquent encore à ce sujet",
  "Back to topic": "Retour au sujet",
  "Open page": "Ouvrir la page",
  "Linked topics": "Sujets liés",
  "Linked pages ({n})": "Pages liées ({n})",
  "Click one to walk over to it and keep exploring.":
    "Cliquez sur une page pour vous y rendre et poursuivre l’exploration.",
  "Article": "Article",
  "How does it connect to another page?": "Quel lien avec une autre page\u00a0?",
  "Pick another page and the map draws the most direct chain of links between them.":
    "Choisissez une autre page\u00a0: la carte trace la chaîne de liens la plus directe entre les deux.",
  "Title of the other page…": "Titre de l’autre page…",
  "Other page": "Autre page",
  "Back": "Retour",
  "The other page is not on the map (it may have no links).":
    "L’autre page ne figure pas sur la carte (elle n’a peut-être aucun lien).",
  "How are \"{a}\" and \"{b}\" related?": "Quel est le rapport entre «\u00a0{a}\u00a0» et «\u00a0{b}\u00a0»\u00a0?",
  "Back to \"{title}\"": "Retour à «\u00a0{title}\u00a0»",
  "Chain of links between the two pages": "Chaîne de liens entre les deux pages",
  "No path of links connects these two pages: they are in separate parts of the map.":
    "Aucune chaîne de liens ne relie ces deux pages\u00a0: elles se trouvent dans des parties séparées de la carte.",
  "{n} steps. The route avoids large overview pages that link to everything and prefers more specific pages.": {
    one: "{n} étape. Le trajet évite les grandes pages de synthèse qui renvoient à tout et préfère les pages plus précises.",
    other: "{n} étapes. Le trajet évite les grandes pages de synthèse qui renvoient à tout et préfère les pages plus précises.",
  },
  "Reverse": "Inverser",
  "Ask AI how they relate": "Demander à l’IA quel est leur rapport",
  "7 days": "7 jours",
  "30 days": "30 jours",
  "90 days": "90 jours",
  "1 year": "1 an",
  "Layout failed": "Échec de la disposition",
  "No links to draw yet": "Pas encore de liens à dessiner",
  "The pages in this KB are not linked to each other yet.":
    "Les pages de cette base ne sont pas encore reliées entre elles.",
  "{n} pages · click to zoom in": {
    one: "{n} page · cliquer pour zoomer",
    other: "{n} pages · cliquer pour zoomer",
  },
  "Location": "Emplacement",
  "Find a page on the map…": "Chercher sur la carte…",
  "Find a page on the map": "Chercher une page sur la carte",
  "Colour by": "Colorer par",
  "Topic##cluster": "Sujet",
  "Type": "Type",
  "Age": "Âge",
  "Filter": "Filtrer",
  "Zoom in": "Zoom avant",
  "Zoom out": "Zoom arrière",
  "Show all": "Tout afficher",
  "Stubs (no content yet)": "Ébauches (sans contenu)",
  "Minimum links: {n}": "Nombre minimal de liens\u00a0: {n}",
  "Show cross-topic links on the whole map": "Afficher les liens entre sujets sur la carte entière",
  "Time": "Période",
  "All": "Tout",
  "Pages added since your last visit": "Pages ajoutées depuis votre dernière visite",
  "Watch the KB grow month by month from the first month":
    "Voir la base grandir mois après mois depuis le premier",
  "Timeline": "Chronologie",
  "Pause": "Pause",
  "Play": "Lecture",
  "Go to month": "Aller au mois",
  "Showing {shown} / {n} pages": {
    one: "{shown} page affichée sur {n}",
    other: "{shown} pages affichées sur {n}",
  },
  "Concept": "Concept",
  "Stub": "Ébauche",
  "Stub##badge": "Ébauche",
  "Within 7 days": "Moins de 7 jours",
  "Within 30 days": "Moins de 30 jours",
  "Within 90 days": "Moins de 90 jours",
  "Older": "Plus ancien",
  "Building the map…": "Création de la carte…",
  "Could not draw the map: {why}": "Impossible de dessiner la carte\u00a0: {why}",
  "My marks": "Mes surlignages",
  "← Back to home": "← Retour à l’accueil",
  "{n} marks. Stored only on this device; the KB itself is not changed. Signing out clears them, so export first to keep them.": {
    one: "{n} surlignage. Conservé uniquement sur cet appareil\u00a0; la base elle-même n’est pas modifiée. La déconnexion l’efface\u00a0: exportez-le d’abord pour le garder.",
    other: "{n} surlignages. Conservés uniquement sur cet appareil\u00a0; la base elle-même n’est pas modifiée. La déconnexion les efface\u00a0: exportez-les d’abord pour les garder.",
  },
  "No marks yet. Select some text on any page and tap “Highlight”.":
    "Pas encore de surlignages. Sélectionnez du texte sur une page, puis touchez «\u00a0Surligner\u00a0».",
  "Filter marks…": "Filtrer les surlignages…",
  "Export Markdown": "Exporter en Markdown",
  "(page no longer in the KB)": "(page absente de la base)",
  "Delete": "Supprimer",
  "Page not found": "Page introuvable",
  "It may have been deleted or renamed in the KB.":
    "Elle a peut-être été supprimée ou renommée dans la base.",
  "Back to home": "Retour à l’accueil",
  "Star": "Ajouter aux favoris",
  "Original link": "Lien d’origine",
  "View source (raw)": "Voir l’original (raw)",
  "Show on map": "Voir sur la carte",
  "This page was written by AI from the wiki's sources and is not a primary source. Where they differ, trust the sources (raw/).":
    "Cette page a été rédigée par une IA à partir des sources du wiki\u00a0; ce n’est pas une source primaire. En cas de divergence, fiez-vous aux originaux (raw/).",
  "This page was synthesised by AI from other pages and is not a primary source. Where they differ, trust the articles and sources.":
    "Cette page a été synthétisée par une IA à partir d’autres pages\u00a0; ce n’est pas une source primaire. En cas de divergence, fiez-vous aux articles et aux originaux.",
  "Stored on this device only": "Conservé uniquement sur cet appareil",
  "The page has changed; this passage can no longer be found.":
    "La page a changé\u00a0; ce passage est introuvable.",
  "Edit note": "Modifier la note",
  "Add note": "Ajouter une note",
  "Backlinks": "Rétroliens",
  "Pages that mention this page": "Pages qui mentionnent cette page",
  "Outgoing links": "Liens sortants",
  "Pages this page mentions": "Pages mentionnées par cette page",
  "Topics without a page": "Sujets sans page",
  "Contents": "Sommaire",
  "Link graph": "Graphe des liens",
  "Links here": "Pointe ici",
  "Linked from here": "Cité ici",
  "Both": "Les deux",
  "Highlight": "Surligner",
  "Highlight note": "Note du surlignage",
  "Why highlight this? (optional)": "Pourquoi surligner ce passage\u00a0? (facultatif)",
  "Save": "Enregistrer",
  "Close": "Fermer",
  "Delete highlight": "Supprimer le surlignage",
  "Go to page": "Aller à la page",
  "Type a title to jump to a page…": "Saisissez un titre pour aller à une page…",
  "Recently viewed": "Vues récemment",
  "Search all text…": "Rechercher dans tout le texte…",
  "Also search via the gateway (by keyword, including sources not kept on this device; your search words, and each whole question you put to Ask AI, are sent to your gateway)":
    "Rechercher aussi via la passerelle (par mots-clés, y compris dans les originaux absents de cet appareil\u00a0; vos mots de recherche et chaque question complète posée dans «\u00a0Demander à l’IA\u00a0» sont envoyés à votre passerelle)",
  "Gateway results": "Résultats de la passerelle",
  "Searching the gateway…": "Recherche sur la passerelle…",
  "Can't reach the gateway; showing local results only.":
    "Passerelle injoignable\u00a0; seuls les résultats locaux sont affichés.",
  "On this device ({n})": "Sur cet appareil ({n})",
  "On this device": "Sur cet appareil",
  "No results for “{text}”. Every word must appear; try fewer words.":
    "Aucun résultat pour «\u00a0{text}\u00a0». Tous les mots doivent figurer dans la page\u00a0; essayez avec moins de mots.",
  "Start typing to search the copy on this device. Works offline too.":
    "Commencez à taper pour rechercher dans la copie de cet appareil. Fonctionne aussi hors ligne.",
  "Remove \"{name}\" and its copy on this device? (The KB itself is not affected.)":
    "Retirer «\u00a0{name}\u00a0» et sa copie sur cet appareil\u00a0? (La base elle-même n’est pas touchée.)",
  "Clear the copy on this device and download it again?":
    "Effacer la copie de cet appareil et la télécharger de nouveau\u00a0?",
  "The browser did not let the copy on this device be deleted.":
    "Le navigateur n’a pas permis de supprimer la copie de cet appareil.",
  "Admin": "Administrateur",
  "Editor (can add answers)": "Éditeur (peut ajouter des réponses)",
  "Read only": "Lecture seule",
  "Same as the interface": "Comme l’interface",
  "Same as the question": "Comme la question",
  "Connect your KB": "Connectez votre base de connaissances",
  "This app reads your notes (a folder or S3) through a reader gateway. Storage access stays on the server; here you only need the gateway's address and token. For a gateway on this machine (loopback) the token can be left empty.":
    "Cette application lit vos notes (un dossier ou S3) par l’intermédiaire d’une passerelle. L’accès au stockage reste sur le serveur\u00a0; ici, il suffit de l’adresse et du jeton de la passerelle. Pour une passerelle sur cette machine (loopback), le jeton peut rester vide.",
  "Account": "Compte",
  "Signed in: <b>{user}</b>": "Session ouverte\u00a0: <b>{user}</b>",
  "Set by an admin": "Défini par un administrateur",
  "The site can't be reached right now to confirm who is signed in. You can still sign out.":
    "Le site est injoignable pour le moment\u00a0; impossible de confirmer qui est connecté. Vous pouvez tout de même vous déconnecter.",
  "Sign out, and clear the KB copy, highlights and AI key on this device?":
    "Se déconnecter et effacer de cet appareil la copie de la base, les surlignages et la clé d’IA\u00a0?",
  "Signing out deletes from this device: the KB copy with the pictures you looked at, your highlights and notes, starred and recently opened pages, the last place you were reading, and the Ask AI key, provider, address and model. The interface and answer languages, the appearance, the number of pages per question and the fact that this site has a sign-in stay; so do gateways you added yourself and their copies, which you remove separately. Sign out when you finish on a shared computer.":
    "La déconnexion supprime de cet appareil\u00a0: la copie de la base avec les images affichées, vos surlignages et vos notes, les favoris et les pages ouvertes récemment, votre dernière position de lecture, ainsi que la clé, le fournisseur, l’adresse et le modèle de «\u00a0Demander à l’IA\u00a0». Sont conservés\u00a0: les langues de l’interface et des réponses, l’apparence, le nombre de pages par question et le fait que ce site demande une connexion\u00a0; de même les passerelles que vous avez ajoutées et leurs copies, à retirer séparément. Sur un ordinateur partagé, déconnectez-vous quand vous avez terminé.",
  "Language": "Langue",
  "Interface": "Interface",
  "AI answers": "Réponses de l’IA",
  "Pages and search snippets stay in their own language; AI answers are written in the language chosen here.":
    "Les pages et les extraits de recherche restent dans leur langue\u00a0; les réponses de l’IA sont rédigées dans la langue choisie ici.",
  "KB connections": "Connexions aux bases",
  "signed in on this site": "session ouverte sur ce site",
  "KB “{name}”": "base «\u00a0{name}\u00a0»",
  "In use": "Utilisée",
  "Use": "Utiliser",
  "Remove": "Retirer",
  "Add another gateway (advanced)": "Ajouter une autre passerelle (avancé)",
  "Sync now": "Synchroniser maintenant",
  "Clear this copy and sync again": "Effacer cette copie et resynchroniser",
  "Reading": "Lecture",
  "Appearance": "Apparence",
  "Light": "Clair",
  "Dark": "Sombre",
  "System##theme": "Comme le système",
  "Text size {size}px (lists, menus and pages scale together)":
    "Taille du texte {size}\u00a0px (listes, menus et pages changent ensemble)",
  "Load images from other sites (those sites see your IP address; when off, tap an image to load it)":
    "Charger les images d’autres sites (ces sites voient votre adresse IP\u00a0; si l’option est désactivée, touchez une image pour la charger)",
  "Also search on the gateway (by keyword): your search words, and each whole question you put to Ask AI, are sent to it. When off, only the copy on this device is searched and neither goes to the gateway's search; a source page that Ask AI picks and this device does not hold is still fetched from the gateway.":
    "Rechercher aussi sur la passerelle (par mots-clés)\u00a0: vos mots de recherche et chaque question complète posée dans «\u00a0Demander à l’IA\u00a0» lui sont envoyés. Si l’option est désactivée, seule la copie de cet appareil est consultée et rien de cela n’est envoyé à la recherche de la passerelle\u00a0; un original retenu par «\u00a0Demander à l’IA\u00a0» et absent de cet appareil est tout de même récupéré auprès de la passerelle.",
  "Ask AI (with your own key)": "Demander à l’IA (avec votre propre clé)",
  "The key is kept in this browser's localStorage only and goes straight from this device to the provider you choose, never through the server or into storage. When you ask, the question and the pages found go to that provider.":
    "La clé est conservée uniquement dans le localStorage de ce navigateur et va directement de cet appareil au fournisseur choisi, sans jamais passer par le serveur ni le stockage. Quand vous posez une question, la question et les pages trouvées sont envoyées à ce fournisseur.",
  "Provider": "Fournisseur",
  "OpenAI-compatible endpoint (OpenRouter, Groq, local Ollama…)":
    "Point d’accès compatible OpenAI (OpenRouter, Groq, Ollama local…)",
  "Base URL": "URL de base",
  "API key": "Clé API",
  "May be empty for a local Ollama": "Peut rester vide pour un Ollama local",
  "Model": "Modèle",
  "Other (enter a model ID)": "Autre (saisir un identifiant de modèle)",
  "Model ID": "Identifiant du modèle",
  "e.g. llama3.1": "p. ex. llama3.1",
  "Pages sent per question: {n}": "Pages envoyées par question\u00a0: {n}",
  "built {date}##after the version": "compilé le {date}",
  "The test failed.": "Le test a échoué.",
  "Testing…": "Test en cours…",
  "Test key": "Tester la clé",
  "Works ({model}, {ms} ms)": "Fonctionne ({model}, {ms} ms)",
  "Sends one tiny request, with the key, to {host} to confirm the key and model work.":
    "Envoie une toute petite requête, avec la clé, à {host} pour vérifier que la clé et le modèle fonctionnent.",
  "This gateway has not read its KBs completely yet. Try again in a minute ({why}).":
    "Cette passerelle n’a pas encore lu toutes ses bases. Réessayez dans une minute ({why}).",
  "This gateway has not read its KBs completely yet. Try again in a minute.":
    "Cette passerelle n’a pas encore lu toutes ses bases. Réessayez dans une minute.",
  "This gateway offers no KB.": "Cette passerelle ne propose aucune base.",
  "Add a KB": "Ajouter une base",
  "Gateway address": "Adresse de la passerelle",
  "Empty = {url}": "Vide = {url}",
  "Token": "Jeton",
  "The gateway's bearer token (may be empty on this machine)":
    "Jeton bearer (facultatif en local)",
  "Display name (optional)": "Nom affiché (facultatif)",
  "Connecting…": "Connexion…",
  "Connect": "Connecter",
  "Editor": "Éditeur",
  "Reader##role": "Lecteur",
  "Could not reach the site; try again.": "Site injoignable\u00a0; réessayez.",
  "That user name is taken.": "Ce nom d’utilisateur est déjà pris.",
  "A user name is 1–64 letters, digits or . _ @ -.":
    "Un nom d’utilisateur compte de 1 à 64 lettres sans accent, chiffres ou . _ @ -.",
  "An editor or reader needs at least one KB.":
    "Un éditeur ou un lecteur doit avoir accès à au moins une base.",
  "You cannot remove or demote yourself.": "Vous ne pouvez pas vous retirer ni réduire votre propre rôle.",
  "The site must keep at least one admin.": "Le site doit garder au moins un administrateur.",
  "One of those KBs does not exist.": "L’une de ces bases n’existe pas.",
  "Users": "Utilisateurs",
  "Admins see every KB, can save answers and manage users; editors see their KBs and can save answers; readers can only read. Changes apply at once.":
    "Les administrateurs voient toutes les bases, peuvent enregistrer des réponses et gérer les utilisateurs\u00a0; les éditeurs voient leurs bases et peuvent enregistrer des réponses\u00a0; les lecteurs peuvent seulement lire. Les changements s’appliquent aussitôt.",
  "Password for \"{name}\" (shown this once; hand it over privately):":
    "Mot de passe de «\u00a0{name}\u00a0» (affiché cette seule fois\u00a0; transmettez-le de façon confidentielle)\u00a0:",
  "Copy": "Copier",
  "Hide": "Masquer",
  "You": "Vous",
  "Role of {name}": "Rôle de {name}",
  "Make a new password for \"{name}\"? Their current sign-ins end at once.":
    "Créer un nouveau mot de passe pour «\u00a0{name}\u00a0»\u00a0? Ses sessions ouvertes prennent fin aussitôt.",
  "New password": "Nouveau mot de passe",
  "Remove \"{name}\"? They are signed out at once and can no longer sign in.":
    "Retirer «\u00a0{name}\u00a0»\u00a0? Son compte est déconnecté aussitôt et ne peut plus se connecter.",
  "Every KB": "Toutes les bases",
  "KBs they may see": "Bases accessibles",
  "Add a user": "Ajouter un utilisateur",
  "User name": "Nom d’utilisateur",
  "Role": "Rôle",
  "Add and make a password": "Ajouter et créer un mot de passe",
  "Could not load this view": "Impossible de charger cette vue",
  "The app may have just been updated, or you are offline. Reloading usually fixes it; your copy and highlights are not affected.":
    "L’application vient peut-être d’être mise à jour, ou vous êtes hors ligne. Recharger la page suffit en général\u00a0; votre copie et vos surlignages ne sont pas touchés.",
  "Reload": "Recharger",
  "Topic": "Sujet",
  "Raw": "Original",
  "Digest": "Résumé",
  "System": "Système",
  "Primary source": "Source primaire",
  "AI-derived": "Généré par l’IA",
  "Placeholder page": "Page provisoire",
  "System page": "Page système",
  "New since last visit": "Nouveau depuis la dernière visite",
  "New##badge": "Nouveau",
  // pictures and files
  "This file is not in the KB.": "Ce fichier n’est pas dans la base.",
  "This file is too large (25 MB at most).": "Ce fichier est trop volumineux (25\u00a0Mo au maximum).",
  "This file is not what its name says, so it is not opened.": "Le contenu de ce fichier ne correspond pas à son extension\u00a0; il n’est donc pas ouvert.",
  "The KB's storage did not answer, or refused.": "Le stockage de la base n’a pas répondu ou a refusé l’accès.",
  "Could not be loaded; click to try again": "Chargement impossible\u00a0; cliquez pour réessayer",
  "The browser cannot show this picture.": "Le navigateur ne peut pas afficher cette image.",
  "Download": "Télécharger",
  "{name}: {why}": "{name}\u00a0: {why}",
} satisfies Dictionary;
