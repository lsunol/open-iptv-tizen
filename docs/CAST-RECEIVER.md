# Receptor "Enviar al televisor" — contrato para el móvil (Open IPTV)

> **Estado: PROVISIONAL — NO VERIFICADO DE EXTREMO A EXTREMO EN LA TV.** Todo lo marcado ⚠️ se basa en la
> documentación del protocolo Samsung Multiscreen/REST y en inferencia; lo comprueba automáticamente
> `tools/verify-cast-receiver.mjs` (§8, necesita `TV_IP` en `.env.local`).
> Lo único verificado en la TV real: `GET /api/v2/applications/IptvTyzen0.IptvTyzen` sin
> autenticación → `{"name":"IPTV","running":false,…}`.
>
> El receptor de la app Tizen (app/js/lib/cast.js + app/js/adapters/cast-receiver.js) **acepta el payload por
> todas las vías a la vez**, así que el móvil puede implementar el flujo robusto del §5 sin esperar a la verificación:
> si la vía de arranque con datos no funcionara, el mismo flujo cae al canal sin cambiar código.

## 1. Identificadores

| Dato | Valor |
|---|---|
| App Tizen (appId) | `IptvTyzen0.IptvTyzen` (paquete `IptvTyzen0`) |
| API REST de la TV | `http://<ip-tv>:8001/api/v2/` |
| Canal app a app (Multiscreen) | `dev.lluissunol.openiptv.cast` |
| URL del canal para el móvil | `ws://<ip-tv>:8001/api/v2/channels/dev.lluissunol.openiptv.cast?name=<base64("Open IPTV")>` ⚠️ (alternativa TLS: `wss://<ip-tv>:8002/…` mismo path; certificado autofirmado de la TV) |
| Versión del payload | `1` |

## 2. Payload v1

JSON UTF-8 (un objeto):

```json
{ "v": 1, "id": "a1b2c3d4", "url": "http://proveedor:8080/live/USUARIO/CLAVE/1234.m3u8",
  "title": "La 1 HD", "type": "live", "logo": "http://…/logo.png" }
```

| Campo | Obligatorio | Regla |
|---|---|---|
| `v` | recomendado | `1`. Otro valor → rechazo `BAD_VERSION`. |
| `id` | sí (de facto) | Nonce único por envío (≤ 64 caracteres, p. ej. 8–16 hex aleatorios). Sirve para los acuses y para **deduplicar**: el mismo `id` recibido por dos vías en < 10 s se reproduce una sola vez. |
| `url` | sí | `http://` o `https://`, sin espacios, ≤ 4096 caracteres. Es la URL **final del stream** tal como la reproduciría el móvil (Xtream: `/live/u/p/<id>.m3u8` o `.ts`, `/movie/u/p/<id>.<ext>`, `/series/u/p/<id>.<ext>`). La pide la propia TV con avplay (con su User-Agent), así que los tokens de redirección de un solo uso los consume la TV, no el móvil: **no la resuelvas/pidas antes desde el móvil**. |
| `title` | no | Texto mostrado; se recorta a 200 caracteres. |
| `type` | no | `live` (por defecto, reproductor de directo) · `movie` / `episode` (reproductor VOD con barra y avance/retroceso). Otro → `BAD_TYPE`. |
| `logo` | no | `http(s)://…` del logo del canal (pantalla de carga). |

**Codificaciones aceptadas en cualquier vía** (el receptor prueba en este orden):
1. Texto JSON (`{…}`) — usar en el cuerpo HTTP y en el canal.
2. `base64url(JSON UTF-8)` sin relleno `=` — usar donde el valor viaje como cadena opaca (`metaTag`, appControl).
3. Envoltorios: `{"payload": <payload>}`, `{"values": <payload>}` (formato Smart Hub) o `{"metaTag": <payload>}`.

**Límites:** texto recibido ≤ 8192 bytes (en JSON o base64url). En appControl, la clave preferida es `PAYLOAD`,
pero se revisan todas las claves y la `uri`.

**Credenciales:** la `url` puede llevar usuario/clave. La app nunca la registra (logs solo con tipo y vía) ni la
guarda como "último canal". Por `ws://8001` viaja en claro por la LAN (igual que DLNA); `wss://8002` la cifra.

## 2b. Enviar una fuente (lista M3U o cuenta Xtream) — evento `cast.source`

