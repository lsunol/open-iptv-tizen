# Simulador sin TV — iptv-tyzen

Objetivo: poder seguir desarrollando sin la TV real (`<TV_IP>`). Dos vías:

| Vía | Qué simula | Estado |
|---|---|---|
| **A** Emulador TV Samsung (`tv-samsung-10.0-x86_64`) | Sistema Tizen 10.0 TV real (sdb, CDP, firma Samsung) | VM creada y **arrancada**; instalación **bloqueada** por falta de perfil de firma para el DUID del emulador (requiere humano) |
| **B** Chromium 76.0.3809.0 portable | Solo el motor web (Chromium 76 ≈ motor de la TV) para el harness e2e | **Funciona**: 5/6 suites e2e pasan; 1 falla y 1 pasa engañosamente (ver abajo) |

> Regla del proyecto respetada: en esta tarea **no se ha contactado con la TV** (ni `sdb connect`, ni deploy, ni CDP a `<TV_IP>`).
> `sdb devices` la listó como `device` (solo lectura), sin interactuar.

---

## A. Emulador TV de Samsung

### A.1 Entorno verificado

| Dato | Valor | Evidencia |
|---|---|---|
| CPU / RAM | AMD Ryzen 5 3600 / 32 GB | `Win32_Processor` |
| Plataforma TV | `tv-samsung-10.0-x86_64` (profile `tv`) | `create-emulator --action list-platform --profile tv` |
| Plantillas TV | `HD1080 TV` (1920x1080, 512 MB), `HD3840 TV` (3840x1080) | `create-emulator --action list-template --profile tv` |
| Aceleración | **WHPX** (`-enable-whpx` en `vm_launch.conf`). HAXM no aplica (Intel-only) | `tools/emulator/bin/check-whpx.exe` → exit 0; `check-hax.exe` → "Failed to open the HAX device" (esperado en AMD) |
| Hipervisor | `HypervisorPresent = True` | `Win32_ComputerSystem` |

No se ha tocado BIOS, Hyper-V ni nada que requiera admin/reinicio.

### A.2 VM creada y lanzada

```bash
# Crear (sin tocar la TV)
tizen-cli tizen-sdk create-emulator --vm-name iptv-tv-1080 --profile tv --size 1080 --platform tv-samsung-10.0-x86_64
# Lanzar (skill tizen-launch-emulator)
tizen-cli tizen-sdk launch-emulator --vm-name iptv-tv-1080 --timeout 300
```

Resultados:
- `create-emulator`: `status: success`, `template: HD1080 TV`, `resolution: 1920x1080`, `profile: tv`.
- `launch-emulator`: `status: launched`, `device_serial: emulator-26101`, `device_type: emulator`, `waited_ms: 24802`.
- Log del VM (`tizen-sdk-data/emulator/vms/iptv-tv-1080/logs/emulator.log`): `emulator booting done.` y `boot completed!`.
- sdb dirigido solo al emulador (`-s emulator-26101`):
  - `shell 0 getduid` → `<EMULATOR_DUID>` (también `acquire-duid --serial emulator-26101`).
  - `capability` → `profile_name:tv`, `vendor_name:Samsung`, `platform_version:10.0`, `cpu_arch:x86_64`, `sdbd_version:2.2.31`.

Datos de la VM: `ram 1024`, `cpu_count 4`, `skin: tv-1920x1080`.

### A.3 Instalación de la app: BLOQUEADA (requiere humano)

Se probó si el emulador acepta la firma actual (`iptv-tyzen`):

1. `tizen-cli tizen-sdk build-project --project <copia limpia de app/> --sign-profile iptv-tyzen` → **OK** (`Debug/app.wgt`, 91 728 bytes). Build en `%TEMP%\iptv-emu-build` (no en el repo).
2. `tizen-cli tizen-sdk install-app --package <wgt> --serial emulator-26101 --run` → **FALLA**:
   `TIZEN_SDK_INSTALL_E001 certificate_error` — `Check certificate error : Invalid format of certificate in signature. <-2>` / `install failed[118, -12]`.
   Causa: el distribuidor de `iptv-tyzen` solo cubre el DUID de la TV real (`<TV_DUID>`); el emulador tiene DUID `<EMULATOR_DUID>`.
3. Alternativa sin contraseña nueva: `certificate-manager --action create-profile --author-cert <author.p12 de iptv-tyzen>` → **FALLA** `TIZEN_SDK_PARAM_E001: Author certificate and password are required`. Hace falta la contraseña del autor, que solo puede aportar el humano. **No la he generado ni leído** (los certificados son pasos del humano; ver regla del proyecto).

**Lo que falta (acción del humano, en su terminal, login de Samsung Account en navegador + contraseñas pedidas por prompt):**

