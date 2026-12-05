Implementa questi 4 miglioramenti grafici e di realismo simulativo (stile F1 26) mantenendo stabili i **60 FPS** su tutte le 24 piste e **senza alterare in alcun modo la fisica 1:1** né il gameplay esistente.

Usa come riferimento visivo i file in `TEST FOTO E VIDEO/` (`grafica realistica.mp4`, `grafica attuale.png`, `mani.mp4`, `poca nitidezza.png`). *(Nota tecnica: ispeziona direttamente i `.png` e gli eventuali media allegati in chat; per gli `.mp4` su disco non tentare di leggerli come testo, eventualmente estrai solo 2–3 frame chiave con `ffmpeg` se disponibile o segui fedelmente le specifiche visive qui sotto).*

---

### 1. Calibrazione Colori Realistica, HDR & Bloom Selettivo (`SceneManager.js` / `SkyPresets.js` / `TrackBuilder.js`)
- **Elimina l'effetto patinato/caldo eccessivo di `grafica attuale.png`:** punta a un'illuminazione neutra, equilibrata e cinematografica. Le superfici bianche e verniciate della monoposto non devono avere riflessi bruciati né dominanti arancio/patinate, mentre carbonio (Halo, musetto) e materiali opachi devono mostrare riflessi morbidi e realistici. Riduci `envMapIntensity` nei preset di `SkyPresets.js` (e nella modalità notturna in `SceneManager.js`) portando `scene.environmentIntensity` intorno a `0.45–0.60` e calibra `skyWarmStrength` / `sunIntensity` / `hemiIntensity` per evitare lavaggi cromatici su scocca e pista.
- **Asfalto, cordoli e barriere naturali:** riduci l'aspetto iper-saturo o troppo lucido di cordoli/barriere e attenua la grana ad alta frequenza troppo contrastata sull'asfalto, puntando a un grigio antracite opaco/compatto con buona profondità d'ombra sotto Halo, ruote e bordo pista.
- **Esposizione & Tone Mapping:** mantieni `ACESFilmicToneMapping` con `renderer.toneMappingExposure` nel range `0.85–0.92` (senza sottoesporre ulteriormente i preset pioggia/notte già su `0.85–0.92`).
- **Bloom selettivo:** porta `SCENE_VISUAL_CONFIG.postProcessing.dayBloom.threshold` sopra `1.05–1.20` (verificando anche le soglie notturne) così che il Bloom reagisca **esclusivamente** ai reali elementi emissivi HDR (`toneMapped: false` con intensità `> 1.0`: dischi freno incandescenti, luce posteriore FIA/ERS/pioggia, LED/LCD volante e torri faro) senza creare aloni su cielo, sole, nuvole o cordoli.

---

