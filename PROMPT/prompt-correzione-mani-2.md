Rifinisci esclusivamente braccia, guanti, cinematica IK, presa delle dita e materiali del pilota in visuale cockpit (`Prima persona` e `Onboard / T-Cam`) per eliminare i difetti emersi nel test in pista, mantenendo stabili i **60 FPS** e **senza alterare la fisica 1:1** (dita ferme in presa statica sul volante, nessuna animazione di pressione pulsanti o cambiate):

---

### 1. Correzione Cinematica IK, Postura F1 e Sterzata (`DriverModel3D.js` / `CarModel3D.js`)
- **Stop braccio davanti al display OLED e all'Halo in sterzata:** in `DRIVER_COCKPIT_RIG` abbassa `shoulderY` e calibra l'inviluppo del gomito (`elbowMinY`, `elbowMaxY`, `elbowMaxAbsX`) insieme al pole vector `_ikPole` dentro `solveSingleArm`, portando spalle e gomiti **ben al di sotto del bordo inferiore del volante** (postura sdraiata reale F1, gomiti bassi e larghi verso i fianchi interni della monoscocca e mai verso l'alto, evitando che il clamp finale del gomito spezzi o appiattisca la lunghezza del braccio).
- **Escursione sterzata a `±100°` con soft-saturation (`CarModel3D.js`):** porta `VISUAL_WHEEL_STEER_CONFIG.maxSteeringWheelRad` a `1.745` rad (`±100°`) e applica una curva progressiva dolce (*soft-saturation* verso il finecorsa al posto del clamp secco), così anche nei tornanti stretti l'avambraccio ruota **basso davanti al piantone** senza coprire il display OLED né salire verso il pilone dell'Halo.
- **Continuità in `Onboard / T-Cam`:** preserva e calibra `adaptiveShoulderZ` in `solveSingleArm` affinché anche dalla camera sopra l'airbox le braccia si raccordino pulitamente dentro l'abitacolo sotto il casco standard senza attraversare la scocca o i lati del cockpit.

---

### 2. Presa Chiusa delle Dita sul GLB e Polso Rigido (`DriverModel3D.js`)
- **Chiusura statica delle dita sul volante (`f1_racing_gloves.glb`):** il modello Blender caricato da `mountRiggedGloveFromTemplate` presenta attualmente le dita aperte e mappa solo pollice, indice e medio. Estendi il mapping/controllo ossa a **tutte le 5 dita** (pollice, indice, medio, anulare, mignolo — tutte le falangi disponibili nel GLB) e applica in codice una posa statica di presa chiusa a ore 9 e 3: le 4 dita devono avvolgere saldamente il retro delle impugnature laterali e i pollici poggiare sul fronte vicino ai rotori superiori, senza mai compenetrare corona o selettori durante la rotazione.
- **Eliminazione effetto "tubo di gomma" al polso:** irrigidisci il comportamento del polso attorno a `wristCuff` / socket del polsino (e nei pesi di skinning del fallback procedurale) così che il guanto resti solidale e ben sagomato attorno alla manopola anche a `90°–100°` di sterzata, distribuendo la pronazione/supinazione lungo l'avambraccio verso il gomito anziché torcere in modo innaturale il polso.

---

### 3. Materiale Nomex Opaco sul Percorso GLB/Studio (`DriverModel3D.js`)
- **Zero effetto plastica/vinile sotto il sole:** nei rami `studioMap` di `syncGloveMaterial` e `syncSleeveMaterial` (attivi quando `f1_racing_gloves.glb` è caricato), allinea guanti e maniche a una resa da tessuto tecnico Nomex opaco impostando `roughness: 0.90`, `metalness: 0.0`, `envMapIntensity <= 0.30` e azzerando (o riducendo al minimo) `emissiveIntensity`, mantenendo intatte le livree dedicate per tutte le 11 scuderie e i dettagli di cuciture/palmo scamosciato.

---

### 4. Micro-vibrazioni Dinamiche (Solo Verifica, Non Alterare)
- Mantieni invariato il profilo già calibrato in `VISUAL_STEERING_VIBRATION_CONFIG` (`CarModel3D.js`: micro-vibrazione fine ad alta velocità/RPM `<= 1.0 mm`, scossone sui cordoli `~1.9 mm` con micro-roll `±0.35°`, clamp `<= 2.35 mm`), verificando soltanto che volante e mani in presa restino perfettamente solidali e il display OLED leggibile.

---

### Verifica Finale
- Esegui `npm.cmd run build` per confermare zero errori di compilazione.
- Aggiorna il grafo con `graphify update .` e riporta brevemente le modifiche apportate ai parametri IK, alla posa delle dita del GLB, al polso e ai materiali `studioMap`.
