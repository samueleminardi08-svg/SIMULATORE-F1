/swarm Esegui questo intervento coordinato su visuali 3D, fumo da bloccaggio e fisica avanzata di grip e frenata, mantenendo **60 FPS** e compatibilità con i test esistenti.

**Regola di orchestrazione (anti-conflitto):**
- Assegna gli **Obiettivi 1, 2 e (3+4 uniti)** a 3 worker paralleli su file disgiunti (un solo worker deve toccare `CarPhysics.js` e `AeroAndTires.js`).
- **Non avviare il browser né catturare screenshot dentro i worker:** la verifica visiva finale viene eseguita una sola volta dall'Orchestrator al termine delle modifiche.

---

### Worker 1 — Revisione e Calibrazione Visuali (`CarModel3D.js`, `DriverModel3D.js`, `CameraController.js`)
- **Audit geometrico su tutte e 11 le vetture/scuderie:** confronta le coordinate reali di musetto, montante Halo, specchietti, airbox e volante per ciascuna delle 11 scuderie e calibra i parametri camera/cockpit affinché siano coerenti su tutta la griglia:
  - **Onboard Prima Persona (`cockpit`):** altezza occhi, posizione Z, pitch e FOV calibrati sulla geometria reale di ogni scuderia (orizzonte pulito sopra il musetto, montante centrale Halo sottile e centrato, specchietti laterali e ruote anteriori visibili, intero display LCD/LED del volante leggibile senza tagli né clipping).
  - **TV Cam / Onboard (`tcam`):** altezza, inclinazione e FOV del TV Pod uniformati stile broadcast F1 (casco standard, parte alta delle braccia sul volante e entrambe le ruote anteriori inquadrate senza tagliare l'airbox).
  - **Volante e braccia:** verifica posizione, distanza, inclinazione, scala, pivot di rotazione del volante e presa/postura di guanti e braccia IK su tutte le 11 auto (zero clipping con scocca o display).

---

### Worker 2 — Aumento Visibilità Fumo da Bloccaggio (`WeatherAndTireFx.js`)
- Analizza `_emitLockupSmokeForCar` e i parametri particellari collegati.
- Aumenta in modo evidente ma credibile volume, densità, dimensione iniziale/finale delle particelle, frequenza di emissione, opacità, contrasto e durata della scia bianco-grigia quando le ruote entrano in bloccaggio (proporzionale a slip longitudinale, carico verticale e velocità).
- Assicura che l'origine delle particelle sul punto di contatto battistrada-asfalto e l'espansione laterale/posteriore rendano il fumo chiaramente visibile sia dalla visuale **Cockpit** sia dalla **TV Cam (`tcam`)**, mantenendo il pool particellare leggero per i 60 FPS.

---

### Worker 3 — Fisica Realistica di Grip e Bloccaggio (`CarPhysics.js`, `AeroAndTires.js`, `constants.js`, `PhysicsDiagnostics.js`)
*(Unico worker autorizzato a modificare i file di fisica)*
- **Fisica del Grip e Contaminazione Battistrada:**
  - Sostituisci il recupero istantaneo di aderenza al rientro dall'erba/ghiaia con uno **stato di contaminazione per ruota (`tireContamination` 0..1)**: sull'erba/ghiaia la gomma raccoglie sporco e perde temperatura ottimale; rientrando su asfalto, la contaminazione si smaltisce **progressivamente** in base ai metri percorsi / rotolamento ruota, recuperando il grip in modo graduale (~1.5–3.5s) ed evitando che l'auto si "incolli" di colpo se sta pattinando o scivolando.
  - Affina la curva slip-grip combinata (cerchio di aderenza longitudinale/laterale) e la continuità delle transizioni `asfalto <-> cordoli <-> erba <-> bagnato`.
- **Fisica del Bloccaggio (`Brake Lockup`):**
  - Modella la dinamica rotazionale delle singole ruote in frenata in funzione di pressione freno, `brakeBias`, trasferimento di carico longitudinale e carico aerodinamico alle diverse velocità (ad alta velocità più carico aero prima del blocco; calando la velocità serve modulare).
  - Distingui nettamente il **picco di aderenza (`mu_peak`)** dall'**attrito da scivolamento a ruota bloccata (`mu_slide`)** con reale allungamento della frenata, sottosterzo/perdita di direzionalità quando bloccano le anteriori, sovrasterzo/instabilità quando bloccano le posteriori, picco termico superficiale e **isteresi di sblocco** (serve rilasciare/modulare realmente il freno per far ripartire la ruota).
- **Test diagnostici:** aggiungi in `PhysicsDiagnostics.js` scenari automatici per `erba -> rientro asfalto con recupero graduale` e `staccata ad alta velocità -> bloccaggio -> modulazione/isteresi`.

---

### Verifica Finale (Solo Orchestrator)
1. Esegui la build e tutta la suite di test/diagnostica (incluso `PhysicsDiagnostics.js`) verificando `0` errori.
2. Avvia l'app in locale e cattura una serie mirata di screenshot di controllo (visuale `cockpit` e `tcam` su **3–4 scuderie rappresentative** con geometrie diverse + **1 screenshot durante una staccata con bloccaggio**) per confermare visivamente allineamento camere, volante/mani e visibilità del fumo.
3. Aggiorna il grafo con `graphify update .` e riassumi i parametri modificati.
