# PIANO B *(ex PIANO MODIFICHE PRE STEP 3)*

## Obiettivo
Eseguire integralmente le 5 macro-richieste di [prompt-modifiche-random.md](../PROMPT/prompt-modifiche-random.md):
1. Rimozione completa (UI + codice) del sistema soldi/valuta e upgrade/garage, più rimozione solo grafica di `"meteo carriera..."`.
2. Ciclo di vita completo della Carriera (Avvio esplicito, Blocco Scuderia in corso, Reset con conferma, Storico Carriere concluse con anteprima simulata).
3. Sezione **Stanza dei Trofei 3D (Museo Luminoso)** con Corridoio dei Piedistalli (Coppa del Mondo FIA), Sala Muro Trofei 24 GP su 3 scaffali con targhette (Griglia + Arrivo + Premi F1) e indicazione esplicita della scuderia vincitrice nello Storico.
4. `TEAM SELECT` dentro una **stanza 3D dark-luxury** con pareti poligonali 3D sfaccettate tinte sul colore della scuderia e rimozione dei 2 tasti sotto i piloti.
5. `TRACK SELECT` con pannello ampio sulla sinistra diviso orizzontalmente in due metà (grande riquadro mappa pista in alto + dati tecnici e record in basso) e lato destro libero per la vista della pista 3D sullo sfondo.

---

## Decisioni Confermate

- **Rimozione totale Upgrade/Economia:** eliminati `CarSpecs.js`, `Auto Base / Auto MAX` (Prove Libere), `Bonus Carriera €` (Impostazioni → Fisica) e tutta la sezione `GARAGE & UPGRADE`, il cui slot di navigazione viene riutilizzato per **`TROFEI & STORICO`**.
- **Ciclo di vita Carriera:** **1 Carriera = 1 Stagione completa (24 GP)**. Dopo `R24` la Carriera si conclude e viene archiviata nello **Storico Carriere**; **Reset Carriera** (con modale di conferma) cancella la stagione attiva senza salvarla nello storico.
- **Blocco Scuderia:** con Carriera attiva, la scuderia Carriera è bloccata (Home e Profilo), mentre `TEAM SELECT` rimane utilizzabile per scegliere scuderia/pilota nelle modalità **Sessione Rapida / Prove Libere / Multiplayer**.
- **Set Ufficiale F1 Completo:** *Pirelli Pole Position Award* (Qualifiche Q3), Podio GP `1°/2°/3°`, *DHL Fastest Lap Award* (Giro Veloce Gara) e Titoli Mondiali FIA `WDC` / `WCC` a fine stagione.
- **Showroom 3D:** Stanza **Dark-Luxury Poligonale 3D** in `TEAM SELECT` (pavimento scuro riflettente + anello LED + pareti poligonali 3D sfaccettate tinte col colore scuderia); **Showroom Museo Chiaro** nella **Stanza Trofei 3D** (pannelli bianco perla satinato, profili verticali neri minimalisti, lucernari 3×2 e cemento architettonico PBR).
- **`TRACK SELECT`:** pannello sulla sinistra (sotto titolo GP, sopra carosello) diviso in due metà: mappa grande `"PISTA"` nella metà superiore + statistiche/record/CTA nella metà inferiore, lasciando la destra libera per la pista 3D.

---

## Flusso Stati Carriera (`v3`)

```mermaid
flowchart LR
  NS["Carriera NON AVVIATA<br/>(Scelta Scuderia + Preset libera)"] -->|"Click INIZIA CARRIERA"| ACT["Carriera ATTIVA (R01..R24)<br/>Scuderia BLOCCATA"]
  ACT -->|"Fine GP R01..R23"| ACT
  ACT -->|"Reset Carriera + Conferma"| NS
  ACT -->|"Fine GP R24 (Abu Dhabi)<br/>Calcolo Titoli FIA WDC/WCC"| HIST["Archiviata in STORICO CARRIERE<br/>(24 GP, Griglia/Arrivo, Trofei)"]
  HIST --> NS
```

---

## Stato Avanzamento Step

- **Step 1 — Rimozione Sistema Soldi, Upgrade & `CarSpecs.js` + Pulizia Grafica `"meteo carriera..."`:** **COMPLETATO** (`CarSpecs.js` eliminato, fisica normalizzata a `1.0×`, `skyPresetId: 'random'` preservato).
- **Step 2 — Carriera `v3`, Premi Reali F1 & Storico Carriere:** **COMPLETATO** (`src/career/F1Awards.js`, `src/career/CareerStorage.js` v3, `playerGridPosition` propagato da `WorldState.js` → `main.js` → `HudOverlay.js`).
- **Step 3 — UI Home Carriera, Blocco Scuderia, Reset & Stanza dei Trofei 3D (Museo Luminoso):** **COMPLETATO** (`scripts/blender/build_f1_trophies.py`, 8 modelli PBR `.glb` in `public/assets/3d/models/trophies/`, `src/rendering/TrophyMuseumScene3D.js`, `SceneManager.js`, `MenuManager.js`, `index.html`, `main.js`).
- **Step 4 — `TEAM SELECT` Stanza 3D Dark-Luxury con Pareti Poligonali + Pulizia 2 Tasti Piloti:** **COMPLETATO** (`src/rendering/GarageScene3D.js`, `src/rendering/SceneManager.js`, `src/ui/MenuManager.js`, `index.html`).
- **Step 5 — `TRACK SELECT` Pannello Sinistra a 2 Metà (Mappa Grande Sopra + Dati Sotto):** **COMPLETATO** (`index.html`, `src/ui/MenuManager.js`, `src/rendering/SceneManager.js`).
