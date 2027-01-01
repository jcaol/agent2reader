import type { Dictionary } from "../lib/i18n";

// Spanish: tú, without words of one region only. ¿ ¡ open what ? ! close.
export default {
  "Can't reach the gateway (offline, or the address is wrong).":
    "No se puede conectar con el gateway (sin conexión o dirección incorrecta).",
  "Your login has expired. Please sign in again.": "Tu sesión ha caducado. Vuelve a iniciar sesión.",
  "Your login has expired. Please sign in again.##on the sign-in page": "Tu sesión ha caducado. Vuelve a iniciar sesión.",
  "This site isn't connected to a KB gateway yet.": "Este sitio aún no está conectado a ningún gateway.",
  "The KB gateway isn't responding (the server or tunnel may be down).":
    "El gateway no responde (es posible que el servidor o el túnel esté caído).",
  "Too many requests. Wait a minute and try again.":
    "Demasiadas solicitudes. Espera un minuto y vuelve a intentarlo.",
  "The server has not read this KB completely yet. Try again later ({why}).":
    "El servidor aún no ha leído esta base por completo. Vuelve a intentarlo más tarde ({why}).",
  "Not added to the KB: it does not accept saved answers, or your role is read-only.":
    "No se añadió a la base: no acepta respuestas guardadas o tu rol es de solo lectura.",
  "The storage did not confirm the answer; it may have been saved. You can save it again: the same answer is not stored twice.":
    "El almacenamiento no confirmó la respuesta; puede que ya esté guardada. Puedes guardarla otra vez: la misma respuesta no se almacena dos veces.",
  "The token is wrong or has been changed.": "El token es incorrecto o ha cambiado.",
  "The gateway rejects this origin (add --allow-origin on the server).":
    "El gateway rechaza este origen (añade --allow-origin en el servidor).",
  "The gateway rejects this host name (add --allow-host on the server).":
    "El gateway rechaza este nombre de host (añade --allow-host en el servidor).",
  "This KB isn't on the gateway.": "Esta base no está en el gateway.",
  "Gateway error {status}: {what}": "Error del gateway {status}: {what}",
  "Signing out…": "Cerrando sesión…",
  "Loading…": "Cargando…",
  "Couldn't load the KB": "No se pudo cargar la base",
  "Fetching the KB list…": "Obteniendo la lista de bases…",
  "Try again": "Reintentar",
  "Sign out": "Cerrar sesión",
  "This site can't be reached right now": "No se puede acceder a este sitio en este momento",
  "It is not known yet whether to sign in. It is tried again by itself; there is no need to reload.":
    "Aún no se sabe si hay que iniciar sesión. Se vuelve a intentar automáticamente; no hace falta recargar la página.",
  "{language} could not be loaded, so the interface language has not changed. It is tried again when you are back online. If the app has just been updated, it has to be reloaded.":
    "No se pudo cargar {language}, así que el idioma de la interfaz no ha cambiado. Se volverá a intentar cuando recuperes la conexión. Si la aplicación se acaba de actualizar, hay que recargarla.",
  "Ctrl K": "Ctrl K",
  "Try again now": "Reintentar ahora",
  "Trying again…": "Reintentando…",
  "KBs on a gateway at another address? Add it in Settings":
    "¿Tienes bases en un gateway con otra dirección? Añádelo en Ajustes",
  "Main menu": "Menú principal",
  "Switch KB": "Cambiar de base",
  "Home": "Inicio",
  "Map": "Mapa",
  "Insights": "Análisis",
  "Search": "Buscar",
  "Ask AI##menu": "IA",
  "Ask AI": "Preguntar a la IA",
  "Settings": "Ajustes",
  "Go to page…": "Ir a la página…",
  "Built {date}": "Compilado el {date}",
  "OK": "Aceptar",
  "Your login has expired; you are viewing the copy on this device. <a>Sign in again</a> to sync.":
    "Tu sesión ha caducado; estás viendo la copia de este dispositivo. <a>Vuelve a iniciar sesión</a> para sincronizar.",
  "This browser's storage can't be opened (a private window, for example). You can read while online, but the copy, highlights and notes are not kept.":
    "No se puede abrir el almacenamiento de este navegador (por ejemplo, en una ventana privada). Puedes leer con conexión, pero no se conservarán la copia, los resaltados ni las notas.",
  "This device has no storage space left, so the copy of the KB is incomplete. Everything can be read while online, but not offline, and new highlights may be lost. Free some space, then reload this page.":
    "Este dispositivo no tiene espacio libre, así que la copia de la base está incompleta. Con conexión puedes leerlo todo, pero sin conexión no, y podrían perderse los resaltados nuevos. Libera espacio y recarga esta página.",
  "Another tab still has an older version of agent2reader open. Close it and this one continues.":
    "Otra pestaña tiene abierta una versión anterior de agent2reader. Ciérrala y esta continuará.",
  "Sign-out is not finished: the site could not be reached, so this browser may still be signed in there. It is tried again when you are back online or next open the app. On a shared computer, wait until it succeeds before you leave.":
    "El cierre de sesión no ha terminado: no se pudo acceder al sitio, así que este navegador podría seguir con la sesión iniciada allí. Se volverá a intentar cuando recuperes la conexión o la próxima vez que abras la aplicación. En un equipo compartido, espera a que se complete antes de irte.",
  "The browser did not let the copy on this device be deleted. It is tried again when the app next opens; on a shared computer, clear this site's data in the browser's settings.":
    "El navegador no permitió eliminar la copia de este dispositivo. Se volverá a intentar la próxima vez que se abra la aplicación; en un equipo compartido, borra los datos de este sitio en los ajustes del navegador.",
  "Smaller text": "Texto más pequeño",
  "Larger text": "Texto más grande",
  "Larger text (now {size}px)": "Texto más grande (ahora {size} px)",
  "Light mode": "Modo claro",
  "Dark mode": "Modo oscuro",
  "Switch to {language}": "Cambiar idioma: {language}",
  "Not synced": "Sin sincronizar",
  "Reading local data…": "Leyendo los datos locales…",
  "Syncing {done}/{total}": "Sincronizando {done}/{total}",
  "Checking for updates…": "Buscando cambios…",
  "Offline: using the local copy": "Sin conexión: copia local",
  "Sync failed": "Error de sincronización",
  "Synced {ago}": "Actualizado {ago}",
  "Tap to sync now": "Toca para sincronizar ahora",
  "The server is not ready with this KB yet": "El servidor aún no está listo con esta base",
  "This device has no copy of this KB yet. Connect to the gateway for the first sync.":
    "Este dispositivo aún no tiene una copia de esta base. Para la primera sincronización hay que conectarse al gateway.",
  "Check connection settings": "Revisar los ajustes de conexión",
  "First sync in progress…": "Primera sincronización en curso…",
  "Downloaded {done} / {n} pages": {
    one: "Descargada {done} de {n} página",
    other: "Descargadas {done} de {n} páginas",
  },
  "Fetching the catalogue…": "Obteniendo el catálogo…",
  "Could not load the code that talks to Anthropic. Check the network and reload this page.":
    "No se pudo cargar el código que se comunica con Anthropic. Comprueba la red y recarga esta página.",
  "Stopped.": "Detenido.",
  "The model declined to answer (safety classifier). Try rephrasing, or another model.":
    "El modelo se negó a responder (filtro de seguridad). Prueba a reformular la pregunta o con otro modelo.",
  "The answer hit the length limit and may be cut short.":
    "La respuesta alcanzó el límite de longitud y puede estar cortada.",
  "The API key was refused. Check it in Settings.":
    "La clave de API fue rechazada. Compruébala en Ajustes.",
  "This key may not use this model.": "Esta clave no puede usar este modelo.",
  "Model \"{model}\" was not found.": "No se encontró el modelo “{model}”.",
  "Rate or usage limit reached. Try again later.":
    "Se alcanzó el límite de uso. Vuelve a intentarlo más tarde.",
  "Could not reach the Anthropic API. Check the network.":
    "No se puede conectar con la API de Anthropic. Comprueba la red.",
  "API error {status}: {what}": "Error de la API {status}: {what}",
  "Could not reach {url} (network, or it does not accept calls from a browser).":
    "No se puede conectar con {url} (problema de red, o el servicio no acepta llamadas desde un navegador).",
  "The API key was refused or lacks permission.": "La clave de API fue rechazada o no tiene permiso.",
  "API error {status}": "Error de la API {status}",
  "The provider's content filter blocked this answer.":
    "El filtro de contenido del proveedor bloqueó esta respuesta.",
  "No API key yet.": "Aún no hay clave de API.",
  "Model \"{model}\" or this address was not found.": "No se encontró el modelo “{model}” o esta dirección.",
  "Tap to load the image": "Toca para cargar la imagen",
  "just now": "ahora",
  "# Marks · {kb}": "# Resaltados · {kb}",
  "too many subrequests in one step": "demasiadas solicitudes en un solo paso",
  "timed out": "tiempo de espera agotado",
  "the folder or a file in it is missing or not readable":
    "la carpeta o algún archivo que contiene falta o no se puede leer",
  "the storage's name did not resolve": "no se pudo resolver el nombre del almacenamiento",
  "a TLS problem": "un problema de TLS",
  "the connection failed": "falló la conexión",
  "a Worker limit was hit": "se alcanzó un límite del Worker",
  "unexpected error": "error inesperado",
  "storage answered {status}": "el almacenamiento respondió {status}",
  "storage gave something other than a listing":
    "el almacenamiento devolvió algo que no es una lista de archivos",
  "storage cut the listing short": "el almacenamiento devolvió una lista de archivos incompleta",
  "storage could not be read ({why})": "no se pudo leer el almacenamiento ({why})",
  "the gateway's log": "el registro del gateway",
  "`detail` in the answer to POST /api/admin/sync": "`detail` en la respuesta a POST /api/admin/sync",
  "{files} and {n} more; see {where}": {
    one: "{files} y {n} más; consulta {where}",
    other: "{files} y {n} más; consulta {where}",
  },
  "{n} pages deleted from the storage": {
    one: "{n} página eliminada del almacenamiento",
    other: "{n} páginas eliminadas del almacenamiento",
  },
  "{n} files to go": {
    one: "falta {n} archivo",
    other: "faltan {n} archivos",
  },
  "{failed} of {n} files could not be read: {why} ({files})": {
    one: "no se pudo leer {failed} de {n} archivo: {why} ({files})",
    other: "lectura fallida de {failed} de {n} archivos: {why} ({files})",
  },
  "not shown, because the storage refuses the file: {files} ({why})":
    "no se muestra porque el almacenamiento rechaza el archivo: {files} ({why})",
  "shown as plain text, because the frontmatter or the links cannot be understood: {files}":
    "se muestra como texto sin formato porque no se entienden el frontmatter o los enlaces: {files}",
  "{failed} of {n} files could not be stored in the index; they are tried again ({files})": {
    one: "no se pudo guardar en el índice {failed} de {n} archivo; se volverá a intentar ({files})",
    other: "archivos que no se pudieron guardar en el índice: {failed} de {n}; se volverá a intentar ({files})",
  },
  "{n} pages keep the title, date and links an earlier version gave them: the text leaves no room for new ones in the index ({files})": {
    one: "{n} página conserva el título, la fecha y los enlaces de una versión anterior: el texto no deja espacio en el índice para los nuevos ({files})",
    other: "{n} páginas conservan el título, la fecha y los enlaces de una versión anterior: el texto no deja espacio en el índice para los nuevos ({files})",
  },
  "{deleted}, still shown until the files waiting to be read have had their turn, in case one is the same page under a new name":
    "{deleted}; se sigue mostrando hasta que se lean los archivos pendientes, por si alguno es la misma página con otro nombre",
  "{deleted}, may still be shown for up to {n} minutes, in case a file that cannot be read is the same page under a new name": {
    one: "{deleted}; puede seguir mostrándose hasta {n} minuto más, por si un archivo que no se puede leer es la misma página con otro nombre",
    other: "{deleted}; puede seguir mostrándose hasta {n} minutos más, por si un archivo que no se puede leer es la misma página con otro nombre",
  },
  "{deleted}, removed, although not every new file could be read":
    "{deleted}; ya no se muestra, aunque no se pudieron leer todos los archivos nuevos",
  "Files the storage lists now: {listed}. Of {total} indexed pages, {missing} are missing, so the index was kept and nothing removed. If they were moved or deleted on purpose, an admin has to confirm it: {call}":
    "Archivos que el almacenamiento muestra ahora: {listed}. De las {total} páginas del índice faltan {missing}, así que se conservó el índice y no se eliminó nada. Si se movieron o eliminaron a propósito, un administrador debe confirmarlo: {call}",
  "it is large, or its storage does not answer": "es grande o su almacenamiento no responde",
  "it is still being indexed": "todavía se está indexando",
  "the catalogue is being rebuilt": "se está reconstruyendo el catálogo",
  "the KB's storage did not accept the file (is its key read-only?)":
    "el almacenamiento de la base no aceptó el archivo (¿su clave es de solo lectura?)",
  "the KB's storage could not be read": "no se pudo leer el almacenamiento de la base",
  "the answer is too long (at most {n} characters)": "la respuesta es demasiado larga (máximo {n} caracteres)",
  "the question is too long (at most {n} characters)": "la pregunta es demasiado larga (máximo {n} caracteres)",
  "the folder {folder} can no longer be opened; nothing is updated until it can, or is left out with exclude":
    "la carpeta {folder} ya no se puede abrir; no se actualiza nada hasta que se pueda o se excluya con exclude",
  "request too large": "solicitud demasiado grande",
  "request failed": "la solicitud falló",
  "the Worker is set to SIGN_IN \"gateway\", but the gateway has no users":
    "el Worker está configurado con SIGN_IN \"gateway\", pero el gateway no tiene usuarios",
  "no sign-in has been set up for this site": "este sitio no tiene configurado el inicio de sesión",
  "the gateway returned no pages": "el gateway no devolvió ninguna página",
  "too many files at once; try again in a moment": "demasiados archivos a la vez; vuelve a intentarlo en un momento",
  "too many long pages at once; try again in a minute": "demasiadas páginas largas a la vez; vuelve a intentarlo en un minuto",
  "the knowledge base gateway answered {status}": "el gateway de la base respondió {status}",
  "The answer to your last question: {what}": "La respuesta a tu última pregunta: {what}",
  "You left Ask before the answer was finished, so it was not added to the KB.":
    "Saliste de “Preguntar a la IA” antes de que terminara la respuesta, así que no se añadió a la base.",
  "your configured endpoint": "el endpoint que has configurado",
  "It is not a finished answer, so it was not added to the KB by itself.":
    "La respuesta no está completa, así que no se añadió automáticamente a la base.",
  "{n} pages were not sent to the model due to the length limit: {titles}": {
    one: "{n} página no se envió al modelo por el límite de longitud: {titles}",
    other: "{n} páginas no se enviaron al modelo por el límite de longitud: {titles}",
  },
  "No relevant pages found in the KB; the model has no sources to cite.":
    "No se encontraron páginas relevantes en la base; el modelo no tiene fuentes que citar.",
  "Error: {what}": "Error: {what}",
  "The unfinished answer was not added to the KB by itself.":
    "La respuesta incompleta no se añadió automáticamente a la base.",
  "Ask this KB with your own key. Each question finds the {n} most relevant pages and sends them with the question <b>directly</b> from this device to {provider} ({model}). The key is stored only in this browser and never passes through the gateway.":
    "Pregunta a esta base con tu propia clave. Para cada pregunta se buscan las {n} páginas más relevantes y se envían con la pregunta <b>directamente</b> desde este dispositivo a {provider} ({model}). La clave se guarda solo en este navegador y nunca pasa por el gateway.",
  "no model chosen": "ningún modelo elegido",
  "To find the pages, the question also goes to your gateway's search; turn server search off in Settings to avoid that.":
    "Para encontrar las páginas, la pregunta también se envía a la búsqueda de tu gateway; para evitarlo, desactiva la búsqueda en el gateway en Ajustes.",
  "Server search is off: the pages are found on this device, and the question does not go to your gateway unless you add the answer to the KB. A source page that is picked and not on this device is still fetched from the gateway.":
    "La búsqueda en el gateway está desactivada: las páginas se buscan en este dispositivo y la pregunta no se envía a tu gateway, salvo que añadas la respuesta a la base. Si se elige un original que no está en este dispositivo, se sigue obteniendo del gateway.",
  "Not set up yet: go to <a>Settings → Ask AI</a> and enter an API key and model.":
    "Aún sin configurar: ve a <a>Ajustes → Preguntar a la IA</a> e introduce una clave de API y un modelo.",
  "Finding relevant pages…": "Buscando páginas relevantes…",
  "Ask a follow-up…": "Haz otra pregunta…",
  "e.g. What do we know about Redis Cluster?": "p. ej., ¿Qué sabemos sobre Redis Cluster?",
  "This KB does not accept saved answers, or your role is read-only":
    "Esta base no acepta respuestas guardadas o tu rol es de solo lectura",
  "Add answer to KB": "Añadir la respuesta a la base",
  "Add answer to KB (the server has not said yet whether it takes answers)":
    "Añadir la respuesta a la base (el servidor aún no ha indicado si acepta respuestas)",
  "Cannot add to KB right now (the server has not read it completely)":
    "Ahora no se puede añadir a la base (el servidor aún no la ha leído por completo)",
  "Cannot add to KB (not enabled, or read-only)":
    "No se puede añadir a la base (no activado o solo lectura)",
  "New conversation": "Nueva conversación",
  "Stop": "Detener",
  "Ask": "Preguntar",
  "If {model}'s safety classifier refuses, the API retries once with a fallback model (may cost extra).":
    "Si el filtro de seguridad de {model} se niega, la API lo intenta una vez más con un modelo alternativo (puede tener un coste adicional).",
  "Not added to the KB: the server has not read it completely yet. Try again in a while.":
    "No se añadió a la base: el servidor aún no la ha leído por completo. Vuelve a intentarlo dentro de un rato.",
  "✓ Added to KB: <a>file</a>. It is searchable now; it is folded into the wiki pages when a2kb compile next runs on the backend (as derived context, never as a source).":
    "✓ Añadida a la base: <a>archivo</a>. Ya se puede buscar; se integrará en las páginas del wiki la próxima vez que se ejecute a2kb compile en el servidor (como contexto derivado, nunca como fuente).",
  "✓ Added to KB: <a>file</a>. Saved as a note of its own; no other page changes.":
    "✓ Añadida a la base: <a>archivo</a>. Se guardó como una nota aparte; no cambia ninguna otra página.",
  "Thinking…": "Pensando…",
  "Adding to the KB…": "Añadiendo a la base…",
  "Retry adding to KB": "Reintentar añadir a la base",
  "Add to KB": "Añadir a la base",
  "Download .md": "Descargar .md",
  "Pages sent to the model": "Páginas enviadas al modelo",
  "Topic without a page": "Tema sin página",
  "The KB has no page on this topic yet. It may appear after the next compile or <code>a2kb stubs</code>.":
    "La base aún no tiene una página sobre este tema. Puede que aparezca tras la próxima compilación o tras <code>a2kb stubs</code>.",
  "{n} pages mention it:": {
    one: "{n} página lo menciona:",
    other: "{n} páginas lo mencionan:",
  },
  "No pages mention this topic yet.": "Ninguna página menciona este tema todavía.",
  "Search all text for “{text}”": "Buscar “{text}” en todo el texto",
  "Weekly digest": "Resumen semanal",
  "New##pages": "Novedades",
  "Articles": "Artículos",
  "Concepts": "Conceptos",
  "Q&A": "Preguntas y respuestas",
  "Sources": "Originales",
  "← Back to all": "← Volver a todo",
  "{n} pages": {
    one: "{n} página",
    other: "{n} páginas",
  },
  "{n} pages##on the map": {
    one: "{n} página",
    other: "{n} páginas",
  },
  "{n} articles": {
    one: "{n} artículo",
    other: "{n} artículos",
  },
  "{n} articles##in Insights": {
    one: "{n} artículo",
    other: "{n} artículos",
  },
  "{n} concepts": {
    one: "{n} concepto",
    other: "{n} conceptos",
  },
  "{n} sources": {
    one: "{n} original",
    other: "{n} originales",
  },
  "My highlights": "Mis resaltados",
  "This KB is not available on the server right now: still reading {n} files.": {
    one: "Esta base no está disponible en el servidor en este momento: aún queda {n} archivo por leer.",
    other: "Esta base no está disponible en el servidor en este momento: aún quedan {n} archivos por leer.",
  },
  "This KB is not available on the server right now; it may still be reading it.":
    "Esta base no está disponible en el servidor en este momento; puede que aún la esté leyendo.",
  "You see the copy on this device, with your highlights and stars. The next sync after the server is ready updates it.":
    "Estás viendo la copia de este dispositivo, con tus resaltados y favoritos. Cuando el servidor esté listo, la siguiente sincronización la actualizará.",
  "The server cannot read this KB's storage (last success: {when}), so what you see here may be incomplete or out of date: {why}. Please tell an admin.":
    "El servidor no puede leer el almacenamiento de esta base (última lectura correcta: {when}), así que lo que ves aquí puede estar incompleto o desactualizado: {why}. Avisa a un administrador.",
  "The server cannot read this KB's storage, so what you see here may be incomplete or out of date: {why}. Please tell an admin.":
    "El servidor no puede leer el almacenamiento de esta base, así que lo que ves aquí puede estar incompleto o desactualizado: {why}. Avisa a un administrador.",
  "This KB is empty on the server.": "Esta base está vacía en el servidor.",
  "{n} new pages since last visit ({ago})": {
    one: "{n} página nueva desde la última visita ({ago})",
    other: "{n} páginas nuevas desde la última visita ({ago})",
  },
  "{n} new pages since last visit": {
    one: "{n} página nueva desde la última visita",
    other: "{n} páginas nuevas desde la última visita",
  },
  "Show new pages": "Ver páginas nuevas",
  "Mark all as seen": "Marcar todo como visto",
  "Starred": "Favoritos",
  "Filter concepts…": "Filtrar conceptos…",
  "Filter titles…": "Filtrar títulos…",
  "mentioned in {n}": {
    one: "mencionado en {n} página",
    other: "mencionado en {n} páginas",
  },
  "No matching pages.": "No hay páginas que coincidan.",
  "Show more ({n} left)": "Mostrar más (quedan {n})",
  "Latest issue": "Último número",
  "Read in full (key entities, new concepts, follow-ups) →":
    "Leer completo (entidades clave, conceptos nuevos, próximos pasos) →",
  "Open this issue →": "Abrir este número →",
  "Undated": "Sin fecha",
  "{month}: {count}": "{month}: {count}",
  "{n} in the last 30 days": {
    one: "{n} en los últimos 30 días",
    other: "{n} en los últimos 30 días",
  },
  "Trends": "Tendencias",
  "Tool radar": "Radar de herramientas",
  "New articles, last 30 days": "Artículos nuevos, últimos 30 días",
  "Same as previous 30 days": "Igual que los 30 días anteriores",
  "{change} (previous 30 days: {before})": "{change} (30 días anteriores: {before})",
  "Top tag (12 months)": "Etiqueta principal (12 meses)",
  "No tags yet": "Aún no hay etiquetas",
  "New tools (60 days)": "Herramientas nuevas (60 días)",
  "See tool radar →": "Ver el radar de herramientas →",
  "New articles per month": "Artículos nuevos por mes",
  "Tag × month": "Etiqueta × mes",
  "Show numbers": "Mostrar números",
  "No tagged articles in the last 12 months.": "No hay artículos con etiquetas en los últimos 12 meses.",
  "Articles per tag per month": "Artículos por etiqueta y mes",
  "Tag": "Etiqueta",
  "Total": "Total",
  "Fewer": "Menos",
  "More": "Más",
  "Rising tags": "Etiquetas en alza",
  "Last 30 days above the monthly average of the 90 days before":
    "Últimos 30 días por encima de la media mensual de los 90 días anteriores",
  "Rising tools and names": "Herramientas y nombres en alza",
  "Counted from the entities in article frontmatter":
    "Contados a partir de las entities del frontmatter de los artículos",
  "Last 30 days": "Últimos 30 días",
  "Previous monthly average": "Media mensual anterior",
  "Nothing notably rising in the last 30 days.": "Nada destaca al alza en los últimos 30 días.",
  "(before: {n}/month)": "(antes: {n}/mes)",
  "Emerging": "Emergente",
  "First seen within 60 days, mentioned twice or more":
    "Visto por primera vez en los últimos 60 días y mencionado dos veces o más",
  "Hot": "En auge",
  "Mentioned three times or more in the last 30 days": "Mencionado tres veces o más en los últimos 30 días",
  "Steady": "Constante",
  "Comes up now and then": "Aparece de vez en cuando",
  "Fading": "En descenso",
  "Not seen for 90 days": "Sin aparecer desde hace 90 días",
  "No tools for the radar yet. The radar reads the <code>entities:</code> list in article frontmatter (written by agent2kb when compiling); a name counts only once it appears in two or more articles.":
    "Aún no hay herramientas para el radar. El radar lee la lista <code>entities:</code> del frontmatter de los artículos (la escribe agent2kb al compilar); un nombre solo cuenta cuando aparece en dos artículos o más.",
  "From the <code>entities</code> of {articles} articles: {names} tools, products and names (mentioned in at least two). Tap one to see the articles that mention it.":
    "Contado a partir de las <code>entities</code> de los artículos. Artículos: {articles}. Herramientas, productos y nombres (mencionados en al menos dos): {names}. Toca uno para ver los artículos que lo mencionan.",
  "Find a tool…": "Buscar una herramienta…",
  "{n} more; use the search above.": "{n} más; usa la búsqueda de arriba.",
  "← Back to tool radar": "← Volver al radar de herramientas",
  "Mentioned in {n} articles": {
    one: "Mencionado en {n} artículo",
    other: "Mencionado en {n} artículos",
  },
  "first {date}": "primera vez: {date}",
  "latest {date}": "última vez: {date}",
  "Concept page: {title}": "Página del concepto: {title}",
  "What does our KB know about {name}? How is it used, and what are its limits?":
    "¿Qué sabemos de {name}? ¿Cómo se usa y cuáles son sus límites?",
  "Ask AI about {name}": "Preguntar a la IA sobre {name}",
  "Show all {n}": "Mostrar todo ({n})",
  "Show all {n}##articles": "Mostrar todo ({n})",
  "Local link graph": "Grafo de enlaces cercanos",
  "Wrong username or password.": "Nombre de usuario o contraseña incorrectos.",
  "Too many attempts. Wait a minute and try again.":
    "Demasiados intentos. Espera un minuto y vuelve a intentarlo.",
  "Sign-in isn't set up on this site yet.": "El inicio de sesión aún no está configurado en este sitio.",
  "Please sign in on this site directly.": "Inicia sesión directamente en este sitio.",
  "Can't reach the site. Check your network.": "No se puede acceder al sitio. Comprueba tu red.",
  "Couldn't sign in. Please try again later.": "No se pudo iniciar sesión. Vuelve a intentarlo más tarde.",
  "Please sign in.": "Inicia sesión.",
  "Username": "Nombre de usuario",
  "Password": "Contraseña",
  "Remember me": "Mantener la sesión iniciada",
  "Stay signed in while you use it at least every 30 days; leave unticked on a shared computer":
    "La sesión se mantiene si usas la aplicación al menos una vez cada 30 días; no lo marques en un equipo compartido",
  "Signing in…": "Iniciando sesión…",
  "Sign in": "Iniciar sesión",
  "Hide details": "Ocultar detalles",
  "Show details": "Mostrar detalles",
  "Knowledge map": "Mapa del conocimiento",
  "{n} links": {
    one: "{n} enlace",
    other: "{n} enlaces",
  },
  "{n} main topics": {
    one: "{n} tema principal",
    other: "{n} temas principales",
  },
  "Click a topic name to zoom in; click a dot to see which pages it links to; double-click to open a page.":
    "Haz clic en el nombre de un tema para acercarte y en un punto para ver con qué páginas enlaza; haz doble clic para abrir una página.",
  "Topics": "Temas",
  "{n} other small topics": {
    one: "{n} tema pequeño más",
    other: "{n} temas pequeños más",
  },
  "Ideas": "Ideas",
  "Bridge pages": "Páginas puente",
  "Pages that link several topics; new ideas often appear where they meet.":
    "Páginas que enlazan varios temas; las ideas nuevas suelen surgir donde se encuentran.",
  "Links to {topics}": "Enlaza con {topics}",
  "Unconnected topics": "Temas sin conexión",
  "Neither is small, but they have far fewer links between them than expected. Worth asking why.":
    "Ninguno es pequeño, pero hay muchos menos enlaces entre ellos de lo esperado. Vale la pena preguntarse por qué.",
  "The topics \"{a}\" and \"{b}\" are barely connected in my KB. How are they related? Are there approaches or conclusions one could borrow from the other?":
    "Los temas “{a}” y “{b}” apenas están conectados en mi base. ¿Qué relación tienen? ¿Hay enfoques o conclusiones que uno pueda tomar del otro?",
  "{n} links (about {expected} expected for their size)": {
    one: "{n} enlace (por su tamaño se esperarían unos {expected})",
    other: "{n} enlaces (por su tamaño se esperarían unos {expected})",
  },
  "Often mentioned, no page yet": "Se menciona a menudo, sin página todavía",
  "The KB telling you what it is still missing.": "La base te dice lo que aún le falta.",
  "Pages with no links ({n})": "Páginas sin enlaces ({n})",
  "They are not on the map.": "No están en el mapa.",
  "Take me to a random page": "Ir a una página al azar",
  "Summarise the key points on the topic \"{topic}\" in my KB: what conclusions are shared, what claims contradict each other, and what deserves further research?":
    "Resume los puntos clave del tema “{topic}” en mi base: ¿qué conclusiones se comparten, qué afirmaciones se contradicen y qué merece más investigación?",
  "Whole map": "Mapa completo",
  "{n} pages, {articles} of them articles": {
    one: "{n} página; artículos entre ellas: {articles}",
    other: "{n} páginas; artículos entre ellas: {articles}",
  },
  "Ask AI about this topic": "Preguntar a la IA sobre este tema",
  "Subtopics": "Subtemas",
  "Shown in different colours on the map. Click one to zoom in further.":
    "En el mapa se distinguen por color. Haz clic en uno para acercarte más.",
  "Core pages": "Páginas centrales",
  "The most linked pages in this topic.": "Las páginas con más enlaces de este tema.",
  "Latest articles": "Últimos artículos",
  "Paths to other topics": "Caminos a otros temas",
  "Pages in this topic with the most links outside it.":
    "Las páginas de este tema con más enlaces hacia fuera.",
  "Pages this topic still lacks": "Páginas que aún faltan en este tema",
  "Back to topic": "Volver al tema",
  "Open page": "Abrir la página",
  "Linked topics": "Temas enlazados",
  "Linked pages ({n})": "Páginas enlazadas ({n})",
  "Click one to walk over to it and keep exploring.":
    "Haz clic en una para ir hasta ella y seguir explorando.",
  "Article": "Artículo",
  "How does it connect to another page?": "¿Cómo se conecta con otra página?",
  "Pick another page and the map draws the most direct chain of links between them.":
    "Elige otra página y el mapa dibuja la cadena de enlaces más directa entre las dos.",
  "Title of the other page…": "Título de la otra página…",
  "Other page": "Otra página",
  "Back": "Volver",
  "The other page is not on the map (it may have no links).":
    "La otra página no está en el mapa (puede que no tenga enlaces).",
  "How are \"{a}\" and \"{b}\" related?": "¿Qué relación hay entre “{a}” y “{b}”?",
  "Back to \"{title}\"": "Volver a “{title}”",
  "Chain of links between the two pages": "Cadena de enlaces entre las dos páginas",
  "No path of links connects these two pages: they are in separate parts of the map.":
    "Ninguna cadena de enlaces conecta estas dos páginas: están en partes separadas del mapa.",
  "{n} steps. The route avoids large overview pages that link to everything and prefers more specific pages.": {
    one: "{n} paso. La ruta evita las grandes páginas generales que enlazan con todo y prefiere páginas más concretas.",
    other: "{n} pasos. La ruta evita las grandes páginas generales que enlazan con todo y prefiere páginas más concretas.",
  },
  "Reverse": "Invertir",
  "Ask AI how they relate": "Preguntar a la IA qué relación tienen",
  "7 days": "7 días",
  "30 days": "30 días",
  "90 days": "90 días",
  "1 year": "1 año",
  "Layout failed": "Error al distribuir el mapa",
  "No links to draw yet": "Aún no hay enlaces que dibujar",
  "The pages in this KB are not linked to each other yet.":
    "Las páginas de esta base aún no están enlazadas entre sí.",
  "{n} pages · click to zoom in": {
    one: "{n} página · clic para acercar",
    other: "{n} páginas · clic para acercar",
  },
  "Location": "Ubicación",
  "Find a page on the map…": "Buscar en el mapa…",
  "Find a page on the map": "Buscar una página en el mapa",
  "Colour by": "Colorear por",
  "Topic##cluster": "Tema",
  "Type": "Tipo",
  "Age": "Fecha",
  "Filter": "Filtrar",
  "Zoom in": "Acercar",
  "Zoom out": "Alejar",
  "Show all": "Mostrar todo",
  "Stubs (no content yet)": "Esbozos (sin contenido todavía)",
  "Minimum links: {n}": "Mínimo de enlaces: {n}",
  "Show cross-topic links on the whole map": "Mostrar los enlaces entre temas en el mapa completo",
  "Time": "Periodo",
  "All": "Todo",
  "Pages added since your last visit": "Páginas añadidas desde tu última visita",
  "Watch the KB grow month by month from the first month":
    "Mira cómo crece la base mes a mes desde el primero",
  "Timeline": "Cronología",
  "Pause": "Pausar",
  "Play": "Reproducir",
  "Go to month": "Ir al mes",
  "Showing {shown} / {n} pages": {
    one: "Se muestra {shown} de {n} página",
    other: "Se muestran {shown} de {n} páginas",
  },
  "Concept": "Concepto",
  "Stub": "Esbozo",
  "Stub##badge": "Esbozo",
  "Within 7 days": "Menos de 7 días",
  "Within 30 days": "Menos de 30 días",
  "Within 90 days": "Menos de 90 días",
  "Older": "Más antiguo",
  "Building the map…": "Creando el mapa…",
  "Could not draw the map: {why}": "No se pudo dibujar el mapa: {why}",
  "My marks": "Mis resaltados",
  "← Back to home": "← Volver al inicio",
  "{n} marks. Stored only on this device; the KB itself is not changed. Signing out clears them, so export first to keep them.": {
    one: "{n} resaltado. Se guarda solo en este dispositivo; la base en sí no cambia. Al cerrar sesión se borra: expórtalo antes si quieres conservarlo.",
    other: "{n} resaltados. Se guardan solo en este dispositivo; la base en sí no cambia. Al cerrar sesión se borran: expórtalos antes si quieres conservarlos.",
  },
  "No marks yet. Select some text on any page and tap “Highlight”.":
    "Aún no hay resaltados. Selecciona texto en cualquier página y toca “Resaltar”.",
  "Filter marks…": "Filtrar resaltados…",
  "Export Markdown": "Exportar a Markdown",
  "(page no longer in the KB)": "(la página ya no está en la base)",
  "Delete": "Eliminar",
  "Page not found": "Página no encontrada",
  "It may have been deleted or renamed in the KB.":
    "Puede que se haya eliminado o cambiado de nombre en la base.",
  "Back to home": "Volver al inicio",
  "Star": "Añadir a favoritos",
  "Original link": "Enlace original",
  "View source (raw)": "Ver el original (raw)",
  "Show on map": "Ver en el mapa",
  "This page was written by AI from the wiki's sources and is not a primary source. Where they differ, trust the sources (raw/).":
    "Esta página la escribió una IA a partir de las fuentes del wiki y no es una fuente primaria. Si hay diferencias, confía en los originales (raw/).",
  "This page was synthesised by AI from other pages and is not a primary source. Where they differ, trust the articles and sources.":
    "Esta página la sintetizó una IA a partir de otras páginas y no es una fuente primaria. Si hay diferencias, confía en los artículos y los originales.",
  "Stored on this device only": "Guardado solo en este dispositivo",
  "The page has changed; this passage can no longer be found.":
    "La página ha cambiado; ya no se encuentra este pasaje.",
  "Edit note": "Editar nota",
  "Add note": "Añadir nota",
  "Backlinks": "Enlaces entrantes",
  "Pages that mention this page": "Páginas que mencionan esta página",
  "Outgoing links": "Enlaces salientes",
  "Pages this page mentions": "Páginas que esta página menciona",
  "Topics without a page": "Temas sin página",
  "Contents": "Contenido",
  "Link graph": "Grafo de enlaces",
  "Links here": "Enlaza aquí",
  "Linked from here": "Enlazada desde aquí",
  "Both": "Ambos",
  "Highlight": "Resaltar",
  "Highlight note": "Nota del resaltado",
  "Why highlight this? (optional)": "¿Por qué resaltar esto? (opcional)",
  "Save": "Guardar",
  "Close": "Cerrar",
  "Delete highlight": "Eliminar resaltado",
  "Go to page": "Ir a la página",
  "Type a title to jump to a page…": "Escribe un título para ir a una página…",
  "Recently viewed": "Vistas recientemente",
  "Search all text…": "Buscar en todo el texto…",
  "Also search via the gateway (by keyword, including sources not kept on this device; your search words, and each whole question you put to Ask AI, are sent to your gateway)":
    "Buscar también en el gateway (por palabras clave, incluidos los originales que no están en este dispositivo; tus palabras de búsqueda y cada pregunta completa que hagas en “Preguntar a la IA” se envían a tu gateway)",
  "Gateway results": "Resultados del gateway",
  "Searching the gateway…": "Buscando en el gateway…",
  "Can't reach the gateway; showing local results only.":
    "No se puede conectar con el gateway; solo se muestran los resultados locales.",
  "On this device ({n})": "En este dispositivo ({n})",
  "On this device": "En este dispositivo",
  "No results for “{text}”. Every word must appear; try fewer words.":
    "No hay resultados para “{text}”. Deben aparecer todas las palabras; prueba con menos.",
  "Start typing to search the copy on this device. Works offline too.":
    "Empieza a escribir para buscar en la copia de este dispositivo. También funciona sin conexión.",
  "Remove \"{name}\" and its copy on this device? (The KB itself is not affected.)":
    "¿Quitar “{name}” y su copia de este dispositivo? (La base en sí no se ve afectada).",
  "Clear the copy on this device and download it again?":
    "¿Borrar la copia de este dispositivo y volver a descargarla?",
  "The browser did not let the copy on this device be deleted.":
    "El navegador no permitió eliminar la copia de este dispositivo.",
  "Admin": "Administrador",
  "Editor (can add answers)": "Editor (puede añadir respuestas)",
  "Read only": "Solo lectura",
  "Same as the interface": "El mismo que la interfaz",
  "Same as the question": "El mismo que la pregunta",
  "Connect your KB": "Conecta tu base de conocimiento",
  "This app reads your notes (a folder or S3) through a reader gateway. Storage access stays on the server; here you only need the gateway's address and token. For a gateway on this machine (loopback) the token can be left empty.":
    "Esta aplicación lee tus notas (una carpeta o S3) a través de un gateway. El acceso al almacenamiento se queda en el servidor; aquí solo necesitas la dirección y el token del gateway. Si el gateway está en este equipo (loopback), el token puede quedar vacío.",
  "Account": "Cuenta",
  "Signed in: <b>{user}</b>": "Sesión iniciada: <b>{user}</b>",
  "Set by an admin": "Lo define un administrador",
  "The site can't be reached right now to confirm who is signed in. You can still sign out.":
    "En este momento no se puede acceder al sitio para confirmar quién ha iniciado sesión. Aun así, puedes cerrar la sesión.",
  "Sign out, and clear the KB copy, highlights and AI key on this device?":
    "¿Cerrar sesión y borrar de este dispositivo la copia de la base, los resaltados y la clave de IA?",
  "Signing out deletes from this device: the KB copy with the pictures you looked at, your highlights and notes, starred and recently opened pages, the last place you were reading, and the Ask AI key, provider, address and model. The interface and answer languages, the appearance, the number of pages per question and the fact that this site has a sign-in stay; so do gateways you added yourself and their copies, which you remove separately. Sign out when you finish on a shared computer.":
    "Al cerrar sesión se elimina de este dispositivo: la copia de la base con las imágenes que viste, tus resaltados y notas, los favoritos y las páginas abiertas recientemente, el último punto de lectura, y la clave, el proveedor, la dirección y el modelo de “Preguntar a la IA”. Se conservan los idiomas de la interfaz y de las respuestas, la apariencia, el número de páginas por pregunta y el dato de que este sitio tiene inicio de sesión; también los gateways que hayas añadido y sus copias, que se quitan por separado. En un equipo compartido, cierra sesión cuando termines.",
  "Language": "Idioma",
  "Interface": "Interfaz",
  "AI answers": "Respuestas de la IA",
  "Pages and search snippets stay in their own language; AI answers are written in the language chosen here.":
    "Las páginas y los fragmentos de búsqueda se quedan en su propio idioma; las respuestas de la IA se escriben en el idioma elegido aquí.",
  "KB connections": "Conexiones",
  "signed in on this site": "sesión iniciada en este sitio",
  "KB “{name}”": "base “{name}”",
  "In use": "En uso",
  "Use": "Usar",
  "Remove": "Quitar",
  "Add another gateway (advanced)": "Añadir otro gateway (avanzado)",
  "Sync now": "Sincronizar ahora",
  "Clear this copy and sync again": "Borrar esta copia y volver a sincronizar",
  "Reading": "Lectura",
  "Appearance": "Apariencia",
  "Light": "Claro",
  "Dark": "Oscuro",
  "System##theme": "Como el sistema",
  "Text size {size}px (lists, menus and pages scale together)":
    "Tamaño del texto {size} px (listas, menús y páginas cambian a la vez)",
  "Load images from other sites (those sites see your IP address; when off, tap an image to load it)":
    "Cargar imágenes de otros sitios (esos sitios ven tu dirección IP; si está desactivado, toca una imagen para cargarla)",
  "Also search on the gateway (by keyword): your search words, and each whole question you put to Ask AI, are sent to it. When off, only the copy on this device is searched and neither goes to the gateway's search; a source page that Ask AI picks and this device does not hold is still fetched from the gateway.":
    "Buscar también en el gateway (por palabras clave): se le envían tus palabras de búsqueda y cada pregunta completa que hagas en “Preguntar a la IA”. Si está desactivado, solo se busca en la copia de este dispositivo y nada de eso se envía a la búsqueda del gateway; si “Preguntar a la IA” elige un original que no está en este dispositivo, se sigue obteniendo del gateway.",
  "Ask AI (with your own key)": "Preguntar a la IA (con tu propia clave)",
  "The key is kept in this browser's localStorage only and goes straight from this device to the provider you choose, never through the server or into storage. When you ask, the question and the pages found go to that provider.":
    "La clave se guarda solo en el localStorage de este navegador y va directamente de este dispositivo al proveedor que elijas, sin pasar nunca por el servidor ni el almacenamiento. Cuando preguntas, la pregunta y las páginas encontradas se envían a ese proveedor.",
  "Provider": "Proveedor",
  "OpenAI-compatible endpoint (OpenRouter, Groq, local Ollama…)":
    "Endpoint compatible con OpenAI (OpenRouter, Groq, Ollama local…)",
  "Base URL": "URL base",
  "API key": "Clave de API",
  "May be empty for a local Ollama": "Opcional con un Ollama local",
  "Model": "Modelo",
  "Other (enter a model ID)": "Otro (introducir un ID de modelo)",
  "Model ID": "ID del modelo",
  "e.g. llama3.1": "p. ej., llama3.1",
  "Pages sent per question: {n}": "Páginas enviadas por pregunta: {n}",
  "built {date}##after the version": "compilado el {date}",
  "The test failed.": "La prueba falló.",
  "Testing…": "Probando…",
  "Test key": "Probar la clave",
  "Works ({model}, {ms} ms)": "Funciona ({model}, {ms} ms)",
  "Sends one tiny request, with the key, to {host} to confirm the key and model work.":
    "Envía una solicitud mínima, con la clave, a {host} para comprobar que la clave y el modelo funcionan.",
  "This gateway has not read its KBs completely yet. Try again in a minute ({why}).":
    "Este gateway aún no ha leído sus bases por completo. Vuelve a intentarlo dentro de un minuto ({why}).",
  "This gateway has not read its KBs completely yet. Try again in a minute.":
    "Este gateway aún no ha leído sus bases por completo. Vuelve a intentarlo dentro de un minuto.",
  "This gateway offers no KB.": "Este gateway no ofrece ninguna base.",
  "Add a KB": "Añadir una base",
  "Gateway address": "Dirección del gateway",
  "Empty = {url}": "Vacío = {url}",
  "Token": "Token",
  "The gateway's bearer token (may be empty on this machine)":
    "Token bearer (opcional en local)",
  "Display name (optional)": "Nombre visible (opcional)",
  "Connecting…": "Conectando…",
  "Connect": "Conectar",
  "Editor": "Editor",
  "Reader##role": "Lector",
  "Could not reach the site; try again.": "No se pudo acceder al sitio; vuelve a intentarlo.",
  "That user name is taken.": "Ese nombre de usuario ya está en uso.",
  "A user name is 1–64 letters, digits or . _ @ -.":
    "Un nombre de usuario tiene de 1 a 64 letras sin acento, números o . _ @ -.",
  "An editor or reader needs at least one KB.": "Un editor o lector necesita al menos una base.",
  "You cannot remove or demote yourself.": "No puedes quitarte a ti mismo ni rebajar tu propio rol.",
  "The site must keep at least one admin.": "El sitio debe conservar al menos un administrador.",
  "One of those KBs does not exist.": "Una de esas bases no existe.",
  "Users": "Usuarios",
  "Admins see every KB, can save answers and manage users; editors see their KBs and can save answers; readers can only read. Changes apply at once.":
    "Los administradores ven todas las bases, pueden guardar respuestas y gestionar usuarios; los editores ven sus bases y pueden guardar respuestas; los lectores solo pueden leer. Los cambios se aplican al instante.",
  "Password for \"{name}\" (shown this once; hand it over privately):":
    "Contraseña de “{name}” (solo se muestra esta vez; entrégala en privado):",
  "Copy": "Copiar",
  "Hide": "Ocultar",
  "You": "Tú",
  "Role of {name}": "Rol de {name}",
  "Make a new password for \"{name}\"? Their current sign-ins end at once.":
    "¿Crear una contraseña nueva para “{name}”? Sus sesiones actuales se cierran al instante.",
  "New password": "Nueva contraseña",
  "Remove \"{name}\"? They are signed out at once and can no longer sign in.":
    "¿Quitar “{name}”? Su sesión se cierra al instante y ya no podrá volver a iniciarla.",
  "Every KB": "Todas las bases",
  "KBs they may see": "Bases que puede ver",
  "Add a user": "Añadir un usuario",
  "User name": "Nombre de usuario",
  "Role": "Rol",
  "Add and make a password": "Añadir y crear una contraseña",
  "Could not load this view": "No se pudo cargar esta vista",
  "The app may have just been updated, or you are offline. Reloading usually fixes it; your copy and highlights are not affected.":
    "Puede que la aplicación se acabe de actualizar o que no tengas conexión. Recargar suele resolverlo; tu copia y tus resaltados no se ven afectados.",
  "Reload": "Recargar",
  "Topic": "Tema",
  "Raw": "Original",
  "Digest": "Resumen",
  "System": "Sistema",
  "Primary source": "Fuente primaria",
  "AI-derived": "Generado por IA",
  "Placeholder page": "Página provisional",
  "System page": "Página del sistema",
  "New since last visit": "Novedad desde la última visita",
  "New##badge": "Nuevo",
  // pictures and files
  "This file is not in the KB.": "Este archivo no está en la base.",
  "This file is too large (25 MB at most).": "Este archivo es demasiado grande (25\u00a0MB como máximo).",
  "This file is not what its name says, so it is not opened.": "El contenido del archivo no corresponde a su extensión, así que no se abre.",
  "The KB's storage did not answer, or refused.": "El almacenamiento de la base no respondió o denegó el acceso.",
  "Could not be loaded; click to try again": "No se pudo cargar; haz clic para reintentar",
  "The browser cannot show this picture.": "El navegador no puede mostrar esta imagen.",
  "Download": "Descargar",
  "{name}: {why}": "{name}: {why}",
} satisfies Dictionary;
