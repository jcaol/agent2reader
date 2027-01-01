<p align="center">
  <img src="docs/assets/hero.svg" width="100%"
    alt="agent2reader : un lecteur web pour vos notes Markdown">
</p>

<p align="center">
  <b>Lisez vos propres notes dans n'importe quel navigateur : sur votre ordinateur ou sur votre téléphone.</b><br>
  agent2reader transforme un dossier de notes Markdown en site web privé, avec une recherche,<br>
  une carte des liens entre vos notes et une IA que vous pouvez interroger à leur sujet.
</p>

<p align="center">
  <a href="#essayer"><b>Essayer</b></a> ·
  <a href="#à-quoi-cela-ressemble">Captures d'écran</a> ·
  <a href="#ce-que-vous-pouvez-faire">Ce que vous pouvez faire</a> ·
  <a href="#façons-de-lexécuter">Sur votre téléphone</a> ·
  <a href="#confidentialité">Confidentialité</a> ·
  <a href="#faq">FAQ</a> ·
  <a href="#documentation">Docs</a>
</p>

<p align="center">
  <a href="https://github.com/jcaol/agent2reader/actions/workflows/ci.yml"><img
    src="https://github.com/jcaol/agent2reader/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg"
    alt="Licence : MIT"></a>
  <img src="https://img.shields.io/badge/node-22%2B-2f5d50.svg" alt="Node 22 ou plus récent">
  <img src="https://img.shields.io/badge/PWA-installable-0d9488.svg" alt="PWA installable">
  <img src="https://img.shields.io/badge/works-offline-c2410c.svg" alt="Fonctionne hors ligne">
</p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.pt-BR.md">Português (Brasil)</a> ·
  <b>Français</b> ·
  <a href="README.ko.md">한국어</a> ·
  <a href="README.zh-TW.md">繁體中文</a>
</p>

**C'est pour vous si** vous tenez vos notes en Markdown (des fichiers de texte simple qui se terminent par
`.md`) et souhaitez les lire confortablement, en dehors du programme où vous les écrivez. Un coffre
(vault) Obsidian, un graphe Logseq, un wiki qu'une IA a écrit pour vous ou un dossier ordinaire
conviennent.

**Ce n'est pas** un endroit où écrire : vous continuez à modifier vos notes là où vous le faites
aujourd'hui. Ce n'est pas non plus un service hébergé : vous l'exécutez vous-même, sur votre ordinateur,
un serveur ou un compte Cloudflare.

- **Rien à importer.** Il lit le dossier tel qu'il est et, par défaut, n'y change rien.
- **Fonctionne hors ligne.** Après la première visite, une copie de vos notes se trouve dans le
  navigateur. Sur d'autres appareils, il faut pour cela une adresse HTTPS.
- **L'IA est facultative.** Seul l'écran « Demander à l'IA » a besoin d'un fournisseur d'IA, avec votre
  propre clé. Le reste fonctionne sans.

## Essayer

Ce qu'il vous faut, honnêtement :

