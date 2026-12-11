Esegui in un unico passaggio sequenziale (nessun worker/subagent parallelo, nessuno `/swarm`) questo intervento di **audit, rifinitura e calibrazione** su fisica di grip/frenata, fumo da bloccaggio e visuali 3D.

> **Nota operativa (approccio delta):** gran parte del contratto `car.aeroTire`, degli scenari diagnostici e di `getCameraAnchors()` è già presente nel codebase. **Non riscrivere da zero ciò che funziona**: verifica prima lo stato attuale e intervieni in modo mirato solo su gap, bug o tarature migliorabili, mantenendo **60 FPS** (`<= 16.6 ms` frame time, pool particellare limitato) e compatibilità con i test esistenti.
> *(Se l'audit completo risultasse troppo esteso per un singolo turno, completa e verifica Fasi A+B, poi prosegui con Fasi C+D mantenendo lo stesso ordine.)*

**Video di riferimento per bloccaggi (fisica e resa visiva) e inquadratura T-Cam:**
- Riferimento primario: `C:/Users/utente/.gemini/antigravity/brain/766ce2b5-1666-4cb2-a6cb-ffa1508d9eea/.user_uploaded/media_1796315283844_39cf9e98.mp4` (in alternativa nel repo: `TEST FOTO E VIDEO/bloccaggio.mp4`; se necessario per il confronto visivo, estrai 3–4 keyframe PNG temporanei con `ffmpeg`).
  - **Comportamento osservato:** in staccata con sterzo inserito (es. Curva 1 Baku) si blocca per prima la ruota anteriore interna scarica (spalla/scritta pneumatico visivamente ferma mentre l'altra gira), con pennacchio di fumo bianco-grigio denso che nasce dal punto di contatto a terra e scorre all'indietro lungo sospensione, specchietto e sidepod; la vettura sottosterza/allarga nonostante il volante molto sterzato e richiede modulazione del freno per sbloccare la ruota.

**Ordine di esecuzione (rispettalo: ogni fase dipende dalla precedente):**
1. Fase A: audit e calibrazione fisica (grip e bloccaggio).
2. Fase B: calibrazione fumo da bloccaggio (legge i dati della Fase A).
3. Fase C: audit e calibrazione visuali/camere di tutte le 11 scuderie.
4. Fase D: verifica finale.

**Contratto dati `car.aeroTire` (verifica e mantieni allineato tra Fasi A, B e C):**
- Mantieni `wheelLockup` (boolean) e `lockupIntensity` (0..1) per retrocompatibilità insieme ai campi per-ruota su `car.aeroTire`:
  - `wheelLocked: { fl: boolean, fr: boolean, rl: boolean, rr: boolean }`
  - `wheelSlipRatio: { fl: number, fr: number, rl: number, rr: number }` (0..1+)
  - `wheelLoadN: { fl: number, fr: number, rl: number, rr: number }`
  - `wheelContamination: { fl: number, fr: number, rl: number, rr: number }` (0..1)
- `resolveLockedFrontWheels(carState)` in `CarModel3D.js` deve leggere `carState?.aeroTire?.wheelLocked` (con fallback a `steerAngle + wheelLockup` se assente).
- `WeatherAndTireFx.js` deve leggere `wheelLocked`, `wheelSlipRatio`, `wheelLoadN` (con fallback ai campi esistenti).

---

### Fase A: Audit e calibrazione fisica di grip e bloccaggio (`CarPhysics.js`, `AeroAndTires.js`, `constants.js`, `PhysicsDiagnostics.js`)
- **Verifica parametri sim-racing/F1:** controlla che i parametri esistenti (curva slip-grip con picco `mu_peak` e decadimento `mu_slide < mu_peak`, cerchio di aderenza combinato, contaminazione off-track e isteresi di lockup) siano fisicamente coerenti e senza discontinuità.
- **Grip e contaminazione battistrada (`wheelContamination`):**
  - Verifica che al rientro da erba/ghiaia su asfalto non ci sia recupero istantaneo di aderenza: la contaminazione per ruota si deve smaltire progressivamente con i metri percorsi / rotolamento (~`1.5–3.5s` per pulizia completa), recuperando grip in modo graduale.
  - Verifica la continuità di `slip ratio` e delle transizioni `asfalto <-> cordoli <-> erba <-> bagnato` (nessun "incollamento" improvviso con molto gas o angolo di deriva).
- **Bloccaggio (`Brake Lockup`) ispirato al video di riferimento:**
  - Verifica la dinamica rotazionale delle 4 ruote (`fl/fr/rl/rr`) in frenata in funzione di pressione freno, `brakeBias`, trasferimento di carico longitudinale/laterale (in inserimento curva deve scaricarsi e bloccarsi per prima l'anteriore interna) e downforce dipendente dalla velocità.
  - Verifica la distinzione tra `mu_peak` e `mu_slide`: reale allungamento della frenata a ruota bloccata, chiaro sottosterzo/allargamento quando bloccano le anteriori (anche a volante molto sterzato), instabilità/sovrasterzo se bloccano le posteriori, picco termico superficiale + flat-spot su blocchi prolungati, e **isteresi di sblocco** (serve alleggerire/modulare il freno per far riprendere rotazione e grip).
- **Test diagnostici:** verifica ed eventualmente rafforza gli scenari in `PhysicsDiagnostics.js` (`runScenario6GrassToAsphaltRecovery`, `runScenario7LockupAsymmetricAndHysteresis`), assicurandoti che coprano:
  1. `erba con pattinamento -> rientro su asfalto -> recupero graduale senza grip istantaneo`
  2. `staccata ad alta velocità -> bloccaggio anteriore (rettilineo e inserimento asimmetrico) -> sottosterzo -> sblocco solo su modulazione/rilascio freno`.
- Esegui i test di diagnostica fisica e correggi eventuali fallimenti prima di passare alla Fase B.

---

### Fase B: Calibrazione visibilità del fumo da bloccaggio (`WeatherAndTireFx.js`)
- Ispeziona `_emitLockupSmokeForCar`, `_resolveLockedWheelsForSmoke` e i parametri del pool particellare.
- Allinea la resa visiva al video di riferimento:
  - Regola **volume, densità, dimensione iniziale/finale, frequenza di emissione, opacità, contrasto e durata della scia** bianco-grigia in proporzione a `wheelSlipRatio`, `wheelLoadN`, `lockupIntensity` e velocità (usando `wheelLocked` con fallback ai campi legacy).
  - Verifica che l'origine sia sul punto di contatto battistrada-asfalto della singola ruota bloccata (supportando bloccaggio asimmetrico su una sola anteriore ed eventuali bloccaggi posteriori) e che l'espansione segua il flusso **all'indietro attorno a sospensione anteriore, specchietto e sidepod**, lasciando una scia leggibile.
  - Il fumo deve essere chiaramente leggibile sia da **Cockpit** sia da **TV Cam (`tcam`)** e sulle vetture AI, mantenendo il pool particellare dentro il budget dei 60 FPS.

---

### Fase C: Audit e calibrazione visuali per tutte le 11 scuderie (`CarModel3D.js`, `DriverModel3D.js`, `CameraController.js`)
- **Offset camera per-scuderia:** verifica `template.cameraAnchors` / `carModel.getCameraAnchors()` in `CarModel3D.js` (`cockpit` e `tcam`: `y`, `z`, `lookY`, `fovMin/fovMax`) e la lettura in `CameraController.js` (con fallback a `DEFAULT_CAMERA_ANCHORS`), eliminando eventuali costanti rigide residue.
- **Audit geometrico su tutte e 11 le vetture/scuderie:** confronta le coordinate reali dei GLB (musetto, montante Halo, specchietti, airbox, ruote anteriori e volante) e correggi eventuali disallineamenti:
  - **Onboard Prima Persona (`cockpit`):** orizzonte pulito sopra il musetto, montante centrale Halo sottile e centrato, specchietti laterali e gomme anteriori visibili, intero display LCD/LED del volante leggibile senza tagli né clipping.
  - **TV Cam / Onboard (`tcam`):** camera sopra l'airbox leggermente inclinata verso il basso come nel riferimento broadcast F1, casco pilota, parte alta delle braccia sul volante ed entrambe le ruote anteriori simmetricamente inquadrate con ala anteriore visibile, senza tagliare l'airbox.
  - **Volante e mani pilota:** verifica posizione, distanza, inclinazione, scala, pivot di rotazione del volante e postura/articolazione di guanti e braccia su tutte le 11 auto (zero clipping con scocca, Halo o display).
- **Ruote visivamente bloccate:** conferma che `resolveLockedFrontWheels(carState)` usi `carState?.aeroTire?.wheelLocked` (con fallback), fermando visivamente solo la ruota bloccata anche in curva mentre l'altra continua a girare.

---

### Fase D: Verifica finale
1. Esegui la build e tutta la suite di test/diagnostica (incluso `PhysicsDiagnostics.js`) verificando `0` errori.
2. Avvia l'app in locale e cattura con uno script automatico gli screenshot di controllo in visuale `cockpit` e `tcam` su **tutte e 11 le scuderie** (22 scatti) + **screenshot dedicati durante una staccata con bloccaggio** (`cockpit` e `tcam`), ispezionandoli visivamente per verificare altezza camere, volante/mani, rotazione asimmetrica della ruota bloccata e visibilità del fumo rispetto al video di riferimento. Correggi eventuali difetti residui e ripeti il controllo solo sulle parti toccate.
3. Aggiorna il grafo con `graphify update .` e riassumi le modifiche e i parametri calibrati.
