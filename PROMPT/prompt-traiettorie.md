Implementa in modo coordinato le **traiettorie ideali reali dei circuiti**, una **nuova IA multi-agente con personalità per i bot** e la **Traiettoria Dinamica visiva per il solo giocatore** (stile F1 26), mantenendo stabili i **60 FPS** e senza alterare la fisica 1:1.

---

### 1. Base Dati: Estrazione e Mappatura delle Traiettorie Ideali Reali
- Consulta `https://github.com/TUMFTM/racetrack-database` (cartelle `racelines` e `tracks`) per ricavare le traiettorie a curvatura minima e i profili di percorrenza dei circuiti F1 disponibili, e usa `https://api.openf1.org/v1/location` per estrarre le traiettorie da giri reali di qualifica sui circuiti del calendario 2026 mancanti nel repo.
- Converti ogni traiettoria in una curva continua normalizzata rispetto alle spline 1:1 già presenti nel progetto (salvando per ogni campione: offset laterale ideale rispetto al centro pista, larghezza utile destra/sinistra e velocità target di percorrenza `v_target`).
- Questa struttura dati resta **sempre attiva in background** come riferimento matematico per la pista.

---

### 2. IA dei Bot: Traiettoria Ideale + Consapevolezza Spaziale + Personalità (Sempre Attiva)
I bot **non devono seguire tutti la stessa identica linea su un binario fisso**, altrimenti alla partenza e in gruppo si tamponerebbero. Questa logica deve restare **sempre attiva per tutti i bot** (indipendentemente dalle impostazioni visive del giocatore):
- **Traiettoria ideale come riferimento dinamico:** in aria pulita ogni bot tende a convergere verso la *racing line* ideale (punti di corda, ingressi e uscite realistiche), tramite un **offset laterale dinamico** fluido (interpolato con damping, mai a scatti) e sempre vincolato entro i margini reali dell'asfalto.
- **Gestione partenza, traffico e sorpassi (Anti-Crash):**
  - **Partenza e Curva 1:** allo spegnimento dei semafori, ogni bot mantiene inizialmente la propria corsia di griglia (destra/sinistra) ed esegue una convergenza progressiva verso la traiettoria ideale solo quando i sensori laterali confermano spazio libero.
  - **Sensori di prossimità (Radar 360° leggero):** ogni bot controlla distanza longitudinale e laterale dalle vetture vicine. Se un'auto è davanti e più lenta, calcola una linea alternativa interna o esterna per il sorpasso (e si affianca senza stringere contro il muretto se un'auto è già al suo fianco). Se lo spazio è chiuso in staccata, anticipa la frenata adattando la velocità a quella dell'auto che precede.
- **Personalità distinta per ogni pilota:** assegna a ciascun bot un profilo parametrizzato (`aggression`, `brakingSkill`, `apexPrecision`, `consistency`, `defenseSkill`) differenziato per pilota/scuderia:
  - Alcuni piloti staccano qualche metro più tardi e tentano l'attacco all'interno; altri sono più conservativi in ingresso ma più efficaci in trazione.
  - Introduci una leggera variabilità umana (basata su `consistency` e pressione ravvicinata) che genera piccole sbavature realistiche (es. un lieve largo in uscita o un piccolo bloccaggio) senza mai causare incidenti assurdi o tappi in pista.

---

### 3. Traiettoria Dinamica Visiva per il Giocatore (`DynamicRacingLine.js`) — Disattivabile nelle Impostazioni
Crea la guida visiva a terra **esclusivamente per la monoposto del giocatore** (visibile solo dalla camera del giocatore e non applicata ai bot):
- **Calcolo fisico in tempo reale:** ogni frame, nei prossimi 250 metri davanti alla monoposto del giocatore, calcola la distanza di frenata necessaria dalla velocità attuale `v_car` fino a ciascun punto successivo `i` della traiettoria ideale:
  `d_brake = (v_car^2 - v_target[i]^2) / (2 * a_frenata)`
- **Sfumatura continua Verde → Giallo → Rosso:** confronta la distanza reale lungo la pista con `d_brake` per colorare la striscia dal **Verde (`#00ff55`)** al **Giallo (`#ffcc00`)** fino al **Rosso (`#ff1e1e`)**, in modo che la zona rossa si allunghi dinamicamente se arrivi troppo veloce e torni verde mentre deceleri.
- **Rendering a 60 FPS:** crea una ribbon mesh larga `0.65m` aderente all'asfalto (`y = +0.025m`, `polygonOffset` attivo per evitare z-fighting) aggiornata tramite una `DataTexture` 1D (`needsUpdate = true` solo sul tratto visibile) con shader a chevron/trattini direzionali, bordi sfumati e fade-out morbido davanti al muso e oltre i 220m.
- **Toggle esclusivo nelle Impostazioni:** aggiungi nella sezione Impostazioni / Aiuti di guida il selettore **`Traiettoria Dinamica`** con 3 opzioni (`Off`, `Solo Curve`, `Completa`) che controlla **unicamente** la visualizzazione della striscia verde/gialla/rossa del giocatore. Quando è impostata su `Off`, nascondi la ribbon mesh e salta l'aggiornamento della `DataTexture` per risparmiare risorse, lasciando intatta l'IA dei bot.

---

### Verifica Finale
- Esegui `npm.cmd run build` per confermare l'assenza di errori di compilazione.
- Aggiorna il grafo con `graphify update .`.
- Riassumi i parametri delle personalità bot e indica dove regolare la soglia di frenata della traiettoria dinamica se servisse calibrarla.