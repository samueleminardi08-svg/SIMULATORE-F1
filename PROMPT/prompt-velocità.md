# Specifiche Tecniche e Fisiche Veicoli

Usa questi parametri esatti per configurare la fisica, le prestazioni e il bilanciamento delle tre categorie di veicoli nel gioco. Tutti i valori sono fissi (nessun range).

## Tabella Riepilogativa

| Parametro | Formula 1 | WEC (Hypercar) | GT3 |
| :--- | :--- | :--- | :--- |
| **Velocità massima** | 345 km/h | 330 km/h | 285 km/h |
| **Accelerazione 0–100 km/h** | 2.6 s | 3.0 s | 3.2 s |
| **Accelerazione 0–200 km/h** | 4.8 s | 7.0 s | 9.8 s |
| **Numero di marce** | 8 | 7 | 6 |
| **Tempo di frenata (200–0 km/h)** | 1.9 s | 2.8 s | 3.4 s |
| **Spazio di frenata (200–0 km/h)** | 60 m | 82 m | 105 m |
| **Decelerazione di picco** | 5.2 G ($51.0\text{ m/s}^2$) | 3.2 G ($31.4\text{ m/s}^2$) | 2.0 G ($19.6\text{ m/s}^2$) |
| **Decelerazione base (bassa velocità)** | $36.0\text{ m/s}^2$ | $23.0\text{ m/s}^2$ | $18.5\text{ m/s}^2$ |
| **Peso** | 768 kg | 1030 kg | 1300 kg |
| **Potenza** | 1000 CV | 680 CV | 580 CV |
| **ABS** | No | No | Sì |

---

## Dettagli di Implementazione per Categoria

### 1. Formula 1
* **Velocità massima:** 345 km/h
* **Accelerazione 0–100 km/h:** 2.6 s
* **Accelerazione 0–200 km/h:** 4.8 s
* **Marce:** 8 (+ retromarcia)
* **Frenata (200–0 km/h):** 1.9 s (60 m)
* **Decelerazione:** $36.0\text{ m/s}^2$ a bassa velocità, fino a $51.0\text{ m/s}^2$ ad alta velocità grazie al carico aerodinamico.
* **Comportamento:** Nessun ABS. Richiede modulazione del freno al calare della velocità per evitare il bloccaggio delle ruote.

### 2. WEC (Hypercar)
* **Velocità massima:** 330 km/h
* **Accelerazione 0–100 km/h:** 3.0 s
* **Accelerazione 0–200 km/h:** 7.0 s
* **Marce:** 7 (+ retromarcia)
* **Frenata (200–0 km/h):** 2.8 s (82 m)
* **Decelerazione:** $23.0\text{ m/s}^2$ a bassa velocità, fino a $31.4\text{ m/s}^2$ ad alta velocità.
* **Comportamento:** Nessun ABS. Peso maggiore rispetto alla F1, staccate più lunghe e spinta progressiva sopra i 190 km/h.

### 3. GT3
* **Velocità massima:** 285 km/h
* **Accelerazione 0–100 km/h:** 3.2 s
* **Accelerazione 0–200 km/h:** 9.8 s
* **Marce:** 6 (+ retromarcia)
* **Frenata (200–0 km/h):** 3.4 s (105 m)
* **Decelerazione:** $18.5\text{ m/s}^2$ a bassa velocità, fino a $19.6\text{ m/s}^2$ ad alta velocità.
* **Comportamento:** Dotata di ABS da gara. Frenata costante e prevedibile anche al 100% di pressione sul pedale.