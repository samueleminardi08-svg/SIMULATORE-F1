# Piano di Bonifica Totale & Upgrade Simulatore — GIOCO F1

## Goal Description

Questo piano risolve integralmente **tutti i bug critici di stabilità, input, performance, grafica, piste e gameplay** emersi dall'analisi forense completa del progetto, trasformando il simulatore in un'esperienza fluida (**60 FPS stabili**), reattiva, visivamente vicina a **LibreCorsa** e priva di freeze o regressioni su tutte le **24 piste del Calendario F1 2026**.

### Obiettivi confermati con l'utente
1. **Stabilità 100% (Zero Freeze, Zero Tasti Morti)**: eliminare il crash `ReferenceError: getLowerGraphicsQuality` che uccide il `GameLoop`, blindare `GameLoop` e `LoadingScreenManager`, risolvere tutti i bug di focus/cattura tasti/HUD/Tweakpane/W+S e gestire `webglcontextlost`.
2. **Pipeline WebGL2 Snella stile LibreCorsa (60 FPS) + 4 Preset Grafici Reali**: rimuovere il backend WebGPU rotto, le nuvole volumetriche Takram (500 step/pixel + bug 4× riallocazioni GPU/frame) e il downgrade automatico silenzioso; calibrare cielo, luci fisiche e GT7 Tone Mapping; rendere `Bassa`, `Media`, `Alta` e `Ultra` **visibilmente e misurabilmente diversi** (anche in Garage/Anteprima) con bypass reale dei passaggi GPU disattivati e `renderScale` effettivo.
3. **Asfalto Fotorealistico Multi-Scala**: grana micro+macro world-space senza tiling visibile anche a 30–80 m e a 300 km/h, gommatura e staccate ad alta definizione con Fresnel sheen visibile anche sull'asciutto, bordi polverosi, e pozzanghere riflettenti con scie e strisce fari sul bagnato.
4. **Rimozione Totale Erba 3D**: eliminare tutti e 3 i sistemi di fili/ciuffi d'erba (`TracksideGrass3D`, `WebGpuGrassBlades`, `grass_medium_01`), mantenendo terreno erboso PBR pulito con alberi, barriere, cordoli e tribune.
5. **Yas Marina Pit Lane & Tunnel Sotterraneo Reale 1:1 (+ Fix Monaco)**: eliminare il teletrasporto alla partenza e ricostruire il vero tunnel d'uscita box di Yas Marina su spline 3D indipendente (rampa in discesa dopo linea 80 km/h -> tunnel sotterraneo in cemento con curva ~90° a sinistra sotto la zona di Curva 1 -> risalita e immissione sul lato sinistro *dopo* Curva 1 verso Curva 2) con query superficie multi-livello 3D (`car.y`). Sistemare inoltre la pit lane di **Monaco** (spostata di 893 m a Piazza del Casinò) e le griglie di partenza di Montreal/Miami/Mexico.
6. **Ripristino Settore 2, Quote Altimetriche, Record & Gameplay**: ripristinare `sectorSplits` e le quote `Y` sfalsate su 23 piste su 24, correggere `scripts/apply-openf1-elevation.mjs`, pulire automaticamente i soli record S2 corrotti in `localStorage`, e risolvere i bug di cronometraggio, out-lap qualifiche, deadlock coda box, classifica Prove Libere e bug `+1 giro` in `RaceManager`.

---

## User Review Required

> [!IMPORTANT]
> **Rimozione dipendenze/moduli pesanti e rotti**: per garantire 60 FPS stabili, zero errori di build e zero codice morto, il piano rimuove i moduli WebGPU sperimentali non funzionanti (`src/rendering/webgpu/*`), le nuvole volumetriche Takram (`@takram/three-atmosphere`, `@takram/three-clouds`, `@takram/three-geospatial` e `PhysicalSkyManager.js`) e i 3 sistemi di erba 3D (`TracksideGrass3D.js`, `WebGpuGrassBlades.js`, `grass_medium_01`). Il cielo diurno sarà gestito da una cupola atmosferica + HDRI 2K ultra-nitida e leggera, calibrata con il Tone Mapping GT7.

> [!WARNING]
> **Pulizia mirata dei record S2 corrotti (`localStorage`)**: all'avvio, `TrackRecordsStorage` eseguirà una migrazione one-shot (`f1_game_track_records_s2_fix_v1`) che elimina **esclusivamente** le voci `bestSectors[1]` (Settore 2) palesemente corrotte dal bug precedente (`sectorSplits[1] === 0`) sulle 23 piste interessate, preservando intatti i migliori giri assoluti (`qualifyingBestLap`, `raceBestLap`, `practiceBestLap`, `dryBestLap`, `wetBestLap`), S1, S3 e tutta la Carriera.

---

## Architettura Target (Rendering & Loop)

