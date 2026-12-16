# JARVIS · NACS Labs Agent

Assistente AI nella **rail sinistra** del terminale.

## Avvio

- Pulsante **J / AGENT** oppure **Ctrl+Shift+L**
- Campo in basso: **🎤 microfono** · testo · **TTS** · **Run**

## Comandi

| Comando | Effetto |
|---------|---------|
| `help` | Elenco comandi |
| `analizza` / `analizza ETHUSDT` | TA + SMC |
| `prezzo` / `prezzo BTCUSDT` | Desk o Binance |
| `briefing` | Watchlist |
| `notizie` / `notizie bitcoin` | Feed `/api/news` |
| `cerca <query>` | **Ricerca web** (Serper/Tavily) |
| `leggi https://…` | Testo pagina pubblica |
| `size entry X stop Y [risk Z]` | Position size |
| `ricorda` / `dimentica` / `mostra memoria` | Memoria locale |
| `watchlist` / aggiungi|togli | Watchlist |
| `alert SIMBOLO above\|below PREZZO` | Avvisi (poll 45s) |
| `apri <pannello>` | Apre widget desk |

## Voce

- **🎤**: riconoscimento vocale (Web Speech API — Chrome/Edge consigliati; serve permesso microfono)
- **TTS**: legge ad alta voce l’ultima risposta agent/ai
- Lingua default: `it-IT`

## Ricerca web (Cloudflare secrets)

Imposta almeno una chiave nei **Settings → Environment variables / Secrets** del progetto Pages:

```
SERPER_API_KEY=...     # google.serper.dev (consigliato)
TAVILY_API_KEY=tvly-... # opzionale / fallback
```

Endpoint:

- `POST /api/jarvis/search` `{ "query": "...", "topic": "general|news|finance" }`
- `POST /api/jarvis/fetch-url` `{ "url": "https://..." }`

Senza secret, `cerca …` risponde con messaggio di configurazione mancante.

## Architettura

```
src/ui/TradingChatRail.tsx
src/analysis/aiDesk/jarvisAgent.ts
src/analysis/aiDesk/jarvisTools.ts
src/analysis/aiDesk/jarvisMarket.ts   # Binance + news + search client
src/analysis/aiDesk/jarvisMemory.ts
src/analysis/aiDesk/jarvisVoice.ts    # STT/TTS browser
functions/api/jarvis/search.ts
functions/api/jarvis/fetch-url.ts
```

## Sicurezza

- Nessun ordine reale dalla rail
- `fetch-url` blocca localhost / IP privati
- Analisi = supporto decisionale, non consulenza finanziaria