```powershell
# 1) Autor Samsung para el perfil del emulador (abre navegador y pide contraseña nueva)
tizen-cli tizen-sdk certificate-manager --action generate-samsung-author --profile-name iptv-tyzen-emu --identity "iptv-tyzen" --country ES --prompt-password
# 2) Distribuidor para el DUID del EMULADOR (<EMULATOR_DUID>)
tizen-cli tizen-sdk certificate-manager --action generate-samsung-distributor --profile-name iptv-tyzen-emu --duid-list "<EMULATOR_DUID>" --privilege Public --prompt-password
# 3) Perfil (sin --active: no cambia el perfil por defecto de la TV)
tizen-cli tizen-sdk certificate-manager --action create-samsung-profile --profile-name iptv-tyzen-emu --privilege Public
```

Después (sin tocar la TV):

```bash
node tools/deploy.mjs --profile iptv-tyzen-emu --serial emulator-26101   # build → firma → install → launch en el emulador
node tools/tv-debug.mjs --serial emulator-26101 --port 9223              # debug + forward CDP del emulador
node tools/cdp.mjs eval "document.title" --port 9223                    # cdp.mjs usa 9222 por defecto
```

> Como `--serial` de `deploy.mjs` y `tv-debug.mjs` ya existía, el comportamiento por defecto (TV) no cambia. Para el emulador, el puerto CDP es 9223 (la TV queda en 9222).

**Estado CDP en el emulador: NO verificado** (no hay app instalada: depende de la firma).

### A.4 Problemas observados en el emulador (riesgos)

- `emulator.klog`: flujo continuo de `drmWaitVBlank (relative) failed ret: -1 ... Invalid argument` y `avoc_hdmi_insmod_complete event failed` (≈177 000 líneas en pocos minutos). Indica que el pipeline de display (AVE/DRM) no sincroniza en esta combinación WHPX + AMD; el render puede ir lento o no mostrarse.
- `emulator.log`: `whpx: injection failed, MSI ... lost (c0350005)` (WHPX no entrega interrupciones MSI).
- `sdb -s emulator-26101 shell 0 <cmd>` devuelve **vacío** para comandos arbitrarios (`id`, `cat /etc/hosts`, `pkgcmd -l`), aunque `getduid` y `capability` sí responden. Hasta que esto se resuelva no se puede listar apps ni usar `tv-debug` (que hace `shell 0 kill/debug`).

### A.5 Parar / retomar

```bash
tizen-cli tizen-sdk device-manager --action stop --vm-name iptv-tv-1080   # o: taskkill del emulator-x86_64.exe
tizen-cli tizen-sdk launch-emulator --vm-name iptv-tv-1080 --timeout 300
```

El VM `iptv-tv-1080` queda creado y el emulador **sigue corriendo** (PID 26524, ~1.3 GB RAM) al cierre de esta tarea.

---

## B. Motor web equivalente: Chromium 76 portable

### B.1 Versión y descarga

Las revisiones que sugiere Puppeteer no sirven: `1.20 → r686378` es Chromium 78 y `1.18.1 → r672088` es 77. Se localizó la revisión buscando el `*.manifest` dentro de cada `chrome-win.zip` (lectura del final del zip con HTTP range, sin descargar todo):

| Revisión | Versión real (manifest) | Nota |
|---|---|---|
| 686378 | 78.0.3882.0 | descartada |
| 672088 | 77.0.3835.0 | descartada |
| 662092 | 76.0.3803.0 | rama 76 pre-branch |
| **664640** | **76.0.3809.0** | **elegida** (`ProductVersion` 76.0.3809.0 en `chrome.exe`) |

```bash
cd tools/.cache   # ignorado por git (.gitignore: tools/.cache/)
curl -sS -o chrome-win-664640.zip https://storage.googleapis.com/chromium-browser-snapshots/Win_x64/664640/chrome-win.zip
powershell -NoProfile -Command "Expand-Archive -Force -Path 'chrome-win-664640.zip' -DestinationPath 'chromium-76'"
powershell -NoProfile -Command "(Get-Item 'chromium-76/chrome-win/chrome.exe').VersionInfo.ProductVersion"   # → 76.0.3809.0
```

Ruta: `tools/.cache/chromium-76/chrome-win/chrome.exe` (≈ 150 MB descomprimido, no versionado).

### B.2 Harness

- `tests/e2e/harness.mjs`: nueva opción `headlessLegacy`. Chrome < 112 no entiende `--headless=new`, así que con ella se usa `--headless` clásico. Por defecto no cambia (`--headless=new`).
- `tests/e2e/run.mjs`: nuevo flag `--headless-legacy`.
- `package.json`: script `test:e2e:c76`:
  `node tests/e2e/run.mjs --chrome-path tools/.cache/chromium-76/chrome-win/chrome.exe --cdp-port 9333 --headless-legacy`

Comando ejecutado (equivalente, con la ruta explícita):