### 2. Nitidezza Pista da Lontano e Eliminazione Aliasing/Sfocatura (`TrackBuilder.js` / `AssetManager3D.js` / `SceneManager.js`)
Risolvi i difetti evidenziati in `TEST FOTO E VIDEO/poca nitidezza.png` (cordoli laterali, barriere in fuga prospettica, segnaletica/racing line e dettagli all'orizzonte sfocati e scalettati):
- **Filtraggio anisotropico massimo:** applica `Math.min(16, renderer.capabilities.getMaxAnisotropy())` su **tutte** le texture della pista (sia procedurali in `TrackBuilder.js` sia PBR 2K in `AssetManager3D.js`: asfalto, pit lane, cordoli, erba, ghiaia/runoff, barriere e segnaletica orizzontale).
- **Anti-aliasing e nitidezza a distanza (60 FPS safe):** imposta `SMAAEffect` su `SMAAPreset.HIGH` (mantenendo `multisampling: 0` su `EffectComposer`) e verifica mipmapping (`generateMipmaps = true`, `LinearMipmapLinearFilter`) delle texture di cordoli, barriere e pista. Mantieni `maxPixelRatio` cappato a `1.5` (`Math.min(window.devicePixelRatio || 1, 1.5)`).

---

### 3. Rimozione Corpo Pilota e Caschi Personalizzati + Mani Realistiche sul Volante (`DriverModel3D.js` / `CarModel3D.js` / `GarageScene3D.js` / `manifest.json`)
Risolvi il disallineamento visto in `poca nitidezza.png` (guanti troppo in basso/tagliati rispetto al volante):
- **Rimozione corpo pilota in pista:** durante le sessioni in pista, rimuovi/nascondi busto, spalle e gambe del pilota 3D (`bodyGroup`) dall'abitacolo. In vista esterna/T-Cam mantieni solo il necessario raccordo scuro interno sotto il casco affinché non sembri sospeso nel vuoto; in `Prima persona` resta visibile esclusivamente il gruppo mani/polsi/avambracci sul volante.
- **Eliminazione caschi personalizzati:** rimuovi tutti i caschi dedicati e le livree/palette casco per i 22 piloti (`norris.glb`, `verstappen.glb`, `DRIVER_VISOR_PALETTE`, riferimenti `helmetColor` e relative voci/preload in `DriverModel3D.js`, `CarModel3D.js`, `GarageScene3D.js`, `AssetManager3D.js` e `public/assets/3d/manifest.json`), sostituendoli ovunque (pista e piedistallo Garage) con un **unico casco F1 standard neutro e pulito** (calotta in fibra di carbonio/bianco lucido con visiera scura), visibile dalle camere esterne/T-Cam e nascosto in `Prima persona`.
- **Mani realistiche agganciate al volante (solo vettura del giocatore):** modella/rifinisci esclusivamente per la monoposto del giocatore due mani con guanti da gara dall'anatomia credibile (palmo, polsino/avambraccio visibile, 5 dita articolate con falangi, cuciture e dettagli scuderia) e **disabilita/rimuovi il vecchio `glovesGroup` estratto da `driver_f1.glb`** sulla vettura del giocatore per evitare doppi guanti sovrapposti. Rendile **figlie dirette di `steeringWheelGroup`** in coordinate locali centrando i palmi esattamente sulle impugnature laterali del volante, così ruotano e seguono automaticamente `steeringWheelGroup` in **entrambe** le visuali (`Prima persona` e `Onboard / T-Cam`) senza offset disallineati.
- **Animazione pressione pulsanti:** quando il giocatore attiva un comando reale del simulatore, anima in modo fluido il pollice destro o sinistro che si stacca dall'impugnatura, raggiunge il pulsante/selettore corrispondente sul volante, lo preme con un movimento tattile rapido e torna subito in presa senza interrompere la sterzata:
  - Collega l'animazione ai **comandi reali esistenti**: **Prenotazione Pit Stop** (`pitRequest` / `KeyP`), **Cambio Mescola Pit Stop** (`cyclePitCompound` / `KeyT`) e **cambio marcia** (`gear` up/down sulle palette posteriori).
  - Non introdurre nuove meccaniche fisiche per comandi non esistenti nel gioco, ma esponi un hook visivo generico su `DriverModel3D` / `CarModel3D` pronto per futuri trigger.

---

### 4. Cartelli Distanza Frenata a Bordo Pista (`200m`, `150m`, `100m`, `50m`) (`TrackProps3D.js` / `TrackBuilder.js`)
- Analizza automaticamente le **staccate reali** di ciascuna delle 24 piste sfruttando i dati di velocità e curvatura già presenti in `RacingLineSolver.js` (`baseSpeed`, `cornerSpeed`, `curvature`, `signedCurvature`) e `TrackSurface.js`: individua solo gli ingressi curva che richiedono una decelerazione significativa, filtrando curve veloci "flat-out" e chicane ravvicinate.
- Posiziona lungo il lato esterno prima del punto di staccata i **cartelli FIA dei metri** (`50`, `100`, `150`, più `200` solo nei rettilinei ad alta velocità) calcolati a ritroso lungo la distanza d'arco della spline, **interrompendo la sequenza se un cartello a ritroso ricade dentro o troppo vicino a una curva precedente**.
- Usa `queryTrackSurface()` e `isInsidePitFootprint()` per evitare asfalto, cordoli, pit lane e intersezioni con barriere; sui **circuiti cittadini (`isStreet`)** privi di erba oltre il cordolo, monta i cartelli appena sopra/a filo del lato esterno della barriera così restano ben visibili e non incastrati nel muro.
- Orienta ogni cartello perpendicolarmente alla direzione di marcia in arrivo (`-tx, -tz`) e renderizza tramite **4 `InstancedMesh` dedicati** (`200`, `150`, `100`, `50`) con `CanvasTexture` condivise per mantenere i 60 FPS.

---

### Verifica Finale
- Esegui `npm.cmd run build` per confermare l'assenza di errori di compilazione.
- Se presente `playwright-smoke.mjs`, lancia una verifica rapida per confermare `0` errori console, `0` richieste HTTP `>= 400` (nessun residuo dei caschi rimossi) e `>= 55 FPS`.
- Aggiorna il grafo con `graphify update .` ed elenca i file modificati con i trigger esatti delle animazioni dita.