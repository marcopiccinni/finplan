# FinPlan

Gestore di finanze personali self-hosted (React + Express + SQLite), pensato per girare in Docker.

## Funzionalità
- **Overview** e **Statistiche** (pivot per categoria / sottocategoria / nome).
- **Entrate / Uscite** con categorie, sottocategorie facoltative, nome e note modificabili.
- **Regole di assegnazione**: da una descrizione bancaria assegnano automaticamente categoria, sottocategoria, nome e nota; riapplicabili ai movimenti esistenti con anteprima.
- **Import / Export**: import estratti conto Excel (formato standard Dare/Avere o BPer), export CSV e backup JSON.
- **Spese condivise** (stile Splitwise): persone, eventi, spese con ripartizione mista (parti uguali, quote, percentuali, importi esatti, più pagatori), saldi anche parziali, modalità semplificata o diretta, riepiloghi per persona e "solo con me".
- Salvadanaio, spese ricorrenti, stime future, calcolatore.

## Avvio con Docker
```bash
cp .env.example .env      # facoltativo, vedi commenti nel file
docker compose up -d --build
```
L'app è su `http://<host>:3000` (porta configurabile con `HOST_PORT`).
Il database viene salvato in `./data/finance.db` (volume, escluso da git).

## Dati di esempio
Per provare l'app con dati **finti**:
- imposta `SEED_DEMO=true` nel `.env` (popola il DB solo se vuoto), oppure
- copia il database di esempio: `cp examples/finance.example.db data/finance.db`

Il DB di esempio si rigenera con `node server/scripts/seed-demo.js examples/finance.example.db`.

## Sviluppo locale
1. Server: `cd server && npm install && npm start`
2. Client: `cd client && npm install && npm run dev`
