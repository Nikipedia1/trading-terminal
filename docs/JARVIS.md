# JARVIS · NACS Labs Agent

Assistente AI nella **rail sinistra** del terminale.

## Avvio

- Pulsante laterale con **orb 3D** oppure **Ctrl+Shift+L**
- Campo in basso: **🎤** · testo · **TTS** · **Run**
- L’orb cambia colore: oro idle · blu thinking · verde listening

## Comandi

| Comando | Effetto |
|---------|---------|
| `help` | Elenco |
| `analizza` / `analizza ETHUSDT` | TA + SMC |
| `prezzo` / `prezzo BTCUSDT` | Desk o Binance |
| `briefing` | Watchlist |
| `notizie` | Feed RSS |
| `cerca <query>` | Ricerca web **gratuita** (DuckDuckGo + Wikipedia); opzionale Serper/Tavily |
| `leggi https://…` | Pagina pubblica |
| `size entry X stop Y` | Position size |
| memoria / watchlist / alert | Persistenza locale |
| `apri <pannello>` | Widget desk |

## Ricerca web

**Senza chiavi (default):**
- DuckDuckGo Instant Answer
- Wikipedia OpenSearch + summary

**Opzionali (miglior qualità Google):**
```
SERPER_API_KEY=...
TAVILY_API_KEY=...
```

## Voce

Web Speech API (Chrome/Edge): microfono + TTS.

## 3D

`JarvisOrb3D` (Three.js) nell’header della rail — non è l’HUD completo Python (globe/candles 3D desktop), ma l’avatar reattivo integrato nel terminale web.

## File

```
src/ui/TradingChatRail.tsx
src/ui/JarvisOrb3D.tsx
src/analysis/aiDesk/jarvis*.ts
functions/api/jarvis/search.ts
functions/api/jarvis/fetch-url.ts
```
