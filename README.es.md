<p align="center">
  <img src="docs/assets/hero.svg" width="100%"
    alt="agent2reader: un lector web para sus notas Markdown">
</p>

<p align="center">
  <b>Lea sus propias notas en cualquier navegador: en su equipo o en su teléfono.</b><br>
  agent2reader convierte una carpeta de notas Markdown en un sitio web privado con búsqueda,<br>
  un mapa de cómo se conectan sus notas y una IA a la que puede preguntar por ellas.
</p>

<p align="center">
  <a href="#pruébelo"><b>Pruébelo</b></a> ·
  <a href="#qué-aspecto-tiene">Capturas</a> ·
  <a href="#qué-puede-hacer">Qué puede hacer</a> ·
  <a href="#formas-de-ejecutarlo">En su teléfono</a> ·
  <a href="#privacidad">Privacidad</a> ·
  <a href="#preguntas-frecuentes">Preguntas frecuentes</a> ·
  <a href="#documentación">Documentación</a>
</p>

<p align="center">
  <a href="https://github.com/jcaol/agent2reader/actions/workflows/ci.yml"><img
    src="https://github.com/jcaol/agent2reader/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg"
    alt="Licencia: MIT"></a>
  <img src="https://img.shields.io/badge/node-22%2B-2f5d50.svg" alt="Node 22 o posterior">
  <img src="https://img.shields.io/badge/PWA-installable-0d9488.svg" alt="PWA instalable">
  <img src="https://img.shields.io/badge/works-offline-c2410c.svg" alt="Funciona sin conexión">
</p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <b>Español</b> ·
  <a href="README.pt-BR.md">Português (Brasil)</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.ko.md">한국어</a> ·
  <a href="README.zh-TW.md">繁體中文</a>
</p>

**Es para usted si** guarda sus notas en Markdown (archivos de texto simple que terminan en `.md`) y
quiere leerlas con comodidad, fuera del programa en el que las escribe. Sirve una bóveda (vault) de
Obsidian, un grafo de Logseq, una wiki que una IA escribió para usted o una carpeta corriente.

**No es** un lugar para escribir: usted sigue editando sus notas donde lo hace ahora. Tampoco es un
servicio alojado: lo ejecuta usted mismo, en su equipo, en un servidor o en una cuenta de Cloudflare.

- **Nada que importar.** Lee la carpeta tal como está y, por defecto, no cambia nada en ella.
- **Funciona sin conexión.** Tras la primera visita, hay una copia de sus notas en el navegador. En otros
  dispositivos esto necesita una dirección HTTPS.
- **La IA es opcional.** Solo la pantalla "Preguntar a la IA" necesita un proveedor de IA, con su propia
  clave. El resto funciona sin ella.

## Pruébelo

Lo que necesita, con franqueza:

