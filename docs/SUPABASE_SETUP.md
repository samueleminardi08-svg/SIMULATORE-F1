# Guida Rapida: Collegare Supabase (Account Multi-PC & Classifica Mondiale Top 20)

Il simulatore funziona già out-of-the-box in modalità **Locale / Multi-Account** (per testare subito tutte le funzionalità su questo computer).  
Per sincronizzare gli account tra **computer diversi via Internet** e attivare la **Classifica Mondiale Top 20** condivisa tra tutti i giocatori, bastano 2 minuti su Supabase (piano gratuito):

## 1. Crea un progetto Supabase gratuito
1. Vai su [https://supabase.com](https://supabase.com) e crea un account gratuito.
2. Clicca **New Project**, scegli un nome (es. `f1-2026-sim`) e la regione più vicina (es. `eu-central-1` Francoforte).

## 2. Abilita il Login immediato con Username + Password
1. Nel menu laterale di Supabase vai su **Authentication → Providers → Email**.
2. Disattiva **Confirm email** e premi **Save** (così i giocatori accedono subito con solo Username e Password senza dover confermare link email).

## 3. Crea le tabelle e la Classifica Top 20
1. Apri **SQL Editor → New query** nel pannello Supabase.
2. Copia tutto il contenuto di [`supabase/schema.sql`](../supabase/schema.sql), incollalo nell'editor e premi **Run**.
3. Verifica che compaia `Success. No rows returned`.

## 4. Collega URL e Anon Key al gioco
Trovi **Project URL** e **anon public key** in **Project Settings → API**. Hai due opzioni:

### Opzione A — File `.env` (consigliato per build / GitHub Pages)
Crea un file `.env` nella root del progetto (non va committato se contiene chiavi private; la `anon` key è pubblica per design e protetta da Row Level Security):
```env
VITE_SUPABASE_URL=https://tuoprogetto.supabase.co
VITE_SUPABASE_ANON_KEY=la-tua-anon-public-key
```
Poi riesegui `npm run dev` o `npm run build`.

### Opzione B — Direttamente dentro il gioco (senza ricompilare)
1. Apri il menu **Profilo Pilota** (in alto a destra).
2. Espandi **Configurazione Server Cloud (Supabase)**.
3. Incolla `Project URL` e `Anon Public Key` e premi **Salva & Connetti**.

Da quel momento tutti i giocatori che accedono con il proprio `Username + Password` troveranno Carriera, Trofei, Record Pista, Impostazioni, Libreria Telemetrie e la Classifica Mondiale Top 20 sincronizzati automaticamente su qualsiasi computer!
