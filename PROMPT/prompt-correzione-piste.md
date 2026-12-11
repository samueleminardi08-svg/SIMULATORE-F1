Esegui un audit geometrico e altimetrico completo su **tutte le 24 piste** del simulatore confrontandole con i tracciati reali F1, individua tutti i circuiti con errori o deformazioni e correggili in modo mirato mantenendo **60 FPS** e piena compatibilità con fisica, pit-lane e traiettorie AI.

### 1. Acquisizione Dati Reali (Tutte le Piste)
- **Planimetria 2D completa:** scarica il dataset GeoJSON ufficiale contenente tutti i circuiti F1 da `https://raw.githubusercontent.com/bacinger/f1-circuits/master/f1-circuits.geojson` e abbina ogni feature alle nostre 24 piste.
- **Altimetria 3D, sopraelevazioni e sottopassi:** verifica i profili verticali tramite `https://api.openf1.org/v1/location` e i vincoli reali dei tracciati (in particolare punti critici come il sottopasso/cavalcavia a otto di **Suzuka**, Eau Rouge/Raidillon a **Spa**, Curva 1 di **Austin**, salite/discese di **Monaco** e **Interlagos**, e paraboliche/banking di **Zandvoort** e **Jeddah**).

### 2. Audit Automatico su Tutte le 24 Piste (Approccio Delta)
- Scrivi ed esegui uno script di diagnostica locale che confronti ciascuna delle 24 piste con il corrispondente tracciato reale normalizzato (scala, rotazione e linea del traguardo allineate), controllando:
  1. **Fedeltà planimetrica:** curve invertite, chicane deformate o proporzioni errate dei settori rispetto al GeoJSON.
  2. **Chiusura del loop e continuità (`C1/C2`):** giunzioni inizio/fine disallineate, spigoli bruschi o auto-intersezioni errate.
  3. **Profilo altimetrico e banking:** salti verticali anomali, quota insufficiente nei sottopassi (es. Suzuka) o inclinazioni incoerenti.
  4. **Elementi accessori:** cordoli, muretti/barriere (eventuali varchi), raccordi pit-lane, zone DRS/settori e traiettorie AI fuori pista.
- Stampa una **tabella riepilogativa** delle 24 piste indicando quali sono già corrette e quali presentano anomalie da sistemare.

### 3. Correzione Mirata dei Soli Tracciati Difettosi
- **Non modificare le piste che superano l'audit senza errori.**
- Su ogni pista in cui emergono difetti, correggi spline/waypoint, quote `Y`, cordoli, muretti, pit-lane, settori e traiettorie AI garantendo raccordi fluidi e zero compenetrazioni.

### 4. Verifica Finale
- Riesegui lo script di audit su tutte le 24 piste, la build e la suite di test/diagnostica (`0` errori, `60 FPS` stabili).
- Cattura screenshot di controllo (mappa dall'alto e vista in pista nel punto corretto) **esclusivamente per le piste che hai modificato** per confermare visivamente la correzione.
- Aggiorna il grafo con `graphify update .` e riporta l'elenco dettagliato di ogni pista corretta e delle relative modifiche.