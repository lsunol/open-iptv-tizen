# iptv-tyzen — instrucciones del proyecto para agentes

App IPTV sencilla (web app Tizen, `.wgt`) para Samsung TV (Open IPTV). No es un producto
production-ready: el objetivo es que **funcione en la tele** y que cada funcionalidad esté
**probada**.

## Entorno

Los datos concretos de cada máquina **no están en el repo**: viven en `.env.local` (ignorado por git; plantilla
en `.env.local.example`) o en variables de entorno, y los scripts los leen con `tools/lib/env.mjs`
(variable de entorno > `.env.local`, con error claro si falta algo).

| Dato | Dónde |
|---|---|
| TV de pruebas | Samsung QN95A (2021), Tizen 6.0, 3840x2160 (la web app renderiza a 1920x1080) |
| IP de la TV, puerto sdb | `TV_IP`, `TV_SDB_PORT` (por defecto `26101`); API remote-control en `8001` (ws) / `8002` (wss) |
| DUID (certificado, `sdb shell 0 getduid`) | `TV_DUID` (el `uuid` de la API 8001 NO sirve para el certificado) |
| Developer mode | ON; developer IP = `DEV_PC_IP` (IP de este PC) |
| Host | Windows 11, Git Bash + PowerShell, Node 22, JDK 17 |
| Tizen tooling | `tizen-sdk` / `tizen-cli tizen-sdk <cmd>` (Samsung tizen-agent-skills, standalone). Tizen SDK por defecto en `%USERPROFILE%\tizen-sdk` |

Nunca escribas IPs, DUID, UDN, números de serie ni credenciales reales en el repo, docs, tests ni logs
(`node tools/check-secrets.mjs`). En tests usa IPs de documentación (`192.0.2.x`, `198.51.100.x`).

## Skills de Tizen: solo a nivel de proyecto

Las 21 skills `tizen-*` (de Samsung tizen-agent-skills) viven en `.agents/skills/` de este repo en
local, pero **no se versionan** (`.agents/` y `.claude/skills/` están en `.gitignore`; la licencia de
esas skills no está verificada). Las leen pi, opencode y Copilot. **Nunca** se instalan en `~/.agents/skills`, `~/.claude/skills`, `~/.pi/agent/skills`
ni `~/.copilot/skills`: se cargarían en todos los agentes de todos los proyectos.

Claude Code solo lee `.claude/skills/`, así que ahí hay junctions locales hacia
`.agents/skills/<nombre>`. Están en `.gitignore` (git las duplicaría como carpetas), por lo que
**en un clon nuevo no existen** (ni `.agents/skills/`: se obtienen instalando Samsung tizen-agent-skills en el proyecto). Para recrearlas (PowerShell, desde la raíz del repo, sin admin):

```powershell
Get-ChildItem .agents\skills -Directory | ForEach-Object {
  New-Item -ItemType Junction -Path ".claude\skills\$($_.Name)" -Target $_.FullName }
```

El CLI (`~/.local/bin/tizen-*` → `~/.agents/vendor/tizen-agent-skills`) sí es de usuario: es un
ejecutable, no se carga en el contexto. Si al reinstalar/actualizar tizen-agent-skills su setup
vuelve a enlazar skills a nivel de usuario, muévelas aquí y borra esos enlaces.

## Stack y reglas de código

- HTML + CSS + JavaScript **sin framework ni bundler obligatorio**. Código compatible con el motor
  web de Tizen 6.0 (Chromium ~76): nada de `?.`/`??` sin transpilar si no está verificado,
  ni APIs web recientes. ES2018 como techo seguro.
- Navegación 100 % con mando (D-pad, OK, Back = keyCode 10009, teclas multimedia registradas con
  `tizen.tvinputdevice.registerKey`). Todo elemento interactivo debe ser enfocable y tener foco visible.
- Reproducción con `webapis.avplay` en la TV; detrás de una interfaz `player` con implementación
  mock / `<video>` para el navegador de escritorio.
- Fuentes de listas: M3U/M3U8 por URL y Xtream Codes (`player_api.php`). Credenciales solo en
  `localStorage` de la TV; nunca en el repo, ni en logs, ni en fixtures.
- Estructura: `app/` (código de la web app: `config.xml`, `index.html`, `js/`, `css/`),
  `tests/` (unit con `node --test`, e2e de navegador, fixtures), `tools/` (scripts Node/PowerShell
  de build/deploy/control de la TV), `docs/` (SPEC, PLAN, informes de QA).
- Scripts de apoyo: Node o PowerShell sin dependencias externas salvo que el PLAN lo justifique.

## Flujo de trabajo de los agentes (pi: `.pi/agents/`)

1. `iptv-architect` → `docs/SPEC.md` (funcionalidades + criterios de aceptación con ID `AC-xx`) y `docs/PLAN.md`.
2. `tizen-env` → toolchain: SDK + extensión TV, certificado Samsung, perfil de firma, `sdb connect`,
   y `tools/deploy` (build → firma → install → launch).
3. `iptv-dev` → implementa una tarea del PLAN cada vez, con tests unitarios.
4. `iptv-tester` → tests unitarios + e2e en Chrome de escritorio (1920x1080, flechas = mando, mock de avplay).
5. `tv-qa` → despliega en la TV real y verifica los `AC-xx` en el dispositivo (CDP/Web Inspector, teclas por WebSocket, capturas).
6. `iptv-reviewer` → revisión de código contra SPEC y compatibilidad Tizen.

Cada verificación deja evidencia en `docs/qa/` (comando ejecutado, salida, captura si la hay) y
marca el `AC-xx` como PASS/FAIL. Nada se da por hecho sin evidencia.

## Acciones que requieren al usuario

- Login con cuenta Samsung (navegador) para emitir el certificado Samsung author/distributor.
- Contraseñas de certificados: nunca en chat ni en argumentos; usar el flujo de password-file de la
  skill `tizen-certificate-manager`.
- Aceptar en la TV el emparejamiento del control remoto (WebSocket 8002) la primera vez.
- URLs/credenciales reales de listas IPTV: las introduce el usuario en la app o en un fichero local
  ignorado por git (`.env.local`).