- **Un equipo con [Node.js](https://nodejs.org) 22 o posterior, y git.** Las pruebas automáticas se
  ejecutan solo en Linux. Los comandos son los mismos en macOS, pero allí no se ha probado, y en Windows
  tampoco.
- **Una terminal**, para pegar tres comandos. No hay instalador gráfico.
- **Unos 400 MB de disco libres**, y unos minutos para el primer arranque.
- **Una carpeta de notas.** Si no tiene ninguna a mano, use el ejemplo de más abajo.

Ponga la ruta de sus propias notas en lugar de `~/Notes`. Un nombre con espacios necesita comillas, así:
`~/"My Notes"`.

```bash
git clone https://github.com/jcaol/agent2reader.git && cd agent2reader
npm install && npm run build
npm run gateway -- ~/Notes                # http://127.0.0.1:8780/
```

Abra http://127.0.0.1:8780/ en su navegador y pulse **Conectar**. Deje vacíos "Dirección del gateway" y
"Token": solo hacen falta cuando las notas están en otra máquina. Aparecen sus notas, y solo este equipo
puede abrir la dirección.

**Deje la terminal abierta** mientras lee; `Ctrl+C` en ella detiene el programa. Para volver a empezar
otro día, vuelva a la carpeta (`cd agent2reader`) y ejecute solo la última de las tres líneas.

**¿No tiene notas a mano?** Ejecute `npm run demo` en lugar de la última línea. Sirve el ejemplo de las
capturas en http://127.0.0.1:8791/ con el token `demo-token-demo-token`, y necesita `python3`.

**¿Varias carpetas?** Indíquelas todas: `npm run gateway -- ~/Notes ~/Work/wiki`. Cada una se convierte en
una *base de conocimiento* (KB) propia, y usted cambia de una a otra en la aplicación.

Para leer también en su teléfono, consulte [Formas de ejecutarlo](#formas-de-ejecutarlo).

## Qué aspecto tiene

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/map-dark.webp">
  <img src="docs/assets/map-light.webp" width="100%"
    alt="El mapa del conocimiento de una KB de ejemplo: 268 páginas en ocho grupos con color y nombre, y al
    lado la lista de temas y las páginas que los conectan">
</picture>
</p>

<p align="center">
  <img src="docs/assets/feed.webp" width="405"
    alt="El feed: pestañas, etiquetas y artículos por mes con su primer párrafo">
  <img src="docs/assets/map-page.webp" width="405"
    alt="El mapa con la página Reranking enfocada: líneas hacia las páginas con las que está enlazada, cada una con su nombre, y el resto del mapa atenuado">
  <br><i>El feed, con sus etiquetas; y una página enfocada en el mapa, con las páginas con las que está enlazada.</i>
</p>

<p align="center">
  <img src="docs/assets/page.webp" width="405"
    alt="El final de una página: enlaces a otras páginas, uno de ellos discontinuo porque la página aún no existe, y la lista de enlaces entrantes">
  <img src="docs/assets/ask.webp" width="405"
    alt="Una respuesta en la pantalla de preguntas: tres puntos, cada uno con una cita numerada, y las páginas enviadas al modelo">
  <br><i>El final de una página: un enlace discontinuo aún no tiene página, y después vienen los enlaces entrantes. Una respuesta de "Preguntar a la IA", con sus citas.</i>
</p>

<p align="center">
  <img src="docs/assets/page-files.webp" width="405"
    alt="Una imagen dentro de una página: un gráfico de barras y, debajo, un enlace a un archivo PDF">
  <br><i>Una imagen de las notas, y un enlace que descarga un PDF.</i>
</p>

<p align="center">
  <img src="docs/assets/language.webp" width="100%"
    alt="La parte superior de Ajustes en cada uno de los ocho idiomas de la interfaz: inglés, alemán, español, francés, japonés, coreano, cantonés y chino tradicional">
  <br><i>La parte superior de Ajustes en los ocho idiomas de la interfaz: inglés, alemán, español y francés, y debajo japonés, coreano, cantonés y chino tradicional.</i>
</p>

<p align="center">
  <img src="docs/assets/phone-digest.webp" width="300"
    alt="En una pantalla del tamaño de un teléfono: el resumen semanal más reciente, abierto en el feed">
  <img src="docs/assets/phone-page.webp" width="300"
    alt="En una pantalla del tamaño de un teléfono: una página con el tema oscuro">
  <br><i>En un teléfono: el resumen semanal más reciente y una página con el tema oscuro.</i>
</p>

*Capturas de la KB de ejemplo, que es sintética. La respuesta de la pantalla de preguntas se escribió para
la imagen; no se llamó a ningún modelo.*

## Qué puede hacer

| | |
|---|---|
| **Explorar** | Los artículos más recientes primero, por mes y etiqueta. Los conceptos, los resúmenes semanales, las respuestas guardadas ("Preguntas y respuestas") y los originales (los textos de los que salió una wiki) tienen sus propias pestañas, igual que las páginas nuevas desde su última visita |
| **Leer** | Los enlaces entre notas se abren dentro de la aplicación, con una vista previa al pasar el cursor. Cada página muestra sus *enlaces entrantes* (las páginas que enlazan a ella) y tiene una tabla de contenido y un pequeño grafo de sus vecinas. También funcionan los callouts y los `==resaltados==` de Obsidian, las listas de tareas y las notas al pie, excepto en las KB de `agent2kb` |
| **Encontrar** | Busque en todo el texto, también sin conexión: se encuentra una página cuando tiene todas las palabras que escribió (cuentan las ocho primeras). `Ctrl/Cmd+K` o `/` salta a una página por su título, y ofrece primero sus páginas favoritas y recientes |
| **Ver el mapa** | Sus notas como grupos con nombre de páginas enlazadas: [más abajo](#el-mapa) |
| **Preguntar** | Haga una pregunta a una IA. Responde a partir de sus notas y dice qué páginas usó: [más abajo](#preguntar-a-la-ia) |
| **Marcar** | Añada una página a favoritos, o resalte un pasaje y añada una nota. Se conserva solo en este dispositivo |
| **Imágenes y archivos** | Las imágenes PNG, JPEG, GIF, WebP y AVIF se muestran en la página. Los archivos PDF, Word, Excel, PowerPoint y EPUB (DOCX, XLSX, PPTX) se descargan. Hasta 25 MB cada uno; los SVG y todo lo demás se muestran solo por su nombre. Puede [desactivar esto](docs/sources.md#pictures-and-other-files) para una KB |
| **Seguir enlaces que faltan** | Un enlace a una página que nadie ha escrito todavía abre una lista de las páginas que la mencionan |
| **Detectar tendencias** | Artículos nuevos por mes, etiquetas por mes, y qué herramientas y nombres aparecen más o menos a menudo (esta última parte necesita un campo `entities:` en las notas) |
| **Saber quién lo escribió** | En las wikis hechas por una IA, las páginas se marcan como fuente primaria o como generadas por IA. Sus propias notas no llevan esa marca |
| **Ajustarlo a su gusto** | Un tema claro u oscuro, o el de su sistema; texto de 14 a 28 px |

**Idiomas.** La interfaz está en inglés, alemán, español, francés, japonés, coreano, cantonés y chino
tradicional. Los dos últimos son opciones distintas: el cantonés tal como se habla, con caracteres
tradicionales, y el chino escrito estándar. La interfaz empieza en el primero de los idiomas de su
navegador que tenga y, si no hay ninguno, en inglés; puede cambiarlo en Ajustes. Con el navegador en
cantonés (`yue`) empieza en cantonés, y con cualquier otro chino, en chino tradicional. Los textos en
alemán, español, francés, japonés, coreano y chino tradicional, y las traducciones de esta página, se
hicieron a máquina y no los han revisado hablantes nativos. Sus notas nunca se traducen. Una página puede
indicar su propio idioma (`lang: ja`), para que los caracteres chinos, japoneses y coreanos tengan su
forma correcta; si no lo hace, la aplicación [lo deduce del
texto](docs/sources.md#the-language-of-a-page).

### El mapa

Unos miles de notas dibujadas como una sola red son un ovillo de lana. Este mapa está hecho para leerse:

- **Temas.** Las páginas que se enlazan entre sí se dibujan juntas. Un tema lleva el nombre de su página
  de concepto mejor conectada o, si no tiene ninguna, el de su página mejor conectada. Los ocho temas más
  grandes tienen un color.
- **Acercarse** desde el mapa completo a un tema, a un subtema y luego a una página y sus enlaces. El
  botón Atrás y `Esc` llevan de nuevo hacia fuera.
- **Se mantiene igual.** Las mismas notas dan el mismo mapa y, cuando añade algunas, el resto queda más o
  menos donde estaba.
- **Ideas.** Junto al mapa: páginas que conectan varios temas, temas grandes con pocos enlaces entre
  ellos, temas que menciona pero sobre los que nunca escribió, y páginas sin enlaces.
- **Filtros.** Coloree por tema, tipo o fecha; oculte páginas por tipo, número de enlaces o fecha; o
  reproduzca los meses como una cronología.

Los originales, las respuestas guardadas y los resúmenes no están en el mapa. El primer dibujo tarda unos
10 segundos con 3000 páginas; después queda guardado en el dispositivo.

### Preguntar a la IA

- **Necesita** una clave de Anthropic (para Claude), o cualquier servicio con una dirección compatible con
  OpenAI que acepte llamadas desde un navegador. Introdúzcala en Ajustes, donde también puede probarla. El
  proveedor le cobra a usted.
- **Qué se envía:** su pregunta y las 8 páginas que mejor encajan (puede fijar de 3 a 15). La respuesta
  tiene citas numeradas que abren la página, y una lista de todo lo que se envió. Una pregunta de
  seguimiento envía también las preguntas y respuestas anteriores.
- **Cómo se encuentran las páginas:** por las palabras de su pregunta, no por el significado. "log"
  también encuentra "logging", pero una pregunta sobre un coche no encuentra una nota que solo dice
  "automobile". [Qué se encuentra y qué no](docs/sources.md#what-ask-finds).
- **Las respuestas pueden ser erróneas.** Abra las páginas citadas para comprobarlo.
- **Conservar una respuesta:** descárguela como archivo `.md`. O deje que la aplicación guarde las
  respuestas en la KB: está desactivado hasta que arranque con `--save-answers` (en un archivo de
  configuración, `save_answers: true` para la KB), y entonces "Añadir la respuesta a la base" está marcado
  por defecto. Cada respuesta se convierte en un archivo nuevo; sus páginas nunca se modifican. [Adónde
  va](docs/sources.md#saving-answers-into-a-kb).
- **Quédese en la pantalla** mientras se escribe una respuesta. Si sale, se pierde.

## Formas de ejecutarlo

Empiece en su propio equipo. Para leer en su teléfono o en otros equipos necesita una de las otras formas,
porque dan a la aplicación una dirección con HTTPS (el candado de la barra de direcciones). Sin HTTPS, un
navegador ni conserva la aplicación para usarla sin conexión ni la instala como una aplicación.

| Forma | Buena para | Qué hace falta |
|---|---|---|
| **Su propio equipo** | leer en ese equipo | los tres comandos [de arriba](#pruébelo) |
| **Un servidor, con Docker** | teléfono, otros equipos, otras personas | un servidor, y un nombre de dominio para HTTPS. [Guía](docs/docker.md) |
| **Junto con agent2kb** | una wiki que una IA construye a partir de sus fuentes | la instalación Docker de agent2kb, que puede arrancar este lector por usted. [Primeros pasos](https://github.com/jcaol/agent2kb/blob/main/docs/start-here.md), [lector](https://github.com/jcaol/agent2kb/blob/main/docs/reader.md) |
| **Cloudflare delante de su equipo** | leer desde cualquier lugar mientras las notas se quedan en casa | una cuenta de Cloudflare, y un equipo que siga encendido. [Guía](docs/cloudflare.md) |
| **Solo Cloudflare** | ningún equipo ni servidor propio que mantener en marcha | notas en un almacenamiento en línea (un bucket S3), y el plan de pago de Cloudflare (5 USD al mes). Una copia del texto se guarda en Cloudflare. [Guía](docs/cloudflare-d1.md) |

**Inicio de sesión.** Fuera de su propio equipo, la aplicación no arranca sin un inicio de sesión con
contraseña o un token de acceso. Un comando crea el inicio de sesión con una contraseña aleatoria. Si son
varias personas, dé a cada una un rol: *admin* (todas las KB), *editor* (algunas KB, puede guardar
respuestas) o *reader* (algunas KB, solo lectura). [Guía](docs/users.md).

**Más ajustes.** `npm run gateway -- --help` muestra las opciones.
[reader.example.yaml](reader.example.yaml) es un archivo de configuración comentado, para buckets S3 y
ajustes por KB.

## Cómo funciona

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture-dark.svg">
  <img src="docs/assets/architecture-light.svg" width="100%"
    alt="Cómo funciona agent2reader: un gateway (un proceso de Node o un Cloudflare Worker) lee sus notas de una
    carpeta o de un bucket S3, de solo lectura por defecto; la aplicación en el navegador guarda una copia en el
    dispositivo y puede buscar a través del gateway; Preguntar a la IA envía la pregunta y las páginas necesarias
    desde el dispositivo a su propio proveedor de LLM">
</picture>
</p>

Hay dos partes. El **gateway** es un pequeño programa que se ejecuta donde están sus notas y las lee. La
**aplicación** se ejecuta en su navegador: recibe las páginas del gateway, guarda una copia y hace la
búsqueda y el dibujo en su dispositivo. En Cloudflare, un *Worker* (un pequeño programa que Cloudflare
ejecuta por usted) ocupa el lugar del gateway o se pone delante de él.

El gateway busca archivos modificados cada 60 segundos, y la aplicación obtiene solo lo que cambió. Los
originales se obtienen cuando usted o "Preguntar a la IA" abre uno, y las imágenes cuando las mira, así
que solo están disponibles sin conexión después de eso. Se conservan hasta 200 MB de imágenes y archivos.

### Qué puede leer

Carpetas del equipo, o cualquier almacenamiento compatible con S3 (AWS, Cloudflare R2, MinIO, SeaweedFS).
El gateway reconoce por sí mismo estas estructuras:

| Estructura | Qué es | Se reconoce por |
|---|---|---|
| `obsidian` | una bóveda de Obsidian | una carpeta `.obsidian/` |
| `logseq` | un grafo de Logseq guardado como Markdown | `logseq/` con `pages/` o `journals/` |
| `llm-wiki` | una wiki que mantiene una IA, según el patrón de Andrej Karpathy | `wiki/`, normalmente con `raw/` o un archivo como `CLAUDE.md` al lado |
| `llm-wiki-flat` | lo mismo sin la carpeta `wiki/` | `concepts/` o `entities/`, con archivos como `index.md` y `log.md` |
| `agent2kb` | una KB hecha por [agent2kb](https://agent2kb.com) | `wiki/` y `outputs/` una junto a otra |
| `markdown` | cualquier otra carpeta de Markdown | todo lo demás |

Es una suposición, y usted puede corregirla: escriba, por ejemplo, `layout: llm-wiki` para la wiki de una
IA que esté dentro de su bóveda. `exclude:` deja fuera archivos y carpetas. Las reglas exactas, y de dónde
salen los títulos, las fechas y las etiquetas: [docs/sources.md](docs/sources.md#layouts).

### Qué parte necesita agent2kb

Solo una: que las respuestas guardadas mejoren la wiki. [agent2kb](https://github.com/jcaol/agent2kb) es
un programa aparte en el que una IA convierte sus fuentes en una wiki. En una KB de `agent2kb`, una
respuesta guardada se tiene en cuenta la próxima vez que se ejecuta agent2kb (`a2kb compile`). El lector
no puede iniciarlo. En cualquier otra estructura, una respuesta guardada sigue siendo una página propia.
Todo lo demás funciona sin agent2kb.

## Privacidad

La aplicación no hace seguimiento y no necesita ninguna cuenta con nosotros. Lo que sale de su dispositivo
depende de lo que use:

| Qué hace usted | Qué se envía | Adónde |
|---|---|---|
| Leer, explorar, usar el mapa | Nada, una vez que las páginas están en el dispositivo | — |
| Sincronizar, o abrir por primera vez un original, una imagen o un archivo | Qué página o archivo quiere | Su gateway |
| Buscar, con la búsqueda en el gateway activada (**por defecto**) | Las palabras de búsqueda | Su gateway |
| **Preguntar a la IA** | **Su pregunta y el texto de las páginas encontradas** (hasta 15 páginas, 12 000 caracteres cada una, 80 000 en total); en una pregunta de seguimiento, también las preguntas, respuestas y títulos de página anteriores | **El proveedor de IA que eligió, directamente desde su dispositivo** |
| Preguntar a la IA, con la búsqueda en el gateway activada (**por defecto**) | La pregunta completa, para encontrar las páginas | Su gateway |
| Abrir una página con imágenes de otros sitios web (se cargan por defecto) | Su dirección IP | Esos sitios web |

**Si usa Cloudflare**, todo lo que circula entre usted y el gateway pasa por allí, incluidas las palabras
de búsqueda y las preguntas. Con *Cloudflare delante de su equipo*, nada de eso se guarda allí. Con *Solo
Cloudflare*, el Worker es el gateway: el texto de sus notas se **guarda** en Cloudflare en una base de
datos (D1), y Cloudflare tiene la clave de su almacenamiento; las imágenes y los archivos solo pasan. El
registro de solicitudes está desactivado en ambos casos.

**Para que las palabras de búsqueda y las preguntas no vayan al gateway**, desactive "Buscar también en el
gateway" en Ajustes. La búsqueda y "Preguntar a la IA" usan entonces la copia del dispositivo, y
"Preguntar a la IA" puede elegir otras páginas. El proveedor de IA sigue recibiendo la pregunta y las
páginas. Un original que "Preguntar a la IA" necesita se sigue obteniendo, y una respuesta que usted
guarda sigue yendo al gateway con su pregunta.

**Su clave de IA y el token de acceso** se guardan en este navegador. La clave va solo al proveedor de IA,
y el token solo al gateway. Si inicia sesión con contraseña, no hay token en el navegador. Cualquiera que
pueda usar su perfil del navegador puede leerlos: en un equipo compartido, elimine la conexión y la clave
en Ajustes cuando termine.

**Un costo que conviene conocer:** con Claude Opus 5.5, Sonnet 5.5 o Fable 5.2, una pregunta que el modelo
rechaza por motivos de seguridad se intenta de nuevo con otro modelo, y pueden cobrarse los dos intentos.
Consulte [la documentación de
Anthropic](https://platform.claude.com/docs/en/build-with-claude/refusals-and-fallback/pricing).

## Notas de seguridad

- **La aplicación no puede editar ni borrar una página.** Con `save_answers` activado puede añadir
  archivos de respuesta, y nada más.
- **Solo se sirve lo que pertenece a la KB:** sus páginas Markdown, y las imágenes y documentos que una
  página muestra o enlaza. Las carpetas ocultas y los enlaces que salen de la carpeta quedan fuera.
- **El acceso es por KB, no por página.** Quien puede leer una KB puede leerla entera. Quien puede
  escribir una página en ella puede enlazar cualquier imagen o documento que contenga, incluso donde los
  lectores apenas noten el enlace. [Detalles](docs/sources.md#pictures-and-other-files).
- **Las páginas se tratan como no fiables**, porque pueden venir de la web: se eliminan scripts,
  formularios y marcos, también de las respuestas de la IA, y se indica al navegador que solo ejecute los
  scripts de la propia aplicación.
- **La clave de IA se usa en el navegador**, a propósito: se queda con usted en lugar de estar en un
  servidor.

[SECURITY.md](SECURITY.md) tiene los detalles y explica cómo informar de una vulnerabilidad en privado.

## Comparación con otros enfoques

agent2reader es para leer, no para escribir. Sus notas permanecen en su carpeta o almacenamiento, y usted
las abre en una dirección web. A cambio, mantiene algo en marcha: un gateway o un Worker.

**Obsidian, con Sync o Publish**

- *Mejor para* escribir, su punto más fuerte; para los plugins; y en dispositivos donde se puede instalar.
  Funciona sin conexión y no hay nada que mantener en marcha. La aplicación es gratuita; Sync y Publish
  son complementos de pago.
- *Dónde están las notas:* en cada dispositivo. En los servidores de Obsidian, Sync guarda una copia
  cifrada de extremo a extremo y Publish, las páginas que usted elija.
- *Otros lectores:* Sync comparte una bóveda con personas que instalan la aplicación y tienen su propia
  suscripción a Sync. Publish es la alternativa más cercana a agent2reader: un sitio alojado en una
  dirección web, para todo el mundo o para quienes tengan una contraseña, con búsqueda, un grafo y vistas
  previas al pasar el cursor.
- *Juntos:* escriba en Obsidian y lea aquí la misma bóveda, en un equipo que no lo tenga o con un conjunto
  de KB distinto para cada persona.

**Un generador de sitios estáticos, como Quartz o MkDocs**

- *Mejor para* publicar para todo el mundo: archivos sencillos, páginas que los buscadores pueden
  encontrar, temas visuales y solo un alojamiento web que mantener. agent2reader es para notas que siguen
  siendo privadas: tiene inicio de sesión, pide a los buscadores que se mantengan al margen y no necesita
  compilar el sitio tras un cambio.
- *Dónde están las notas:* en su repositorio y en el alojamiento web. Escribe en su propio editor y
  después vuelve a generar el sitio.
- *Otros lectores:* todo el mundo, salvo que el alojamiento lo restrinja. Sin uso sin conexión por
  defecto.
- *Grafo de enlaces:* un plugin activado por defecto en Quartz; ninguno integrado en MkDocs.

**Un servicio de notas alojado**

- *Mejor para* un equipo que escribe junto, a menudo varias personas a la vez, y no quiere mantener nada
  en marcha.
- *Dónde están las notas:* en los servidores del proveedor. agent2reader las mantiene como archivos en el
  lugar que usted elija.
- *Otros lectores:* cuentas y enlaces para compartir, en una dirección web o en una aplicación. El uso sin
  conexión y los grafos de enlaces dependen del servicio.

## Preguntas frecuentes

**¿Necesito agent2kb?** No. Sirve cualquier carpeta de Markdown; consulte [qué parte necesita
agent2kb](#qué-parte-necesita-agent2kb).

**¿Necesito una IA o una clave?** Solo para "Preguntar a la IA".

**¿Puede "Preguntar a la IA" usar una IA en mi propio equipo?** La aplicación puede llamar a cualquier
dirección compatible con OpenAI que acepte llamadas desde un navegador (CORS), como un Ollama local, y
allí la clave es opcional. No se ha probado ningún servidor local en particular.

**¿Puedo editar una nota en él?** No. Edítela donde siempre lo hace; el cambio aparece aquí tras la
siguiente sincronización.

**¿Funciona en Safari o Firefox?** Aún no se sabe: solo se ha probado en Chrome. Se agradecen los
informes.

**¿Cómo lo pongo en la pantalla de inicio de mi teléfono?** Abra su dirección HTTPS en el navegador del
teléfono y elija "Instalar" o "Añadir a pantalla de inicio". Las pruebas automáticas usan una ventana de
Chrome del tamaño de un teléfono, no un teléfono real.

**¿Cuántas notas admite?** La KB más grande con la que se prueba tiene 3300 páginas.

### Límites

- Sin edición, sin importación y sin aplicación en las tiendas de aplicaciones.
- El sonido y el video se muestran solo por su nombre. Un PDF se descarga, no se muestra en la aplicación.
- Las fórmulas matemáticas y los diagramas Mermaid aparecen tal como están escritos, el código no tiene
  colores, y una nota incrustada (`![[note]]`) es un enlace.
- Los `#tags` en el texto cuentan solo en bóvedas de Obsidian y grafos de Logseq; las etiquetas del bloque
  de campos al principio de un archivo (el *frontmatter*) cuentan en todas partes.
- Un archivo Markdown de más de 4 MB se deja fuera.
- El mapa no se puede editar. No se ha medido con qué fluidez se mueve en una tarjeta gráfica real.

Lo que podría venir después está en [ROADMAP.md](ROADMAP.md).

## Documentación

Los documentos siguientes están en inglés.

| | |
|---|---|
| [docs/sources.md](docs/sources.md) | Carpetas y buckets S3, las estructuras, los enlaces, el guardado de respuestas, qué ocurre cuando falla el almacenamiento |
| [docs/docker.md](docs/docker.md) | En un servidor con Docker, HTTPS, la imagen publicada |
| [docs/users.md](docs/users.md) | Varias personas: roles, KB por persona, contraseñas |
| [docs/cloudflare.md](docs/cloudflare.md) | Un Cloudflare Worker delante de su gateway |
| [docs/cloudflare-d1.md](docs/cloudflare-d1.md) | Solo Cloudflare: un Worker con un índice en D1 |
| [reader.example.yaml](reader.example.yaml) | Un archivo de configuración comentado |
| [CHANGELOG.md](CHANGELOG.md) | Qué contiene cada versión |
| [ROADMAP.md](ROADMAP.md) | Lo que podría venir después |

## Contribuir

[CONTRIBUTING.md](CONTRIBUTING.md) contiene la configuración del entorno, los comandos, un mapa del código
fuente y las comprobaciones que hay que ejecutar. Por favor, respete el [Código de
conducta](CODE_OF_CONDUCT.md) y comunique los problemas de seguridad de forma privada, como describe
[SECURITY.md](SECURITY.md).

## Marcas registradas

agent2reader es un proyecto de código abierto independiente. No está afiliado, respaldado ni patrocinado
por Obsidian, Anthropic, OpenAI, Google, Amazon Web Services, Cloudflare ni ninguna otra empresa o
producto mencionado en este repositorio. Todos los nombres de productos, logotipos y marcas registradas
son propiedad de sus respectivos titulares y se usan únicamente para describir la compatibilidad.

## Licencia

[MIT](LICENSE). agent2kb, el compilador, es un proyecto aparte y sigue bajo la AGPL-3.0. Las licencias de
los paquetes incorporados en la aplicación están en `third-party-notices.txt`, junto a los archivos de la
aplicación.