Para no teclear URL, usuario y contraseña con el mando: el móvil envía **una** fuente y la TV pide confirmación
con OK. Implementación: `app/js/lib/cast-source.js` + `cast-receiver.js` + `app.js` (`receiveSource`).

```json
{ "v": 1, "id": "a1b2c3d4", "type": "xtream", "name": "Mi proveedor",
  "server": "http://proveedor:8080", "username": "USUARIO", "password": "CLAVE" }
{ "v": 1, "id": "e5f6a7b8", "type": "m3u", "name": "Mi lista", "url": "http://proveedor/lista.m3u" }
```

| Campo | Regla |
|---|---|
| `v`, `id` | Como en §2 (`id` = nonce por envío; el mismo `id` en < 10 s se ignora). |
| `type` | `m3u` o `xtream`. Otro → `BAD_TYPE`. |
| `name` | Nombre visible (≤ 200). Vacío → el host del servidor/URL. |
| `url` (m3u) / `server` (xtream) | `http(s)://…` ≤ 4096. `server` sin `/player_api.php` (la barra final se quita). |
| `username`, `password` (xtream) | Obligatorios, ≤ 512. La contraseña se guarda tal cual (sin recortar espacios). |

Datos que faltan o no válidos → `BAD_SOURCE`. Texto ≤ 8192 bytes (`TOO_LARGE`).

**Solo por el canal.** `cast.source` no se acepta por el arranque REST, appControl ni `?cast=` (no dejar credenciales
en el cuerpo de arranque). Si la app no está abierta: `POST /api/v2/applications/<id>` con cuerpo `{}`, esperar
`cast.ready` y entonces enviar `cast.source`.

**Envío dirigido.** El móvil envía `cast.source` con `to` = el `from` del `cast.ready` de la app (su id de cliente
en el canal), no `broadcast`, para que otros móviles conectados al canal no reciban las credenciales. Si no lo
conoce, `broadcast`. La app responde siempre al `from` del emisor.

**Flujo en la TV:**
1. Payload válido → `cast.ack {id, ok:true, via:"channel"}` y diálogo *¿Añadir la fuente "X"?* (tipo y origen,
   nunca usuario ni contraseña). Si ya existe una con la misma URL M3U, o el mismo servidor + usuario Xtream, el
   diálogo es *¿Actualizar…?* y no se duplica.
2. Otro diálogo de fuente abierto o comprobación en curso → `cast.ack ok:false code:"BUSY"`.
3. *Añadir/Actualizar* (OK) → se comprueba la conexión como en el formulario (descarga M3U / login Xtream; se omite
   si al actualizar no cambian URL/servidor/usuario/contraseña) → se guarda, pasa a ser la **activa** y la app va a
   Inicio (si estaba reproduciendo, sigue en el reproductor).
4. *Cancelar*, Atrás o cambio de pantalla → nada se guarda.
5. Resultado al móvil: `cast.source.status {id, state, code}` con `state` = `added` | `updated` | `declined` |
   `error` (`code`: `AUTH`, `NETWORK`, `TIMEOUT`, `HTTP`, `EMPTY`, `NO_HEADER`, `BAD_RESPONSE`, `BAD_SOURCE`).
   El usuario puede tardar en coger el mando: esperar el estado hasta ~2 min tras el ack.

La app nunca registra URL, servidor, usuario ni contraseña (logs: solo tipo y códigos). Verificado en escritorio:
`tests/unit/cast-source.test.js`, `tests/e2e/cast-source.e2e.mjs` (CASTSRC-01…05).

## 3. Detección (instalada / en ejecución)

`GET http://<ip-tv>:8001/api/v2/applications/IptvTyzen0.IptvTyzen` — sin cabeceras ni autenticación (✅ verificado).

| Respuesta | Significado |
|---|---|
| `200 {"id":…,"name":"Open IPTV","running":false,"visible":false,…}` | Instalada, no en ejecución (`name` era `"IPTV"` antes de la v1.1.0: no depender del nombre, solo de 200/404 y `running`) |
| `200 {…,"running":true,"visible":true}` | En ejecución y en primer plano |
| `200 {…,"running":true,"visible":false}` ⚠️ | En ejecución en segundo plano (relanzar para traerla al frente) |
| `404` | No instalada → ocultar "Abrir en la app de la TV" y usar DLNA |
| sin respuesta | TV apagada o en otra red (§7) |

