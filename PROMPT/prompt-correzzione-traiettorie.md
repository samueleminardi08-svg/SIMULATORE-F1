Analizza il risultato dello smoke test della Fase 2 (`26` collisioni bot a Monza e `18` a Monaco nei primi 20 secondi) intervenendo su `BotController.js` e `Collisions.js`:

1. **Conteggio eventi reali vs tick per frame (`Collisions.js` / `WorldState.js`):**
   - Evita che un singolo contatto prolungato venga contato decine di volte ogni frame: aggiungi un cooldown per coppia di vetture (es. `0.5s`) per contare gli impatti distinti, separando eventuali sfregamenti laterali lievi dagli urti veri e propri.

2. **Anti-tamponamento in partenza e staccata Curva 1 (`BotController.js`):**
   - Nei primi 18 secondi di gara (traffico compatto allo start e prima staccata), aumenta il margine longitudinale di sicurezza rispetto all'auto davanti e vincola l'anticipo di frenata alla velocità relativa di chiusura (`closingSpeed`), così i bot in scia non tamponano chi frena prima.
   - Impedisci il rientro verso la traiettoria ideale finché il radar laterale rileva un'altra vettura affiancata entro la lunghezza dell'auto + margini di sicurezza.

3. **Verifica immediata:**
   - Riesegui `playwright-smoke.mjs` su **Monza** e **Monaco** e mostra la nuova tabella telemetrica puntando a `0` collisioni (o al massimo `1–2` contatti lievi) mantenendo `0` fuoripista e `>= 53 FPS`.
   - Al termine lancia `npm.cmd run build` e `graphify update .`.