Aggiorna e perfeziona gli **avambracci e i guanti da pilota F1** della sola monoposto del giocatore in visuale `Prima persona (Abitacolo)` e `Onboard (T-Cam)` prendendo come riferimento diretto il video `TEST FOTO E VIDEO/mani.mp4` (presa a ore 9 e 3 realistica, guanti organici continui senza giunti sferici, pieghe del tessuto Nomex, pollice adagiato nell'incavo del volante, avambracci con cinematica inversa collegati alle spalle in sterzata stretta e micro-vibrazioni reali), **mantenendo 60 FPS**, **senza alterare la fisica (`src/physics/*` intatto)** e **preservando l'allineamento di tutti gli 11 volanti e display OLED appena calibrati (`steeringGripMetrics` / `steeringDisplayMetrics` in `CarModel3D.js`)**.

---

### 1. Mesh Organica Continua di Guanti + Polsini + Avambracci (`src/cars/DriverModel3D.js`)
Sostituisci l'attuale costruzione a primitive separate (sfere/cilindri/box visibili ai giunti) in `createSteeringWheelHandsAssembly()` con una **geometria organica continua e anatomica** fedele ai guanti F1 di `TEST FOTO E VIDEO/mani.mp4` (utilizzando **Blender MCP 3.2** o asset Sketchfab riggati/scolpiti esportati in `.glb` Draco se utili per ottenere una silhouette di riferimento ad alta qualità, oppure generando direttamente in Three.js una `SkinnedMesh` / mesh loftata parametrica continua che si adatti automaticamente a tutti gli 11 volanti):
- **Silhouette e proporzioni realistiche da gara (non sottili né robotiche):**
  - Guanto imbottito e pieno che avvolge saldamente tutta l'impugnatura laterale del volante (adattandosi dinamicamente a `gripHalfX`, `gripY`, `gripZ` di tutte le 11 vetture: da Alpine `0.108m` a Mercedes `0.122m`).
  - **Superficie continua (`SkinnedMesh` o loft anatomico multi-sezione con normali morbide):** raccordo continuo e fluido tra avambraccio → polsino elasticizzato del guanto → dorso largo e inclinato verso l'esterno → base del pollice (eminenza tenar) → dita, eliminando qualunque giunzione sferica esposta o spigolo da box.
  - **Pollice F1 fedele al video di riferimento:** nasce lateralmente dal dorso del guanto, scavalca l'incavo dell'impugnatura con una curva morbida a "C" e appoggia naturalmente il polpastrello sul bordo frontale interno del grip rivolto verso i pulsanti superiori (pronto a sollevarsi e premere i comandi).
  - **Quattro dita avvolte strette sul retro dell'impugnatura:** dita organiche affusolate (senza sfere alle falangi) piegate saldamente attorno alla parte posteriore del grip, con l'indice/medio pronti dietro le palette del cambio.
- **Materiali PBR Nomex & Pieghe Tessuto (zero effetto plastica):**
  - Genera in `getGloveTextureBundle()` una `CanvasTexture` albedo + `bumpMap` + `roughnessMap` ad alta definizione (`512×512`) con:
    - Trama fine tessuto ignifugo **Nomex opaco** (`roughness: 0.86–0.92`, `metalness: 0.02`, `envMapIntensity: 0.34`).
    - **Pieghe di flessione reali** sul dorso del polso, tra pollice e indice e lungo le cuciture laterali esterne in rilievo a contrasto (stile FIA).
    - **Rivestimento scamosciato scuro opaco** sul palmo e lato interno delle dita (`roughness: 0.90`).
    - **Livrea guanto/manica coordinata alla scuderia** (colore primario + grafiche/righe opache a contrasto su dorso, polsino e manica della tuta, come la livrea blu/bianca del video di riferimento, con reazione corretta alle ombre dell'Halo).
  - Le mani restano **esclusivamente sulla monoposto del giocatore (`detailedCar === true`)** e con budget triangoli ottimizzato (zero impatto sui 60 FPS; 21 vetture AI invariate senza mani).

---

### 2. Vera Cinematica Inversa (IK) Avambracci in Sterzata & Micro-Vibrazioni (`DriverModel3D.js` / `CarModel3D.js`)
Risolvi l'attuale limite per cui `forearmGroup` ruota rigidamente in blocco col volante:
- **Guanti ancorati 1:1 a `steeringWheelGroup`:** i due guanti restano agganciati alle impugnature a ore 9 e 3 in coordinate locali del volante, così non si staccano mai dalle manopole né cambiando visuale (`Prima persona` ↔ `T-Cam`) né nelle curve strette a `90°–120°`.
- **IK Avambraccio (Polso → Gomito/Spalla fissa nell'abitacolo):**
  - Mantieni i punti spalla/gomito ancora fissi nel sistema di riferimento della scocca (`bodyGroup`, dietro e sotto la camera cockpit), mentre le estremità distali seguono i polsi su `steeringWheelGroup`.
  - Aggiorna ogni frame in `syncSteering()` l'orientamento, la lunghezza/estensione morbida e la **pronazione/supinazione** naturale di ciascun avambraccio (come nei tornanti a `00:01–00:02` e `00:15–00:16` di `mani.mp4`, dove il braccio sale e si inclina verso la propria spalla senza ruotare come un'asta rigida né compenetrare scocca, specchietti o Halo).
- **Micro-vibrazioni dinamiche differenziali (volante + mani):**
  - Applica un micro-shake visivo ad alta frequenza (`1–2 mm`, solo in presentazione dentro `CarModel3D.syncFromState()`, zero effetto sulla fisica) su `steeringWheelGroup` proporzionale a velocità, RPM elevati e passaggio sui cordoli (`kerb`), restituendo il feeling meccanico visto nel video.

---

### 3. Animazioni Naturali Dita su Pulsanti & Palette (Compatibili con gli Hook Esistenti)
Mantieni pienamente funzionanti tutti i collegamenti reali già attivi (`triggerSteeringAction` e `verify-step5-drivers.mjs`), rendendo il movimento dei pollici fluido e naturale come al secondo `00:19` (`DPLOY MODE 2`) di `mani.mp4`:
- **Prenotazione Pit Stop (`KeyP` / `'pit_request'`)** → pollice destro si solleva leggermente dall'incavo, raggiunge il pulsante/selettore superiore destro, esegue una pressione rapida (~`0.25–0.32s`) e torna in posizione di riposo senza disturbare la sterzata.
- **Cambio Mescola Pit Stop (`KeyT` / `'pit_compound'`)** → pollice sinistro sul pulsante superiore sinistro con curva naturale di estensione e rientro.
- **Cambio marcia (`'gear_up'` / `'gear_down'`)** → rapida flessione di indice/medio destro (salita) o sinistro (scalata) sulle palette posteriori.
- Mantieni `triggerSteeringAction(actionId)` ed esponi anche un alias pubblico `triggerButtonPress(side, buttonType)` su `DriverModel3D` mappato sugli stessi profili di animazione, pronto per futuri comandi (ERS, Brake Bias, Diff).

---

### 4. Verifica Finale & Controllo Visivo
1. Esegui `node scripts/verify-step4-cars.mjs` e `node scripts/verify-step5-drivers.mjs` (entrambi `PASS`, `0` regressioni su volanti/display/mani).
2. Esegui `npm.cmd run build` (`0` errori).
3. Avvia il dev server e verifica visivamente in browser (`Prima persona` su Monza, dritto + sterzata a sinistra/destra + pressione `P`/`T`) confrontando la silhouette e la posa delle mani con `TEST FOTO E VIDEO/mani.mp4`, confermando `0` errori console, nessuna compenetrazione con abitacolo/Halo e `>= 55–60 FPS`.
4. Aggiorna il grafo con `graphify update .` e riassumi i file modificati.