```mermaid
flowchart TD
    A["GameLoop (RAF-first + try/catch)"] --> B["InputManager (blur/visibility/contextmenu/modifier safe)"]
    B --> C["WorldState (60 Hz fisso)"]
    C --> D["TrackSurface + PitLaneGeometry 3D Multi-Livello (Y-aware)"]
    C --> E["TimingSystem (3 Settori validati + Out-Lap Quali)"]
    A --> F["SceneManager WebGL2 (Zero WebGPU / Zero Takram / Zero Grass 3D)"]
    F --> G{"Preset Grafico (Bassa / Media / Alta / Ultra)"}
    G -->|Bassa| H["RenderScale 0.78x, Ombre 1024 1-dir, No AO/Bloom/SMAA -> Direct Render"]
    G -->|Media| I["RenderScale 1.00x, Ombre 1024 2-CSM PCF, No AO, Bloom+SMAA-LOW"]
    G -->|Alta| J["RenderScale 1.00x, Ombre 2048 2-CSM PCF, SAO 8-tap, Bloom+SMAA-MEDIUM"]
    G -->|Ultra| K["RenderScale 1.25x, Ombre 2048 2-CSM Soft, SAO 12-tap, Bloom+SMAA-HIGH+WetProbe"]
```

---

## Proposed Changes

### 1. Stabilità Core, Zero Freeze e Affidabilità Input

#### [MODIFY] [GameLoop.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/core/GameLoop.js)
- Spostare `this._rafId = requestAnimationFrame(frame);` **prima** dell'esecuzione dei callback di step/render (o in un `finally`) alle righe `30-52` e avvolgere `onSimulationStep(FIXED_DT)` (riga `44`) e `onRender(alpha)` (riga `49`) in `try/catch` con throttle sul logging degli errori: un'eventuale eccezione su un singolo frame non congelerà mai più l'intero gioco né disabiliterà i comandi.

#### [MODIFY] [InputManager.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/input/InputManager.js)
- Eseguire sempre `this._pressedCodes.delete(code)` su `keyup` (`!isPressed`) **prima** del controllo `INPUT`/`SELECT`/`TEXTAREA` (righe `114-117`), così un cambio di focus mentre si accelera/sterza non lascia mai un tasto incastrato in `_pressedCodes`.
- Ignorare i `keydown` quando `event.ctrlKey || event.altKey || event.metaKey` (scorciatoie OS/browser non incastrano tasti in `_pressedCodes`).
- Aggiungere listener `visibilitychange` (`document.hidden -> this.reset()`) e `contextmenu` (`() => this.reset()`), ripuliti correttamente in `dispose()` (righe `47-51`, `281-287`).
- Bloccare `Enter`/`Space` con `event.preventDefault()` quando un tasto di gioco è attivo o fuori dai campi form (righe `119-124`), evitando click involontari su bottoni HUD.

#### [MODIFY] [VirtualInputFilter.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/input/VirtualInputFilter.js)
- Risolvere il bug `forward && backward` (righe `61-82`): quando entrambi i tasti sono premuti contemporaneamente durante le transizioni rapide W↔S su tastiera, il **freno prevale** (`brakeInput` sale normalmente, `throttleInput = 0`), evitando l'azzeramento simultaneo di gas e freno (coasting morto).

#### [MODIFY] [LoadingScreenManager.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/ui/LoadingScreenManager.js)
- Avvolgere l'intero corpo di `runTransition()` (righe `258-343`) in `try { ... } catch (err) { console.error(...); } finally { ... }` garantendo che `this.isLoading = false` e la rimozione di `is-visible` avvengano sempre, anche in caso di errore di rete/asset/shader.
- Rimuovere il preload dei ciuffi d'erba `grass_medium_01` (righe `201`, `212`, `219`).

#### [MODIFY] [MenuManager.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/ui/MenuManager.js)
- In `_syncUI()` (riga `2831`), chiamare `this._notifyShowroom()` **solo quando `this.isOpen === true`** (eliminando le chiamate mid-race a `sceneManager.setGarageMode(false)` quando si preme `H`, si aprono le Impostazioni in Pausa o cambia un parametro).
- In `close()` (righe `3075-3115`), chiamare `this._cancelKeybindCapture()` e `document.activeElement?.blur?.()`, evitando che un `<select>` o `<input>` del menu resti a fuoco dopo la chiusura.
- Chiamare `this._cancelKeybindCapture()` anche in `setActiveTab()` (riga `739`) e all'apertura del profilo (`profileTriggerBtn`, riga `972`).
- Aggiungere un debounce (~180 ms) alla chiamata `onTrackChange` durante la navigazione nel carosello Track Select (`_handleTrackSelection` riga `636`, `_cycleTrack` riga `883`, `ArrowLeft`/`ArrowRight` righe `1085-1108`), così non si accodano ricostruzioni sincrone 3D bloccando la UI.
- Aggiornare i 4 bottoni Qualità Grafica e relative descrizioni in modo coerente con i nuovi 4 preset WebGL2 reali (`Bassa`, `Media`, `Alta`, `Ultra`), rimuovendo la nota fissa `"WebGPU attivo dalla Fase 6 — attualmente in modalità Alta WebGL2"` (righe `2781-2786`).
- In `openMenuHudBtn` (righe `1789-1797`), aggiungere `.blur()` al click.

