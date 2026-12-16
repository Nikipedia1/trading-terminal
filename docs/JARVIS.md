# JARVIS · NACS Labs Agent

Assistente AI integrato nella **rail sinistra** del terminale (`TradingChatRail`).

## Avvio

- Pulsante laterale **J / AGENT** oppure **Ctrl+Shift+L**
- Campo in basso sempre visibile → **Run**

## Comandi

| Comando | Effetto |
|---------|---------|
| `help` | Elenco comandi |
| `analizza` / `analizza ETHUSDT` | TA + SMC (+ liquidità se simbolo desk) |
| `prezzo` / `prezzo BTCUSDT` | Quotazione desk o Binance public |
| `briefing` | Watchlist / simbolo attivo |
| `notizie` / `notizie bitcoin` | Feed `/api/news` |
| `size entry 100 stop 95 risk 1` | Position size dal capitale in memoria |
| `ricorda capitale 25000 EUR` | Memoria locale |
| `dimentica capitale` | Rimuove fatto |
| `mostra memoria` | Stampa facts + watchlist |
| `aggiungi alla watchlist ETHUSDT` | Watchlist |
| `watchlist` | Lista |
| `alert BTCUSDT above 100000` | Avviso prezzo |
| `check alert` / `lista avvisi` | Controllo / elenco |
| `apri orderbook` / `livetv` / … | Apre pannelli desk |

Gli avvisi vengono controllati ogni **45 secondi** mentre la rail è aperta (prezzo desk o fetch Binance).

## Architettura

```
src/ui/TradingChatRail.tsx          UI + poll avvisi
src/analysis/aiDesk/jarvisAgent.ts  routing comandi / LLM opzionale
src/analysis/aiDesk/jarvisTools.ts  tool operativi
src/analysis/aiDesk/jarvisMarket.ts Binance public + /api/news
src/analysis/aiDesk/jarvisMemory.ts localStorage (facts, watchlist, alerts)
src/analysis/aiDesk/taEngine.ts     analisi tecnica desk
src/analysis/aiDesk/smcEngine.ts    SMC
src/analysis/aiDesk/liquidityEngine.ts
src/analysis/aiDesk/aiApi.ts        provider LLM utente (sessionStorage)
```

## Dati

- **Desk attivo**: candele, ticker, order book, trades dello store
- **Crypto off-desk**: `data-api.binance.vision` (nessuna API key)
- **News**: endpoint Pages `/api/news`
- **Memoria**: solo browser (`localStorage`), non sincronizzata sul server

## LLM esterno (opzionale)

Se in impostazioni AI è configurato un provider ≠ `local`, le richieste generiche passano da `callAiChat` con contesto TA/SMC/liquidità + memoria.

## Sicurezza / limiti

- Nessun ordine reale da questa rail
- Analisi = supporto decisionale, non consulenza finanziaria
- Il pacchetto Python CLI (voce, HUD 3D, Serper, broker paper) resta separato per uso desktop locale