- **Un ordinateur avec [Node.js](https://nodejs.org) 22 ou plus récent, et git.** Les tests automatiques
  ne tournent que sous Linux. Les commandes sont les mêmes sous macOS, mais rien n'y a été testé, pas plus
  que sous Windows.
- **Un terminal**, pour y coller trois commandes. Il n'y a pas d'installateur graphique.
- **Environ 400 Mo d'espace disque libre**, et quelques minutes pour le premier démarrage.
- **Un dossier de notes.** Si vous n'en avez pas sous la main, utilisez l'exemple ci-dessous.

Mettez le chemin de vos propres notes à la place de `~/Notes`. Un nom qui contient une espace doit être
entre guillemets, comme ceci : `~/"My Notes"`.

```bash
git clone https://github.com/jcaol/agent2reader.git && cd agent2reader
npm install && npm run build
npm run gateway -- ~/Notes                # http://127.0.0.1:8780/
```

Ouvrez http://127.0.0.1:8780/ dans votre navigateur et appuyez sur **Connecter**. Laissez « Adresse de la
passerelle » et « Jeton » vides : ils ne servent que si les notes sont sur une autre machine. Vos notes
apparaissent, et seul cet ordinateur peut ouvrir l'adresse.

**Gardez le terminal ouvert** pendant que vous lisez ; `Ctrl+C` y arrête le programme. Pour recommencer un
autre jour, retournez dans le dossier (`cd agent2reader`) et ne lancez que la dernière des trois lignes.

**Pas de notes sous la main ?** Lancez `npm run demo` à la place de la dernière ligne.
L'exemple des captures d'écran est alors servi à l'adresse http://127.0.0.1:8791/ avec le jeton
`demo-token-demo-token` ; il faut `python3`.

**Plusieurs dossiers ?** Indiquez-les tous : `npm run gateway -- ~/Notes ~/Work/wiki`. Chacun devient une
*base de connaissances* (KB) à part, et vous passez de l'une à l'autre dans l'application.

Pour lire aussi sur votre téléphone, voir [Façons de l'exécuter](#façons-de-lexécuter).

## À quoi cela ressemble

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/map-dark.webp">
  <img src="docs/assets/map-light.webp" width="100%"
    alt="La carte des connaissances d'une KB d'exemple : 268 pages en huit groupes colorés et nommés,
    avec à côté la liste des sujets et des pages qui les relient">
</picture>
</p>

<p align="center">
  <img src="docs/assets/feed.webp" width="405"
    alt="Le fil : onglets, étiquettes et articles par mois avec leur premier paragraphe">
  <img src="docs/assets/map-page.webp" width="405"
    alt="La carte centrée sur la page Reranking : des lignes vers les pages auxquelles elle est liée, chacune avec son nom, et le reste de la carte estompé">
  <br><i>Le fil, avec ses étiquettes ; et une page mise au centre de la carte, avec les pages auxquelles elle est liée.</i>
</p>

<p align="center">
  <img src="docs/assets/page.webp" width="405"
    alt="La fin d'une page : des liens vers d'autres pages, dont un en pointillé parce que la page n'existe pas encore, et la liste des rétroliens">
  <img src="docs/assets/ask.webp" width="405"
    alt="Une réponse sur l'écran de questions : trois points, chacun avec une citation numérotée, et les pages envoyées au modèle">
  <br><i>La fin d'une page : un lien en pointillé n'a pas encore de page, et les rétroliens suivent. Une réponse de « Demander à l'IA », avec ses citations.</i>
</p>

<p align="center">
  <img src="docs/assets/page-files.webp" width="405"
    alt="Une image dans une page : un diagramme en barres et, en dessous, un lien vers un fichier PDF">
  <br><i>Une image des notes, et un lien qui télécharge un PDF.</i>
</p>

<p align="center">
  <img src="docs/assets/language.webp" width="100%"
    alt="Le haut des Réglages dans chacune des huit langues de l'interface : anglais, allemand, espagnol, français, japonais, coréen, cantonais et chinois traditionnel">
  <br><i>Le haut des Réglages dans les huit langues de l'interface : anglais, allemand, espagnol et français, puis japonais, coréen, cantonais et chinois traditionnel.</i>
</p>

<p align="center">
  <img src="docs/assets/phone-digest.webp" width="300"
    alt="Sur un écran de la taille d'un téléphone : le dernier résumé hebdomadaire, ouvert dans le fil">
  <img src="docs/assets/phone-page.webp" width="300"
    alt="Sur un écran de la taille d'un téléphone : une page avec le thème sombre">
  <br><i>Sur un téléphone : le dernier résumé hebdomadaire, et une page avec le thème sombre.</i>
</p>

*Captures d'écran de la KB d'exemple, entièrement synthétique. La réponse de l'écran de questions a été
rédigée pour l'image ; aucun modèle n'a été appelé.*

## Ce que vous pouvez faire

| | |
|---|---|
| **Parcourir** | Les articles les plus récents d'abord, par mois et par étiquette. Les concepts, les résumés hebdomadaires, les réponses enregistrées (« Questions-réponses ») et les originaux (les textes dont un wiki est tiré) ont leurs propres onglets, tout comme les pages nouvelles depuis votre dernière visite |
| **Lire** | Les liens entre notes s'ouvrent dans l'application, avec un aperçu au survol. Chaque page liste ses *rétroliens* (les pages qui pointent vers elle) et possède un sommaire et un petit graphe de ses voisines. Les callouts et les `==surlignages==` d'Obsidian, les listes de tâches et les notes de bas de page fonctionnent aussi, sauf dans les KB `agent2kb` |
| **Trouver** | Cherchez dans tout le texte, même hors ligne : une page est trouvée quand elle contient tous les mots saisis (les huit premiers comptent). `Ctrl/Cmd+K` ou `/` mène à une page par son titre, et propose d'abord vos pages favorites et récentes |
| **Voir la carte** | Vos notes sous forme de groupes nommés de pages liées : [plus de détails ci-dessous](#la-carte) |
| **Demander** | Posez une question à une IA. Elle répond à partir de vos notes et dit quelles pages elle a utilisées : [plus de détails ci-dessous](#demander-à-lia) |
| **Marquer** | Ajoutez une page aux favoris, ou surlignez un passage et ajoutez une note. Conservé sur cet appareil uniquement |
| **Images et fichiers** | Les images PNG, JPEG, GIF, WebP et AVIF s'affichent dans la page. Les fichiers PDF, Word, Excel, PowerPoint et EPUB (DOCX, XLSX, PPTX) se téléchargent. Jusqu'à 25 Mo chacun ; le SVG et tout le reste n'apparaissent que par leur nom. Vous pouvez [désactiver cela](docs/sources.md#pictures-and-other-files) pour une KB |
| **Suivre les liens manquants** | Un lien vers une page que personne n'a encore écrite ouvre la liste des pages qui la mentionnent |
| **Repérer les tendances** | Les nouveaux articles par mois, les étiquettes par mois, et les outils et noms qui reviennent plus ou moins souvent (cette dernière partie demande un champ `entities:` dans les notes) |
| **Savoir qui l'a écrit** | Dans les wikis faits par une IA, les pages sont marquées comme source primaire ou comme générées par l'IA. Vos propres notes ne portent pas une telle mention |
| **L'adapter à votre goût** | Un thème clair ou sombre, ou celui de votre système ; un texte de 14 à 28 px |

**Langues.** L'interface existe en anglais, allemand, espagnol, français, japonais, coréen, cantonais et
chinois traditionnel. Les deux dernières sont des choix distincts : le cantonais tel qu'on le parle, en
caractères traditionnels, et le chinois écrit standard. L'interface démarre dans la première langue de
votre navigateur qu'elle connaît, sinon en anglais ; vous pouvez la changer dans les Réglages. Avec un
navigateur réglé sur le cantonais (`yue`), elle démarre en cantonais ; avec tout autre chinois, en chinois
traditionnel. Les textes allemands, espagnols, français, japonais, coréens et en chinois traditionnel,
ainsi que les traductions de cette page, ont été produits par une machine et n'ont pas été vérifiés par
des locuteurs natifs. Vos notes ne sont jamais traduites. Une page peut indiquer sa propre langue
(`lang: ja`), pour que les caractères chinois, japonais et coréens aient leur forme correcte ; sinon,
l'application [la déduit du texte](docs/sources.md#the-language-of-a-page).

### La carte

Quelques milliers de notes dessinées en une seule toile forment une pelote de laine. Cette carte est faite
pour être lue :

- **Sujets.** Les pages liées entre elles sont dessinées ensemble. Un sujet porte le nom de sa page de
  concept la mieux reliée ou, s'il n'en a pas, de sa page la mieux reliée. Les huit plus grands sujets ont
  une couleur.
- **Zoomer** de la carte entière vers un sujet, un sous-sujet, puis une page et ses liens. Le bouton
  Retour et `Esc` ramènent vers l'extérieur.
- **Elle reste la même.** Les mêmes notes donnent la même carte et, quand vous en ajoutez, le reste
  demeure à peu près où il était.
- **Idées.** À côté de la carte : les pages qui relient plusieurs sujets, les grands sujets peu liés entre
  eux, les sujets que vous mentionnez sans jamais les avoir traités, et les pages sans lien.
- **Filtres.** Colorez par sujet, type ou âge ; masquez des pages selon le type, le nombre de liens ou la
  date ; ou faites défiler les mois en chronologie.

Les originaux, les réponses enregistrées et les résumés ne sont pas sur la carte. Le premier dessin prend
environ 10 secondes pour 3 000 pages ; ensuite, il est conservé sur l'appareil.

### Demander à l'IA

- **Il vous faut** une clé d'Anthropic (pour Claude), ou tout service ayant une adresse compatible OpenAI
  et acceptant les appels depuis un navigateur. Saisissez-la dans les Réglages, où vous pouvez aussi la
  tester. C'est le fournisseur qui vous facture.
- **Ce qui est envoyé :** votre question et les 8 pages qui y correspondent le mieux (réglable de 3 à 15).
  La réponse comporte des citations numérotées qui ouvrent la page, et la liste de tout ce qui a été
  envoyé. Une question de suivi envoie aussi les questions et réponses précédentes.
- **Comment les pages sont trouvées :** par les mots de votre question, pas par le sens. "log" trouve
  aussi "logging", mais une question sur une voiture ne trouve pas une note qui dit seulement
  "automobile". [Ce qui est trouvé et ce qui ne l'est pas](docs/sources.md#what-ask-finds).
- **Les réponses peuvent être fausses.** Ouvrez les pages citées pour vérifier.
- **Garder une réponse :** téléchargez-la sous forme de fichier `.md`. Ou laissez l'application
  enregistrer les réponses dans la KB : c'est désactivé tant que vous ne démarrez pas avec
  `--save-answers` (dans un fichier de configuration, `save_answers: true` pour la KB) ; « Ajouter la
  réponse à la base » est alors coché par défaut. Chaque réponse devient un nouveau fichier ; vos pages ne
  sont jamais modifiées. [Où elle va](docs/sources.md#saving-answers-into-a-kb).
- **Restez sur l'écran** pendant qu'une réponse s'écrit. Si vous le quittez, elle est perdue.

## Façons de l'exécuter

Commencez sur votre propre ordinateur. Pour lire sur votre téléphone ou d'autres ordinateurs, il vous faut
l'une des autres façons, car elles donnent à l'application une adresse en HTTPS (le cadenas dans la barre
d'adresse). Sans HTTPS, un navigateur ne garde pas l'application pour l'usage hors ligne et ne l'installe
pas comme une application.

| Façon | Convient pour | Ce qu'il faut |
|---|---|---|
| **Votre propre ordinateur** | lire sur cet ordinateur | les trois commandes [ci-dessus](#essayer) |
| **Un serveur, avec Docker** | téléphone, autres ordinateurs, autres personnes | un serveur, et un nom de domaine pour HTTPS. [Guide](docs/docker.md) |
| **Avec agent2kb** | un wiki qu'une IA construit à partir de vos sources | l'installation Docker d'agent2kb, qui peut démarrer ce lecteur pour vous. [Premiers pas](https://github.com/jcaol/agent2kb/blob/main/docs/start-here.md), [lecteur](https://github.com/jcaol/agent2kb/blob/main/docs/reader.md) |
| **Cloudflare devant votre ordinateur** | lire de partout tandis que les notes restent chez vous | un compte Cloudflare, et un ordinateur qui reste allumé. [Guide](docs/cloudflare.md) |
| **Cloudflare seul** | aucun ordinateur ni serveur à laisser tourner | des notes dans un stockage en ligne (un bucket S3), et l'offre payante de Cloudflare (5 USD par mois). Une copie du texte est stockée chez Cloudflare. [Guide](docs/cloudflare-d1.md) |

**Connexion.** Hors de votre propre ordinateur, l'application ne démarre pas sans une connexion par mot de
passe ou un jeton d'accès. Une commande crée la connexion avec un mot de passe aléatoire. À plusieurs,
donnez un rôle à chacun : *admin* (toutes les KB), *editor* (certaines KB, peut enregistrer des réponses)
ou *reader* (certaines KB, lecture seule). [Guide](docs/users.md).

**Autres réglages.** `npm run gateway -- --help` liste les options.
[reader.example.yaml](reader.example.yaml) est un fichier de configuration commenté, pour les buckets S3
et les réglages par KB.

## Fonctionnement

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture-dark.svg">
  <img src="docs/assets/architecture-light.svg" width="100%"
    alt="Fonctionnement d'agent2reader : une passerelle (un processus Node ou un Cloudflare Worker) lit vos
    notes dans un dossier ou un bucket S3, en lecture seule par défaut ; l'application dans le navigateur garde
    une copie sur l'appareil et peut chercher via la passerelle ; « Demander à l'IA » envoie la question et les
    pages nécessaires de l'appareil à votre propre fournisseur de LLM">
</picture>
</p>

Il y a deux parties. La **passerelle** est un petit programme qui tourne là où sont vos notes et les lit.
L'**application** tourne dans votre navigateur : elle reçoit les pages de la passerelle, en garde une
copie, et fait la recherche et le dessin sur votre appareil. Chez Cloudflare, un *Worker* (un petit
programme que Cloudflare exécute pour vous) remplace la passerelle ou se place devant elle.

La passerelle cherche les fichiers modifiés toutes les 60 secondes, et l'application ne récupère que ce
qui a changé. Les originaux sont récupérés quand vous ou « Demander à l'IA » en ouvrez un, et les images
quand vous les regardez : ils ne sont donc disponibles hors ligne qu'ensuite. Jusqu'à 200 Mo d'images et
de fichiers sont conservés.

### Ce qu'il peut lire

Des dossiers sur l'ordinateur, ou tout stockage compatible S3 (AWS, Cloudflare R2, MinIO, SeaweedFS). La
passerelle reconnaît d'elle-même ces dispositions :

| Disposition | Ce que c'est | Reconnue à |
|---|---|---|
| `obsidian` | un coffre Obsidian | un dossier `.obsidian/` |
| `logseq` | un graphe Logseq tenu en Markdown | `logseq/` avec `pages/` ou `journals/` |
| `llm-wiki` | un wiki entretenu par une IA, selon le modèle d'Andrej Karpathy | `wiki/`, en général avec `raw/` ou un fichier comme `CLAUDE.md` à côté |
| `llm-wiki-flat` | la même chose sans le dossier `wiki/` | `concepts/` ou `entities/`, avec des fichiers comme `index.md` et `log.md` |
| `agent2kb` | une KB faite par [agent2kb](https://agent2kb.com) | `wiki/` et `outputs/` côte à côte |
| `markdown` | tout autre dossier de Markdown | tout le reste |

C'est une supposition, que vous pouvez corriger : écrivez par exemple `layout: llm-wiki` pour le wiki
d'une IA qui se trouve dans votre coffre. `exclude:` écarte des fichiers et des dossiers. Les règles
exactes, et d'où viennent les titres, les dates et les étiquettes :
[docs/sources.md](docs/sources.md#layouts).

### Ce qui nécessite agent2kb

Une seule chose : que les réponses enregistrées améliorent le wiki.
[agent2kb](https://github.com/jcaol/agent2kb) est un programme distinct dans lequel une IA transforme vos
sources en wiki. Dans une KB `agent2kb`, une réponse enregistrée est prise en compte à la prochaine
exécution d'agent2kb (`a2kb compile`). Le lecteur ne peut pas la lancer. Dans toute autre disposition, une
réponse enregistrée reste une page à part. Tout le reste fonctionne sans agent2kb.

## Confidentialité

L'application ne vous piste pas et ne demande aucun compte chez nous. Ce qui quitte votre appareil dépend
de ce que vous utilisez :

| Ce que vous faites | Ce qui est envoyé | Vers où |
|---|---|---|
| Lire, parcourir, utiliser la carte | Rien, une fois les pages sur l'appareil | — |
| Synchroniser, ou ouvrir pour la première fois un original, une image ou un fichier | Quelle page ou quel fichier vous voulez | Votre passerelle |
| Rechercher, avec la recherche sur la passerelle activée (**par défaut**) | Les mots de recherche | Votre passerelle |
| **Demander à l'IA** | **Votre question et le texte des pages trouvées** (15 pages au maximum, 12 000 caractères chacune, 80 000 au total) ; pour une question de suivi, également les questions, réponses et titres de pages précédents | **Le fournisseur d'IA que vous avez choisi, directement depuis votre appareil** |
| Demander à l'IA, avec la recherche sur la passerelle activée (**par défaut**) | La question entière, pour trouver les pages | Votre passerelle |
| Ouvrir une page contenant des images d'autres sites web (chargées par défaut) | Votre adresse IP | Ces sites web |

**Si vous utilisez Cloudflare**, tout ce qui circule entre vous et la passerelle y passe, y compris les
mots de recherche et les questions. Avec *Cloudflare devant votre ordinateur*, rien de cela n'y est
stocké. Avec *Cloudflare seul*, le Worker est la passerelle : le texte de vos notes est **stocké** chez
Cloudflare dans une base de données (D1), et Cloudflare détient la clé de votre stockage ; les images et
les fichiers ne font que passer. Le journal des requêtes est désactivé dans les deux cas.

**Pour que les mots de recherche et les questions n'aillent pas à la passerelle**, désactivez « Rechercher
aussi sur la passerelle » dans les Réglages. La recherche et « Demander à l'IA » utilisent alors la copie
de l'appareil, et « Demander à l'IA » peut choisir d'autres pages. Le fournisseur d'IA reçoit toujours la
question et les pages. Un original dont « Demander à l'IA » a besoin est toujours récupéré, et une réponse
que vous enregistrez va toujours à la passerelle avec sa question.

**Votre clé d'IA et le jeton d'accès** sont stockés dans ce navigateur. La clé ne va qu'au fournisseur
d'IA, le jeton qu'à la passerelle. Si vous vous connectez avec un mot de passe, il n'y a pas de jeton dans
le navigateur. Toute personne pouvant utiliser votre profil de navigateur peut les lire : sur un
ordinateur partagé, supprimez la connexion et la clé dans les Réglages quand vous avez terminé.

**Un coût à connaître :** avec Claude Opus 5.5, Sonnet 5.5 ou Fable 5.2, une question que le modèle refuse
pour des raisons de sécurité est réessayée avec un autre modèle, et les deux essais peuvent être facturés.
Voir [la documentation
d'Anthropic](https://platform.claude.com/docs/en/build-with-claude/refusals-and-fallback/pricing).

## Notes de sécurité

- **L'application ne peut ni modifier ni supprimer une page.** Avec `save_answers` activé, elle peut
  ajouter des fichiers de réponse, et rien d'autre.
- **Seul ce qui appartient à la KB est servi :** ses pages Markdown, ainsi que les images et documents
  qu'une page affiche ou vers lesquels elle pointe. Les dossiers cachés et les liens qui sortent du
  dossier sont écartés.
- **L'accès se règle par KB, pas par page.** Qui peut lire une KB peut la lire en entier. Qui peut y
  écrire une page peut créer un lien vers n'importe quelle image ou n'importe quel document qu'elle
  contient, même là où les lecteurs remarquent à peine le lien.
  [Détails](docs/sources.md#pictures-and-other-files).
- **Les pages sont considérées comme non fiables**, car elles peuvent venir du web : les scripts,
  formulaires et cadres sont retirés, des réponses de l'IA aussi, et le navigateur reçoit l'ordre de
  n'exécuter que les scripts de l'application.
- **La clé d'IA est utilisée dans le navigateur**, à dessein : elle reste chez vous au lieu d'être sur un
  serveur.

[SECURITY.md](SECURITY.md) donne les détails et explique comment signaler une vulnérabilité en privé.

## Comparaison avec d'autres approches

agent2reader sert à lire, pas à écrire. Vos notes restent dans votre dossier ou votre stockage, et vous
les ouvrez à une adresse web. En contrepartie, vous gardez quelque chose en service : une passerelle ou un
Worker.

**Obsidian, avec Sync ou Publish**

- *Préférable pour* l'écriture, sa principale force ; pour les plugins ; et sur les appareils où l'on peut
  l'installer. Il fonctionne hors ligne et il n'y a rien à garder en service. L'application est gratuite ;
  Sync et Publish sont des options payantes.
- *Où sont les notes :* sur chaque appareil. Sur les serveurs d'Obsidian, Sync garde une copie chiffrée de
  bout en bout et Publish les pages que vous choisissez.
- *Autres lecteurs :* Sync partage un coffre avec des personnes qui installent l'application et ont leur
  propre abonnement Sync. Publish est l'alternative la plus proche d'agent2reader : un site hébergé à une
  adresse web, pour tout le monde ou pour les détenteurs d'un mot de passe, avec recherche, graphe et
  aperçus au survol.
- *Ensemble :* écrivez dans Obsidian et lisez le même coffre ici, sur une machine où il n'est pas installé
  ou avec un ensemble de KB différent pour chaque personne.

**Un générateur de site statique, comme Quartz ou MkDocs**

- *Préférable pour* publier à l'intention de tous : de simples fichiers, des pages que les moteurs de
  recherche peuvent trouver, des thèmes, et seulement un hébergement web à gérer. agent2reader est destiné
  aux notes qui restent privées : il a une connexion par identifiant, demande aux moteurs de recherche de
  rester à l'écart et ne nécessite aucun build après une modification.
- *Où sont les notes :* dans votre dépôt et sur l'hébergement web. Vous écrivez dans votre propre éditeur,
  puis vous reconstruisez le site.
- *Autres lecteurs :* tout le monde, sauf restriction de l'hébergeur. Pas hors ligne par défaut.
- *Graphe des liens :* un plugin activé par défaut dans Quartz ; aucun intégré à MkDocs.

**Un service de notes hébergé**

- *Préférable pour* une équipe qui écrit ensemble, souvent à plusieurs en même temps, et ne veut rien
  faire tourner.
- *Où sont les notes :* sur les serveurs du fournisseur. agent2reader les garde sous forme de fichiers à
  l'endroit de votre choix.
- *Autres lecteurs :* des comptes et des liens de partage, à une adresse web ou dans une application.
  L'usage hors ligne et les graphes de liens dépendent du service.

## FAQ

**Ai-je besoin d'agent2kb ?** Non. N'importe quel dossier de Markdown convient ; voir [ce qui nécessite
agent2kb](#ce-qui-nécessite-agent2kb).

**Ai-je besoin d'une IA ou d'une clé ?** Seulement pour « Demander à l'IA ».

**« Demander à l'IA » peut-il utiliser une IA sur mon propre ordinateur ?** L'application peut appeler
toute adresse compatible OpenAI qui accepte les appels depuis un navigateur (CORS), comme un Ollama local,
et une clé y est facultative. Aucun serveur local particulier n'a été testé.

**Puis-je y modifier une note ?** Non. Modifiez-la là où vous le faites toujours ; le changement apparaît
ici après la prochaine synchronisation.

**Fonctionne-t-il dans Safari ou Firefox ?** On ne le sait pas encore : il n'a été testé que dans Chrome.
Les retours sont bienvenus.

**Comment le mettre sur l'écran d'accueil de mon téléphone ?** Ouvrez son adresse HTTPS dans le navigateur
du téléphone et choisissez « Installer » ou « Ajouter à l'écran d'accueil ». Les tests automatiques
utilisent une fenêtre Chrome de la taille d'un téléphone, pas un vrai téléphone.

**Combien de notes peut-il gérer ?** La plus grande KB avec laquelle il est testé compte 3 300 pages.

### Limites

- Pas de modification, pas d'importation, et pas d'application dans les magasins d'applications.
- Le son et la vidéo ne sont affichés que par leur nom. Un PDF est téléchargé, pas affiché dans
  l'application.
- Les formules mathématiques et les diagrammes Mermaid apparaissent tels qu'ils sont écrits, le code n'a
  pas de couleurs, et une note intégrée (`![[note]]`) est un lien.
- Les `#tags` dans le texte ne comptent que dans les coffres Obsidian et les graphes Logseq ; les
  étiquettes du bloc de champs en tête de fichier (le *frontmatter*) comptent partout.
- Un fichier Markdown de plus de 4 Mo est laissé de côté.
- La carte ne peut pas être modifiée. Sa fluidité sur une vraie carte graphique n'a pas été mesurée.

Ce qui pourrait venir ensuite se trouve dans [ROADMAP.md](ROADMAP.md).

## Documentation

Les documents ci-dessous sont en anglais.

| | |
|---|---|
| [docs/sources.md](docs/sources.md) | Dossiers et buckets S3, les dispositions, les liens, l'enregistrement des réponses, ce qui se passe quand le stockage est en panne |
| [docs/docker.md](docs/docker.md) | Sur un serveur avec Docker, HTTPS, l'image publiée |
| [docs/users.md](docs/users.md) | Plusieurs personnes : rôles, KB par personne, mots de passe |
| [docs/cloudflare.md](docs/cloudflare.md) | Un Cloudflare Worker devant votre passerelle |
| [docs/cloudflare-d1.md](docs/cloudflare-d1.md) | Cloudflare uniquement : un Worker avec un index D1 |
| [reader.example.yaml](reader.example.yaml) | Un fichier de configuration commenté |
| [CHANGELOG.md](CHANGELOG.md) | Ce que contient chaque version |
| [ROADMAP.md](ROADMAP.md) | Ce qui pourrait venir ensuite |

## Contribuer

[CONTRIBUTING.md](CONTRIBUTING.md) contient la mise en place, les commandes, un plan du code source et les
vérifications à exécuter. Merci de respecter le [Code de conduite](CODE_OF_CONDUCT.md) et de signaler les
problèmes de sécurité en privé, comme l'explique [SECURITY.md](SECURITY.md).

## Marques déposées

agent2reader est un projet open source indépendant. Il n'est ni affilié à, ni approuvé par, ni sponsorisé
par Obsidian, Anthropic, OpenAI, Google, Amazon Web Services, Cloudflare ou toute autre entreprise ou
produit cité dans ce dépôt. Tous les noms de produits, logos et marques appartiennent à leurs
propriétaires respectifs et ne sont utilisés que pour décrire la compatibilité.

## Licence

[MIT](LICENSE). agent2kb, le compilateur, est un projet distinct et reste sous AGPL-3.0. Les licences des
paquets intégrés à l'application se trouvent dans `third-party-notices.txt`, à côté des fichiers de
l'application.