#### [MODIFY] [ModalManager.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/ui/ModalManager.js)
- Quando l'ultima modale si chiude e si torna al gameplay (`!this.hasOpenModal()`, righe `145-153`), non ripristinare il focus su un bottone HUD o `<input>`/`<select>` di background (`entry.previousFocus`): fare `.blur()` se `entry.previousFocus` è un controllo HUD/form in pista, lasciando la tastiera 100% libera per la guida.

#### [MODIFY] [GraphicsDebugPane.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/rendering/GraphicsDebugPane.js)
- Rimuovere i controlli obsoleti legati a `tracksideGrass` (righe `57`, `88`, `117`, `179`) e `physicalSky`/`clouds`/`aerialPerspective`.
- Fare `.blur()` automatico sui controlli Tweakpane (`F8`) su `change`/`Escape` o al click sul canvas, e rendere `#game-canvas` cliccabile per riprendere subito il focus di guida.

#### [MODIFY] [main.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/main.js)
- Aggiungere `.blur?.()` sui click di `hudSkipStageBtn`, `hudSkipQualiBtn`, `hudExitPitBtn`, `hudQuickPitReturnBtn` (righe `820-846`).
- Aggiungere `.catch(...)` alle chiamate `loadingScreen.runTransition(...)` (righe `188-217`, `448-467`).
- Eliminare il callback `onGraphicsQualityAutoFallback` (righe `116-128`, non più necessario rimuovendo il downgrade automatico silenzioso).
- In `onResume` (riga `759`), passare `{ trackSurface: worldState.trackSurface }` a `sceneManager.setTrack(activeTrack, ...)` (e solo se il tracciato corrente di `sceneManager` differisce da `activeTrack.id`), evitando ricostruzioni duplicate.
- In Multiplayer Host (righe `464-466`, `944-947`, `980`), evitare che il countdown della gara parta mentre `pit-compound-select-modal` blocca l'input dell'host.

---

### 2. Motore Grafico WebGL2 stile LibreCorsa (60 FPS), 4 Preset Reali & Rimozione Takram/WebGPU/Erba 3D