Descubrir la TV: el SSDP que ya usa el móvil para DLNA da la IP; `GET http://<ip>:8001/api/v2/` confirma que es una
Samsung Tizen (`device.type = "Samsung SmartTV"`, `device.wifiMac` para Wake-on-LAN).

## 4. Mensajes del canal

Todo mensaje que envía el móvil es:

```json
{ "method": "ms.channel.emit", "params": { "event": "<evento>", "data": "<JSON en texto>", "to": "broadcast" } }
```

`to: "broadcast"` llega a todos los demás conectados al canal (la app de la TV y otros móviles, que lo ignoran);
no depende de que la TV registre a la app como "host". Lo que el móvil recibe tiene la forma
`{"event":"<evento>","data":"<JSON en texto>","from":"<id cliente>"}` (`data` puede llegar ya como objeto: aceptar ambos).

| Evento | Dirección | `data` | Cuándo |
|---|---|---|---|
| `ms.channel.connect` | TV → móvil | `{id, clients:[…]}` | Conexión aceptada |
| `ms.channel.unauthorized` | TV → móvil | — | La TV rechaza la conexión (§6) |
| `cast.hello` | móvil → app | `{}` | "¿Estás?" |
| `cast.ready` | app → móvil | `{"v":1}` | Al conectar la app al canal y como respuesta a `cast.hello` |
| `cast.play` | móvil → app | payload (§2) | Reproducir (sustituye lo que esté sonando) |
| `cast.ack` | app → móvil | `{"id","ok":true,"via"}` o `{"id":"","ok":false,"via","code","message"}` | Payload aceptado y reproductor abierto / rechazado. `via` = `launch` \| `appcontrol` \| `channel` |
| `cast.source` | móvil → app | fuente (§2b), `to` = id de la app | Enviar una fuente (pide confirmación en la TV) |
| `cast.source.status` | app → móvil | `{"id","state":"added"\|"updated"\|"declined"\|"error","code"}` | Resultado final de un `cast.source` |
| `cast.status` | app → móvil | `{"id","state":"playing"\|"error","code"}` | Primer fotograma / fallo de reproducción (`code`: `OPEN_FAILED`, `PREPARE_FAILED`, `PREPARE_TIMEOUT`, `PLAYBACK_ERROR`, `NETWORK`) |

Códigos de rechazo (`cast.ack ok:false`): `BAD_FORMAT`, `BAD_VERSION`, `NO_URL`, `BAD_URL`, `BAD_TYPE`, `TOO_LARGE`;
para `cast.source` además `BAD_SOURCE`, `BUSY` y `UNSUPPORTED` (versión de la app sin §2b).
`message` es un texto en español apto para mostrar al usuario.

## 5. Flujo recomendado para el móvil (robusto: funciona tanto si el arranque entrega datos como si no)

1. **Detectar** (§3). 404 → DLNA. Sin respuesta → §7.
2. **Conectar al canal** como cliente (`ws://…:8001`, si falla o `unauthorized` → `wss://…:8002`). Mantener la
   conexión abierta mientras dure la sesión de envío (es la vía de "cambiar de canal").
3. **Si `running:true` y `visible:true`** → enviar `cast.play` con un `id` nuevo. Esperar `cast.ack` (≤ 3 s).
4. **Si no está en primer plano** (no se ejecuta, o `visible:false`) →
   `POST http://<ip-tv>:8001/api/v2/applications/IptvTyzen0.IptvTyzen` con `Content-Type: application/json` y el
   payload JSON como cuerpo (vía A ⚠️). La app arranca (o pasa al frente) y:
   - si la TV le entrega el cuerpo, la app reproduce y publica `cast.ack` con `via:"launch"`/`"appcontrol"`;
   - en cualquier caso, al conectarse al canal publica `cast.ready`.
   El móvil espera `cast.ack` con su `id` hasta 3 s después de recibir `cast.ready` (máx. 20 s desde el POST); si no
   llega, envía `cast.play` **con el mismo `id`** (si ya se reprodujo por la otra vía, se ignora por duplicado).
   Si el canal no conecta en absoluto, el POST con cuerpo es la única vía (sin acuses: comprobar `running:true`).
5. **Cambiar de canal** con la app abierta: `cast.play` con un `id` nuevo (sustituye al actual; Atrás en el mando
   vuelve a la lista de la app).
6. Mostrar al usuario: `cast.status playing` → "Reproduciendo en el televisor"; `error` o `ack ok:false` → el
   `message`/código.

