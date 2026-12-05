Esegui la verifica automatica di **Fase 1** e **Fase 2** del `PIANO C` (non riscrivere la logica dell'IA salvo correggere eventuali bug emersi dai test):

1. **Audit Traiettorie Reali (Fase 1):**
   - Scrivi ed esegui uno script di validazione su tutte le 24 piste che controlli: sorgente usata (TUMFTM, OpenF1 o fallback), assenza di `NaN` in `vTarget`, rispetto dei margini `leftWidth`/`rightWidth` da parte di `lateralOffset`, e coerenza del segno di `lateralOffset` rispetto al lato interno delle curve (anti-inversione orario/antiorario).

2. **Telemetria Bot & Test Partenza (Fase 2):**
   - Esponi in `window.__F1_DEBUG__` (solo in `DEV`) i contatori: `fps`, `botCollisions`, `botOffTrack`, `activeOvertakes` e `avgLateralSpread`.
   - Esegui uno smoke test con Playwright su **Monza** e **Monaco** simulando i primi 20 secondi dalla partenza da fondo griglia (senza input del giocatore) e stampa il report numerico con FPS medi, collisioni in Curva 1 ed eventuali errori console.

Al termine lancia `npm.cmd run build` e riportami solo la tabella dei risultati.