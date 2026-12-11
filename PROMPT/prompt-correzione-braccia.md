Esegui lo **Step 1 (Blender 5.3 Asset Pipeline)** del piano partendo dalla mesh anatomica del braccio destro attualmente aperta in scena su Blender (con origin al gomito e orientamento verticale lungo -Z).

Esegui tramite Blender MCP questi passaggi in ordine:
1. **Pulizia, Bake & Ottimizzazione 60 FPS:**
   - Centra/riallinea la mesh e fai il bake dei dettagli muscolari e delle pieghe su una **Normal/AO Map** (`1024x1024`).
   - Applica un **Decimate / Remesh pulito** portando il singolo braccio a **~4.500–6.000 triangoli** (~9.000–12.000 totali per la coppia L/R) per garantire **60 FPS** stabili in WebGL.
2. **Vestizione F1 (Guanto Nomex + Polsino + Manica Tuta) & UV 11 Scuderie:**
   - Modella sopra la superficie anatomica di mano e braccio il **guanto F1 imbottito** (distinguendo materiale palmo scamosciato `glove_palm` e dorso Nomex `glove_dorsal` con cuciture esterne FIA), il **polsino elasticizzato sovrapposto** (senza fessure in rotazione) e la **manica della tuta** fino alla spalla/deltoide.
   - Crea una **mappa UV dedicata e pulita** compatibile con le texture dinamiche delle 11 scuderie (incluso il guanto Ferrari bianco con polsino/manica rossa del riferimento Leclerc Monaco).
3. **Posa di Presa & Rigging Completo (Destro + Specchiatura Sinistro):**
   - Costruisci l'armatura completa per il braccio destro (`Shoulder`, `Elbow`, `Forearm1`, `Forearm2`, `Wrist`, `WristCuff` + 5 dita × 3 falangi: `ThumbBase/Mid/Tip`, `IndexBase/Mid/Tip`, `MiddleBase/Mid/Tip`, `RingBase/Mid/Tip`, `PinkyBase/Mid/Tip`) con *weight painting* continuo sul polsino per reggere rotazioni fino a **±170°** senza strozzature.
   - Piega le 4 dita dietro l'impugnatura a ore 9:15 e appoggia il pollice in modo naturale sull'incavo superiore/anteriore (zero compenetrazioni).
   - Specchia mesh e armatura sull'asse X (`F1ArmLeft_Armature` / `F1GloveLeft_Armature`), applicando scala e ricalcolando le normali esterne.
4. **Verifica Viewport & Export Draco GLB:**
   - Cattura uno screenshot della viewport di Blender (vista frontale + dettaglio presa guanto) per verificare silhouette, topologia e polsino.
   - Esporta in GLB, comprimi con Draco in `public/assets/3d/drivers/f1_racing_gloves.glb` e aggiorna `public/assets/3d/manifest.json`.