#### [DELETE] Moduli rotti, inutili o troppo pesanti
- `src/rendering/TracksideGrass3D.js` (fili d'erba procedurali WebGL2 — fino a 576.000 triangoli + update CPU per-frame)
- `src/rendering/webgpu/WebGpuGrassBlades.js` (fili d'erba WebGPU — fino a 18.000 ciuffi allocati inutilmente)
- `src/rendering/webgpu/WebGpuOffroadMap.js` (non usato su WebGL2)
- `src/rendering/webgpu/WebGpuRendererAdapter.js` (WebGPU incompatibile con scena GLSL + bug import `../GT7ToneMapping.js`)
- `src/rendering/PhysicalSkyManager.js` (nuvole volumetriche Takram 500-step + bug 4× riallocazioni GPU/frame su `medium`)

#### [MODIFY] [package.json](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/package.json), [vite.config.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/vite.config.js), [index.html](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/index.html)
- Rimuovere `@takram/three-atmosphere`, `@takram/three-clouds`, `@takram/three-geospatial` da `package.json` e i chunk `takram-sky` / `three-webgpu` da `vite.config.js` (alleggerendo drasticamente bundle e startup).
- Aggiornare l'importmap in `index.html` (righe `15-25`) da `three@0.170.0` a `three@0.187.0` per piena coerenza con `package.json`.
- Rinominare la label del 4° bottone in `index.html` (riga `1504`) da `Ultra (WebGPU)` a `Ultra`.

#### [MODIFY] [GraphicsQualityConfig.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/rendering/GraphicsQualityConfig.js)
Riprogettare i 4 preset affinché producano una differenza **immediata, evidente e fluida** su qualsiasi monitor (anche a `devicePixelRatio = 1.0`):

| Parametro | `low` (Bassa) | `medium` (Media) | `high` (Alta) | `ultra` (Ultra) |
|---|---|---|---|---|
| **Render Scale** (`pixelRatioScale × cap`) | `0.78×` (cap `1.0`) | `1.00×` (cap `1.15`) | `1.00×` (cap `1.35`) | `1.25×` (cap `1.65`) |
| **Post-Processing Composer** | **OFF** (render diretto ultra-rapido + GT7 nativo) | ON (Bloom + SMAA LOW) | ON (SAO 8-tap + Bloom + SMAA MEDIUM) | ON (SAO 12-tap + Bloom + SMAA HIGH) |
| **Ombre Sole** | `DirectionalLight` 1024px (1 pass, raggio 55 m, solo auto+gantry) | `SunLight` 1024px (2 cascate, 140 m, PCF veloce) | `SunLight` 2048px (2 cascate, 220 m, PCF nitido) | `SunLight` 2048px (2 cascate, 320 m, Soft PCSS ottimizzato) |
| **Ombre Edifici / Tribune / Box / Yacht** | **OFF** | Solo Box & Tribune vicine | ON (selettivo) | ON (completo) |
| **Surface & Structure Detail** | OFF (texture base pulita) | Micro+Macro Asfalto ON | Tutto ON (Asfalto + Strutture + Cordoli) | Tutto ON + Massima distanza fade |
| **Wet Puddles / Reflection Probe** | Riflesso bagnato leggero (no cubemap) | Pozzanghere + Ripple (no probe) | Pozzanghere + Ripple + Probe 64px/4f | Pozzanghere + Ripple + Probe 128px/2f |
| **Densità Props / Alberi / Distanza Cull** | `0.45` (cull ravvicinato) | `0.75` | `1.0` | `1.0` (massima distanza visibilità) |
| **Luci Notturne (`nightQuality`)** | `low` | `medium` | `high` | `high` |

- Rimuovere/disattivare `AdaptiveQualityController` come downgrade automatico silenzioso (mantenendo eventualmente solo helper di telemetria FPS non distruttivi).

#### [MODIFY] [SoftSunShadow.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/rendering/SoftSunShadow.js)
- Su `low`, utilizzare ombre a singolo pass leggero (o frustum stretto 55 m attorno alla monoposto, senza 2° pass di cascata e senza PCSS) evitando di renderizzare la scena due volte in `4096×2048`.
- Su `high` usare PCF hardware veloce (`radius: 2.5`) per garantire **60 FPS granitici**; riservare il filtro PCSS morbido (ottimizzato a 4 blocker + 6 PCF = 10 tap invece di 24–48!) al solo preset `ultra`, escludendo il fogliame/alpha-tested dal PCSS costoso.

#### [MODIFY] [SceneManager.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/rendering/SceneManager.js)
- **Import & Cleanups**: rimuovere del tutto `PhysicalSkyManager`, `WebGpuOffroadMap`, `WebGpuGrassBlades`, `TracksideGrass3D` e il crash `_updateNightAutoFallback` / `getLowerGraphicsQuality` (riga `1160`).
- **Vero switch live della Qualità Grafica (anche in Garage e Track Preview)**:
  - In `setGraphicsQuality(qualityId)` (righe `1081-1129`):
    1. Applicare subito il nuovo `renderScale` via `this._applyRendererPixelRatio()` **E** chiamare subito `this._resizeNightComposer()` + `this.renderer.setSize(...)` così `EffectComposer`, `ScreenAoPass`, `BloomEffect`, `SMAAEffect` si ridimensionano istantaneamente.
    2. Ricostruire/aggiornare davvero la catena `EffectPass` quando cambiano gli effetti abilitati (`bloom`, `smaa`, `ao`), così quando un effetto è `OFF` (es. `Bassa` = render diretto senza composer, `Media` = senza `ScreenAoPass`, ecc.) **zero GPU pass inutili vengono eseguiti** (invece di azzerare solo `intensity`/`opacity` su `BloomEffect`/`SMAAEffect`).
    3. Applicare il preset anche in modalità Garage (`isGarageMode`) e Track Preview (`bloom`, `smaa`, `pixelRatio`, `shadows`, `propsQuality`), così cambiando qualità dalle Impostazioni del menu si vede subito il cambiamento in tempo reale dietro il popup.
    4. Propagare `setTrackPropsQuality(qualityId, vegDensity)` a **tutti** gli shadow caster (edifici, tribune, box, yacht) oltre agli alberi.
- **Disabilitare `antialias: true` ridondante** quando è attivo `EffectComposer` (evitando spreco VRAM MSAA backbuffer) e aggiungere listener `webglcontextlost` / `webglcontextrestored` su `this.canvas` con ripristino pulito.
- **Calibrazione Illuminazione & GT7 Tone Mapping stile LibreCorsa**:
  - In [SkyPresets.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/rendering/SkyPresets.js) e `SceneManager.js`, alzare coerentemente l'energia fisica di sole (`sunIntensity` ~2.6–3.4 diurno), cielo/hemisphere e `toneMappingExposure` (~1.05–1.18) per compensare `GT7_SDR_CORRECTION = 0.4` senza bruciare i bianchi: monoposto, cordoli e asfalto avranno finalmente **contrasto fotografico, ombre profonde e riflessi cristallini in stile LibreCorsa** (niente più grigio piatto/smorto né dominanti patinate).
  - Migliorare [DaySkyDome.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/rendering/DaySkyDome.js) con gradiente atmosferico Rayleigh/Mie realistico attorno al disco solare + HDRI nitido ad alto contrasto (costo GPU < 0.2 ms).

#### [MODIFY] [TrackProps3D.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/tracks/TrackProps3D.js) & [TrackWater3D.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/tracks/TrackWater3D.js) & [PitArchitecture3D.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/tracks/PitArchitecture3D.js)
- **Rimozione completa erba GLB `grass_medium_01`** in `TrackProps3D.js` (righe `500`, `521`, `968-1001`, `1048`, `2415-2453`).
- Registrare edifici (`TrackProps3D.js:2122, 2149, 2301`), tribune (`1384, 1400, 1410, 1418`), strutture/pensiline box (`PitArchitecture3D.js:1239, 1270, 1295, 1344, 1347, 1352, 1697`) e yacht (`TrackWater3D.js:358`) in `setQuality()` così `low` disattiva davvero `castShadow` e riduce le distanze di culling, mentre `ultra` estende il raggio di visibilità.
- Ottimizzare `TrackWater3D.js` per semplificare il fragment shader su `low`/`medium`.

---

### 3. Asfalto Fotorealistico Multi-Scala (Stile LibreCorsa)

#### [MODIFY] [SurfaceDetailShader.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/rendering/SurfaceDetailShader.js) & [AsphaltSheenAndWet.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/rendering/AsphaltSheenAndWet.js) & [TrackBuilder.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/tracks/TrackBuilder.js)
1. **Eliminare i tagli che rendevano invisibile il dettaglio sull'asciutto**:
   - Portare `SURFACE_AA_TILES` (`SurfaceDetailShader.js:51`) da `[0.02, 0.06]` a un range prospettico corretto (`[0.14, 0.42]`) e sostituire il taglio distruttivo `SURFACE_MOTION_FADE_TILES` (riga `53`) con un filtro anisotropico morbido che mantiene visibile la grana stradale e la sensazione di velocità anche a 320 km/h e fino a 65–95 m davanti alla vettura (invece di azzerarsi oltre 6.8–8.5 m).
2. **Asfalto Multi-Scala Zero-Tiling (Micro + Macro)**:
   - Combinare nello shader dell'asfalto:
     - **Scala Micro (`1.8 m`)**: aggregato bituminoso nitido (normal perturbation + variazione roughness + micro-contrasto albedo) con 2 tap stocastici ruotati (zero ripetizione a griglia).
     - **Scala Macro (`16–22 m`)**: variazioni organiche di tonalità del manto stradale, lievi giunzioni di asfaltatura e micro-chiazze di usura per spezzare completamente l'effetto "nastro uniforme".
3. **Gommatura ad Alta Definizione + Fresnel Sheen Asciutto Visibile**:
   - In `buildRubberedAsphaltGeometry()` (`TrackBuilder.js:413-425`), codificare direttamente per-vertice con precisione centimetrica (oltre alla maschera 2D per le pozzanghere) un attributo dedicato `aTrackMeta` (`x = rubberGroove`, `y = brakingZone`, `z = edgeDust`): zero sfocatura a 2 m/texel.
   - Sull'asciutto:
     - **Linea ideale gommata**: leggermente più scura (`-18%` albedo), più liscia (`roughness: 0.44` vs `0.86` fuori linea) e con **riflesso radente Fresnel/envMap visibile** (`asphaltEnvIntensity` portato da `0.16` a `0.48–0.62`, `specularIntensity: 0.55–0.68`) così guardando avanti verso il sole o i fari notturni la traiettoria gommata mostra uno sheen satinoso realistico stile LibreCorsa e onboard F1.
     - **Zone di staccata**: segni longitudinali scuri di gomma prima degli apex (`brakingZone`).
     - **Bordi pista (`edgeDust`)**: leggermente più chiari, polverosi e ruvidi (`roughness: 0.94`) con grana dei marbles verso le linee bianche.
4. **Asfalto Bagnato & Notturno**:
   - Preservare e tarare il percorso bagnato (pozzanghere a specchio `roughness: 0.04`, increspature pioggia, scie asciugate dietro le 22 F1, riflessi allungati dei fari notturni) scalato correttamente sui 4 preset (`WetReflectionProbe` solo su `high`/`ultra`).

---

### 4. Yas Marina Pit Lane & Tunnel Reale 1:1 + Fix Monaco & Griglie 24 Piste

#### [MODIFY] [PitLaneConfig.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/tracks/PitLaneConfig.js)
- Aggiornare `yas_marina_2026` (righe `377-397`):
  - `side: 'left'`, `entryStartM: -220`, `speedStartM: -165`, `speedEndM: 80`, `exitEndM: 435`.
  - Nuovo blocco `exitTunnel` configurato per la **vera geometria di Curva 1** di `abu_dhabi.js`:
    - Rampa d'ingresso in discesa dal lato sinistro del rettilineo (`s ≈ 95..155 m`),
    - Sezione sotterranea coperta (`depth ≈ 5.6 m`) con **curva stretta ~95° a sinistra** su spline 3D indipendente sotto l'apron/zona di Curva 1 (`(155, -36)` → `(215, -45)` → `(244, -72)` → `(246, -108)`),
    - Rampa di risalita a cielo aperto sul lato sinistro dopo Curva 1 (`s ≈ 340..390 m`),
    - Corsia di immissione sul lato sinistro fino a `s = 435 m` (verso Curva 2).
- Calibrare `entryStartM`/`speedStartM` su `montreal_2026`, `miami_2026` e `mexico_2026` affinché le ultime piazzole P18–P22 non ricadano nella finestra aperta di ingresso pit.

#### [MODIFY] [PitLaneGeometry.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/tracks/PitLaneGeometry.js)
1. **Fix Critico Monaco (`startIdx`)**: sostituire la ricerca hardcoded `(0, 0)` (riga `136`) con la proiezione del campione più vicino a `trackData?.startTransform` (fallback `0`), riportando l'intera pit lane e gli 11 box di Monaco sul Boulevard Albert 1er invece che a Piazza del Casinò (-893 m).
2. **Spline 3D Indipendente per il Tunnel di Yas Marina**:
   - Quando `config.exitTunnel` definisce una curva sotterranea sotto Curva 1 (`mode: 'underpass_turn1'`), generare i campioni di uscita dopo `speedEndM` lungo una **curva spline 3D indipendente** (Catmull-Rom / Hermite C1 continua in posizione, tangente e quota `y`) con larghezza costante (`widthM: 7.4 m`), raggio di curvatura morbido (`R >= 30 m`, zero auto-intersezioni) e flag espliciti:
     - `isTunnelRamp` (rampa aperta incassata),
     - `isCoveredTunnel` (tunnel sotterraneo chiuso sotto quota terreno, `s.y + ceilingH < groundY - 0.5`).
   - Impostare correttamente `mainBarrierSkipMask` (senza buchi strani né isole di barriera sul rettilineo principale: la barriera sinistra del rettilineo principale resta **100% continua** davanti alla discesa e al tunnel, e si apre solo all'immissione dopo Curva 1).
3. **Query 3D Multi-Livello (`queryPitLaneInto`)**:
   - Aggiungere il parametro opzionale `carY = null` a `queryPitLaneInto(pitLane, x, z, teamId, out, carY)` (righe `644-808`).
   - Per i campioni con spline indipendente (`isCustomExitSpline`), misurare la distanza laterale direttamente rispetto al segmento `(a.x, a.z) -> (c.x, c.z)` della pit lane (non solo proiettando sulla pista principale).
   - **`out.inTunnel` deve essere `true` SOLO SE `out.inPitLane === true` AND `sample.inTunnel` AND (`carY === null || Math.abs(carY - elevation) < 2.6`)**.
   - Se un'auto sta guidando **sopra Curva 1** (`carY ≈ +0.85 m`, tunnel sotto a `elevation ≈ -5.2 m`, `|Δy| > 2.6 m`), `queryPitLaneInto` restituisce `inPitLane = false, inTunnel = false`: nessuna interferenza con la pista sovrastante.

#### [MODIFY] [TrackSurface.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/tracks/TrackSurface.js)
- Fix `startIdx` da `trackData?.startTransform` invece di `(0, 0)` (riga `268`, fix Monaco).
- Aggiungere helper `normalizeSectorSplits(raw)` che garantisce sempre `0.05 < s0 < s1 < 0.95` e `s2 === 1.0`.
- Passare `carY` (opzionale, retrocompatibile) in `queryTrackSurfaceInto(..., carY)` (righe `592-617`) e inoltrarlo a `queryPitLaneInto` così `surface = 'pitlane'` si attiva solo sul layer verticale corretto.

#### [MODIFY] [Collisions.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/physics/Collisions.js)
- In `resolveTrackBarrierCollision`, proteggere il blocco del tunnel (righe `168-198`): eseguirlo **esclusivamente** quando `pitQuery.inPitLane && pitQuery.inTunnel && Math.abs((car.y ?? 0) - (pitQuery.elevation ?? 0)) < 2.4`, calcolando le pareti sinistra/destra rispetto alla centerline reale del tunnel (`pitQuery.sampleX/Z`, `pitQuery.nx/nz`).
- Impedire che `inPitReach` (righe `93-101`) rimuova la barriera principale della pista sopra/accanto al tunnel sotterraneo: un'auto sul rettilineo principale o su Curva 1 vede sempre la sua normale barriera esterna/interna di pista e **non può mai essere teletrasportata né cadere nel tunnel**.
- Allineare la broadphase AABB car-to-car (`5.0 -> 5.4 m`, riga `280`) a `rz = 5.10 m` (riga `265`).

#### [MODIFY] [PitArchitecture3D.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/tracks/PitArchitecture3D.js) & [TrackBuilder.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/tracks/TrackBuilder.js)
- **Tunnel 3D realistico di Yas Marina**:
  - Costruire le pareti/volta chiuse **solo** lungo i campioni `isCoveredTunnel` (mantenendo la volta interamente sotto la quota del terreno/asfalto di Curva 1 — mai più sporgente `+4.35 m` fuori terra), con pareti in cemento realistico, pannelli laterali chiari + striscia turchese Yas Marina, chevron riflettenti sulla curva ~90° a sinistra e strisce LED a soffitto continue + due portali architettonici d'ingresso e d'uscita ben incassati nelle rampe con muri di contenimento a filo terreno.
  - In `TrackBuilder.js` (`sculptGrassGeometry`, righe `1884-1893`), scavare il terreno **solo** lungo le rampe a cielo aperto (`!s.isCoveredTunnel`), lasciando intatto il terreno e l'asfalto sopra il tratto sotterraneo di Curva 1.
  - In `PitArchitecture3D.js` (`update`, righe `1767-1777`), attivare il fattore di esposizione tunnel (`tunnelFactor`) **solo** quando `pq.inPitLane && pq.inTunnel && Math.abs(probeY - pq.elevation) < 2.8` (eliminando lo scurimento sul rettilineo aperto).

---

### 5. Ripristino Settore 2, Quote Y, Record S2, Cronometraggio, Qualifiche & HUD

#### [MODIFY] [apply-openf1-elevation.mjs](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/scripts/apply-openf1-elevation.mjs) & 23 file in `src/tracks/calendar2026/*.js`
- Correggere `updateTrackFileControlPoints()` in `scripts/apply-openf1-elevation.mjs` (righe `345-360`) affinché sostituisca i triplet `[x, y, z]` **solo all'interno del blocco `controlPoints: [ ... ]`**.
- Ripristinare sui **23 circuiti corrotti** di `src/tracks/calendar2026/*.js` (tutti eccetto `madrid.js`) i valori originali esatti di `sectorSplits` (`monza`: `[0.26, 0.52, 1]`, `melbourne`: `[0.31, 0.64, 1]`, `shanghai`: `[0.32, 0.63, 1]`, `suzuka`: `[0.34, 0.65, 1]`, `bahrain`: `[0.31, 0.68, 1]`, `miami`: `[0.3, 0.67, 1]`, e `[0.33, 0.66, 1]` per gli altri 17) **e riallineare lo shift di 1 indice delle quote `Y` di `controlPoints`** (`controlPoints[0][1] === 0` su tutte le piste, eliminando il gradino al traguardo).

#### [MODIFY] [TrackRecordsStorage.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/career/TrackRecordsStorage.js)
- Aggiungere una pulizia one-shot sicura (tracciata con chiave `f1_game_track_records_s2_fix_v1`) che, sui 23 circuiti precedentemente affetti dal bug `sectorSplits[1] === 0`, rimuove eventuali record `bestSectors[1]` corrotti (lasciando intatti tutti i giri record, S1, S3 e Madrid).

#### [MODIFY] [TimingSystem.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/race/TimingSystem.js)
- Usare `normalizeSectorSplits()` ovunque (`0 < s0 < s1 < 1`, righe `123`, `161`).
- Calcolare `lapProgress` **prima** di `evaluateFiaTrackLimits` / `recordTrackLimitViolation` (riga `489` vs `499-512`: fix falsa invalidazione doppio giro sul traguardo).
- Richiedere avanzamento singolo forward `nextIdx === prevIdx + 1` per completare un settore (righe `585-597`, eliminando l'exploit retromarcia/skip settori).
- Gestire una coda `pendingCompletedSectors[]` (mantenendo anche `lastCompletedSector` per retrocompatibilità) così nessun evento di completamento settore si perde tra frame.
- **Out-Lap in Qualifica**: introdurre `timing.isOutLap` per le auto che escono dai box in Qualifica: il cronometro e il giro valido partono **al passaggio sulla linea del traguardo** (`s = 0` in pista), non durante l'uscita lenta dai box né durante la coda in pit lane.

#### [MODIFY] [RaceManager.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/race/RaceManager.js)
- In `getEffectiveTotalProgress()` (righe `98-107`), rimuovere il vincolo `t.completedLaps === 0` (`if (t.highestSectorReached === 0 && prog > 0.85) prog -= 1.0`), eliminando il salto `+1 giro` dal giro 2 in poi in caso di urto/retromarcia dietro la linea.
- In modalità **Prove Libere (`mode === 'practice'`)** (righe `118`, `203-211`, `234-255`), ordinare la classifica per **`bestLapTime` crescente** (chi ha fatto il giro più veloce è P1, gap in secondi rispetto al miglior tempo, auto senza tempo in fondo), risolvendo il disallineamento con l'HUD.
- Alla bandiera a scacchi per i bot non ancora arrivati (righe `181-193`), usare una velocità media coerente per circuito invece della velocità istantanea (evitando sorpassi fantasma se un bot è in un tornante).

#### [MODIFY] [PitLaneManager.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/race/PitLaneManager.js), [BotController.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/ai/BotController.js) & [QualifyingManager.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/race/QualifyingManager.js)
- In `PitLaneManager.js`:
  - Escludere `PIT_EXIT_LANE` da `handleAutoPitBoxControl()` (righe `1326-1336`) così un giocatore appena uscito dal box non viene mai ri-catturato in `AUTO_BOX_STOP`.
  - Ridurre il gap di rilascio coda uscita box (da `10.0s` riga `33` a `~3.0s` realistici) e aggiungere un **timeout anti-deadlock** + stuck recovery sui bot bloccati in `PIT_EXIT_LANE` in `BotController.js` (righe `202-329` vs `357-441`), così il giocatore non resta mai bloccato 40s o all'infinito nei box.
- In `QualifyingManager.js`:
  - Allo scadere del tempo (`0:00`, righe `356-366`, `393-402`), non forzare `PIT_ENTRY_LANE` su vetture già in `PIT_EXIT_LANE` / `EXITING_GARAGE` / `IN_PIT_BOX`; gestire correttamente l'out-lap e aggiungere un failsafe timeout (45s) in fase `in_lap` (riga `418`).
  - Separare lo stato `playerEliminated` per singolo giocatore in multiplayer (righe `479-498`).

#### [MODIFY] [TrackMapHud.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/ui/TrackMapHud.js) & [HudOverlay.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/ui/HudOverlay.js)
- In `TrackMapHud.js`: usare `trackSurface.startIdx` (fix Monaco, righe `102-104`), usare `normalizeSectorSplits()`, e clampare le coordinate delle etichette `S1`/`S2`/`S3` dentro `[12, size - 12]` (righe `149-161`) così non vengono mai tagliate ai bordi.
- In `HudOverlay.js`: fare escape HTML di `driverName`/`teamName` in `innerHTML` (righe `1188-1207`, `2174-2223`), mantenere aggiornato il pannello sinistro anche per giocatori eliminati in Q2/Q3 multiplayer (righe `1224-1240`), e sganciare il salvataggio del risultato Carriera (`onCareerRaceFinished`, righe `1147-1156`) dalla visibilità del menu.

---

## Verification Plan

### Automated Tests (`scripts/run-tests.mjs` + `npm.cmd run build`)
1. Aggiornare [run-tests.mjs](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/scripts/run-tests.mjs) rimuovendo i test sui moduli eliminati (WebGPU / Takram / GrassBlades) e aggiungendo **nuovi test di regressione reali** che coprono tutti i bug risolti:
   - **Scan completo 24/24 piste**:
     - `sectorSplits` validi (`0 < s0 < s1 < 1`) su tutte le 24 piste e `controlPoints[0][1] === 0`.
     - `startIdx` entro `5 m` da `startTransform` su tutte le 24 piste (inclusa **Monaco**).
     - Zero teletrasporti laterali (`Δpos < 1.5 m/tick`) guidando un giro completo e partendo dalla griglia P1..P22 su **Yas Marina** e su tutte le 24 piste.
     - Test esplicito del **tunnel di Yas Marina**: una vettura in pit exit percorre l'intero tunnel fino all'uscita dopo Curva 1 (`y` scende sotto `-4.5 m` e risale dolcemente senza collisioni spurie), mentre una vettura in pista sopra Curva 1 (`y ≈ +0.85 m`) non attiva mai `inPitLane` né `inTunnel`.
   - **Timing & Standings**: completamento di tutti e 3 i settori (`S1`, `S2`, `S3`) su Yas Marina e Monza, blocco exploit retromarcia, Lap 2+ `getEffectiveTotalProgress` senza salto `+1 giro`, classifica Prove Libere per miglior tempo, out-lap Qualifica non contato come flying lap.
   - **Input & Quality**: test `InputManager` (keyup su input, modifier keys, blur/visibility), `VirtualInputFilter` (W+S), `GraphicsQualityConfig` (4 preset distinti senza WebGPU fallback rotto).
2. Eseguire `npm.cmd test` -> 100% PASS.
3. Eseguire `npm.cmd run build` -> 0 errori, verifica riduzione bundle senza `@takram` / `three-webgpu`.
4. Aggiornare il grafo con `graphify update .`.

### Verifica Live nel Browser (`npm.cmd run dev`)
Avviare `npm.cmd run dev` e verificare direttamente nel browser:
1. **Console & Network**: `0` errori console (`ReferenceError`, shader compile errors, 404).
2. **Qualità Grafica Live**: switch `Bassa` → `Media` → `Alta` → `Ultra` sia in Garage che in pista, verificando cambio immediato di risoluzione interna, ombre, AO, Bloom, SMAA, props e FPS stabili (**~60 FPS** su `Alta` / `Media`, massimo boost su `Bassa`).
3. **Yas Marina Live**:
   - Partenza gara da griglia (P8) → nessun teletrasporto sul rettilineo principale né su Curva 1.
   - Percorrenza completa della pit lane e del tunnel sotterraneo reale sotto Curva 1 → uscita dopo Curva 1 verso Curva 2 senza buchi nel terreno né muri sporgenti.
4. **Settori S1/S2/S3**: verifica su Yas Marina, Monza e Monaco che la minimappa e l'HUD mostrino e cronometrino tutti e 3 i settori (`S1`, `S2`, `S3`) senza salti di delta.
5. **Asfalto & Zero Erba 3D**: ispezione visiva (T-Cam e Cockpit) dell'asfalto multi-scala asciutto e bagnato e conferma assenza totale di fili/ciuffi d'erba 3D.
6. **Input & Stabilità**: apertura/chiusura Pausa, Impostazioni, Cambio visuale (`C`), Layout HUD (`H`), Track Select rapido, verifica che nessun tasto si blocchi e nessuna schermata si congeli anche dopo >30s di guida continua.

### Manual Verification (Utente)
- Provare i 4 preset grafici dalle Impostazioni in Garage e in pista per confermare il salto visivo e di fluidità.
- Correre a Yas Marina (partenza + ingresso/uscita box attraverso il tunnel sotto Curva 1) e a Monaco (controllo pit lane sul rettilineo principale).
- Completare almeno 1 giro completo verificando `S1`, `S2`, `S3` su HUD e minimappa.