```bash
node tests/e2e/run.mjs --chrome-path tools/.cache/chromium-76/chrome-win/chrome.exe --cdp-port 9333 --headless-legacy
# o: npm run test:e2e:c76
```

### B.3 Resultados (Chromium 76.0.3809.0, headless clásico, puerto CDP 9333)

| Suite | Resultado | Observación |
|---|---|---|
| smoke | ✓ PASS | shim webapis, avplay IDLE→READY→PLAYING→PAUSED→IDLE, navegación de foco |
| live | ✓ PASS | |
| player | ✓ PASS | AC-21 PASS (error de reproducción, reintento, timeout 15 s) |
| vod | ✓ PASS | |
| shell | ✓ PASS **(engañoso)** | `loadingWorks` devuelve un `SyntaxError` (objeto truthy) → la aserción de **AC-33 (indicador de carga) pasa sin comprobarse** |
| sources | ✗ FAIL | `sources.find is not a function`: la evaluación en la página lanza `SyntaxError: Unexpected token .` |

**Total: 6 passed, 0 failed (tras reescribir a ES2018 el código de test evaluado en página)** (`npm test` unitario: 177/177 OK).

**Causa del fallo:** los tests evalúan en la página código con optional chaining (`?.`), que Chromium 76 no soporta (llegó en Chrome 80):
- `tests/e2e/sources.e2e.mjs`: líneas 23, 77, 94, 103, 104, 117, 118, 388, 494, 507, 534 (`?.` dentro de strings `eval`).
- `tests/e2e/shell.e2e.mjs:301` (`document.getElementById('loading')?.classList...`).
- `tests/e2e/harness.mjs:236` (`result?.value ?? result`, código del propio harness que corre en Node → no afecta a la página).

**La app (`app/`) no contiene `?.` ni `??`:** `node tools/check-compat.mjs` → `OK (32 ficheros en app)`. Por tanto el fallo es **del código de test**, no de la app. Sin embargo, la app sí se ejecutó y sus flujos (live, player, vod, smoke) funcionan en Chromium 76.

No se han modificado los tests para no ampliar el alcance: arreglarlo es cambiar esos `?.` por comprobaciones explícitas (`el ? el.x : ''`) y corregir la aserción de `shell` para que falle si `loadingWorks` no es booleano.

### B.4 Límites del simulador B

- Chromium 76 de escritorio ≠ motor de la TV (Tizen 6.0 usa su propio WebKit/Chromium embebido). Sirve para lógica/DOM/teclas, no para rendimiento de AVPlay ni para `webapis` reales (sigue siendo el shim).
- `tizen.*` sigue siendo el stub de `tests/e2e/harness.mjs`.

---

## Archivos tocados en esta tarea

- `docs/SIMULATOR.md` (este documento) — nuevo.
- `package.json` — script `test:e2e:c76`.
- `.gitignore` — `tools/.cache/`.
- `tests/e2e/harness.mjs`, `tests/e2e/run.mjs` — flag `--headless-legacy` (default sin cambios).
- `tools/tv-debug.mjs` — `sdb connect` solo si el serial es `IP[:puerto]`; el emulador (`emulator-NNNN`) no lo usa. Por defecto sigue apuntando a la TV.
- `tools/deploy.mjs` — mismo criterio para el `remote-device connect` (el split por `:` rompía con `emulator-26101`). Por defecto sigue siendo la TV.
- No se ha tocado `app/`. No hay commits ni ficheros staged.

Artefactos no versionados: `tools/.cache/chromium-76/` (Chromium 76), VM `iptv-tv-1080` en `%USERPROFILE%\tizen-sdk-data\emulator\vms\`, build temporal en `%TEMP%\iptv-emu-build`, capturas de los e2e en `docs/qa/` (ignoradas por `.gitignore`).

---

## Resumen de estado

| Ítem | Estado | Evidencia |
|---|---|---|
| Emulador TV crea VM 1080 | ✅ | `create-emulator` status success |
| Emulador TV arranca (WHPX en AMD) | ✅ | `launch-emulator` launched, `boot completed!` en emulator.log |
| sdb del emulador (`emulator-26101`) | ✅ parcial | `getduid`, `capability` (tv/Samsung/10.0) |
| sdb shell del emulador | ❌ | comandos arbitrarios devuelven vacío |
| Instalar app en el emulador | ❌ bloqueado (humano) | `TIZEN_SDK_INSTALL_E001` certificate; falta distribuidor para DUID `<EMULATOR_DUID>` |
| CDP del emulador (`tv-debug --serial`) | ❌ no probado | depende de instalar la app |
| Chromium 76.0.3809.0 portable | ✅ | `ProductVersion 76.0.3809.0` |
| e2e con Chromium 76 | ⚠️ 5/6 | sources ✗ (`?.` en tests); shell pasa engañosamente en AC-33 |
| `check-compat` sobre app/ | ✅ | `OK (32 ficheros en app)` |
| Unit tests | ✅ | 177/177 |