Orden de mecanismos de arranque si la verificación demuestra que A no sirve (el flujo del §5 ya cubre el caso):
**A** REST POST con cuerpo → **B** `ms.application.start` por el canal (`{"method":"ms.application.start","id":1,"params":{"id":"IptvTyzen0.IptvTyzen","args":<payload>}}`) →
**C** `ed.apps.launch` `DEEP_LINK` con `metaTag = base64url(payload)` por `samsung.remote.control` (requiere token §6) →
**F** POST sin cuerpo + `cast.play` (es el fallback del paso 4).

## 6. Emparejamiento / avisos en la TV

| Vía | ¿Aviso en la TV? |
|---|---|
| `GET /api/v2/applications/<id>` | No (✅ verificado) |
| `POST /api/v2/applications/<id>` (arrancar) | ⚠️ Se espera que no (API REST sin token en 8001); pendiente de verificar en esta QN95A 2021 |
| Canal `dev.lluissunol.openiptv.cast` en 8001/8002 | ⚠️ Desconocido en 2021: puede mostrar "¿Permitir el dispositivo?" la **primera vez** por móvil. Si aparece: aceptar una vez (queda en Ajustes › General › Administrador de dispositivos externos › Administrador de conexión de dispositivos › Lista de dispositivos). Recomendado dejar "Notificación de acceso" en "Solo la primera vez". |
| `samsung.remote.control` (vía C/D, teclas) | Sí, la primera vez (aviso en pantalla); después basta el `token` que devuelve `ms.channel.connect`. |

Con el usuario dormido no se puede aceptar ningún aviso: por eso el flujo recomendado evita `samsung.remote.control`.

## 7. TV apagada (opcional)

La TV en reposo no responde. Si en la TV está activado *Ajustes › General › Red › Configuración experta ›
Encender con móvil*, un paquete mágico Wake-on-LAN a la MAC (`device.wifiMac` de `GET /api/v2/`, guardarla mientras
la TV está encendida) la enciende; esperar a que `GET /api/v2/` responda (~5–15 s) y seguir con el §5. ⚠️ No probado.

## 8. Verificación en la TV real

Con la TV encendida y la app desplegada con el receptor (`node tools/deploy.mjs`):

```bash
node tools/verify-cast-receiver.mjs            # todas las vías; pregunta "¿ves X en la tele?" si el canal no da acuses
node tools/verify-cast-receiver.mjs --only A,F,H --no-ask
```

Imprime y guarda en `docs/qa/cast-verify-<fecha>.md` una tabla por mecanismo (arranca / payload entregado / vía /
reproducción) y la **RECOMENDACIÓN** final. Usa un stream HLS público (Mux, de `my-iptv-player/samples/demo.m3u`),
con audio: bajar el volumen de la TV antes. Al terminar cierra la app (`--keep` para dejarla abierta).

| Punto | Estado |
|---|---|
| Detección GET | ✅ verificado (antes de esta tarea) |
| Arranque REST POST (A) | ⚠️ pendiente `verify-cast-receiver` |
| Cuerpo del POST entregado a la app (A) | ⚠️ pendiente |
| Canal desde el móvil (8001/8002) sin aviso | ⚠️ pendiente |
| La app se conecta a su canal local (`ws://127.0.0.1:8001`) | ⚠️ pendiente — si falla, alternativa: cargar en la app la librería TV de Samsung Multiscreen (`msf.js`) y usar `msf.local()` |
| `appcontrol` en caliente (relanzamiento) | ⚠️ pendiente (en escritorio: e2e CAST-02 ✅) |
| Recepción, reproducción, Atrás, errores, sin URL en logs | ✅ escritorio: `tests/unit/cast.test.js`, `tests/e2e/cast.e2e.mjs` (CAST-01…05) |

## 9. Si ninguna vía funciona sin intervención

Si el canal exige aceptar un aviso, es un paso **único por móvil** (aceptarlo una vez con el mando, §6). Si además el
POST no arranca la app sin token, la mejor vía es `samsung.remote.control` con token: emparejar **una sola vez**
(`node tools/tv-remote.mjs --pair` desde el PC, o el móvil con su propio nombre) aceptando el aviso en la TV; el móvil
guarda el token y usa `ed.apps.launch` DEEP_LINK (vía C) + canal para cambiar de canal.
