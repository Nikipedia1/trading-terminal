# Integrazione della heatmap order book nel terminale

## Prompt da incollare in Grok
Allega anche i file `orderflow-heatmap.js`, `index.html`, `test.js` e `verify-live.js`.

```
Devi integrare nel mio terminale di trading il modulo allegato orderflow-heatmap.js
(heatmap di liquidità dell'order book, JavaScript senza dipendenze).

Prima di scrivere codice:
1. Chiedimi che stack usa il terminale (React, Vue, Electron, Python/Qt, altro),
   quale exchange e mercato uso (spot o futures) e i file in cui va inserito il pannello.

Regole:
2. Non riscrivere il modulo: importalo e usa la sua API. Se serve modificarlo, mostrami prima il diff.
3. Esegui "node test.js" (devono passare 13 test su 13) e "node verify-live.js BTCUSDT 120"
   (deve terminare con ESITO: SUPERATO). Se non puoi eseguirli, dillo chiaramente e chiedimi di farlo.
   Non dichiarare mai superato un test che non hai eseguito.
4. In produzione l'opzione demo deve restare 'never'.
5. Nessun ordine può partire da un clic sulla heatmap senza conferma. Se l'evento ha live=false,
   non usare il prezzo. Prima dell'invio ricontrolla getStatus().live.
5b. Non cambiare la grafica di base: con le opzioni predefinite deve restare identica al file originale.
6. Il pannello deve avere un'altezza definita; chiama destroy() quando viene chiuso.
7. Per futures o altri exchange NON cambiare solo l'URL: scrivi un provider nuovo secondo il contratto
   descritto in testa al modulo. I futures Binance usano una regola di sequenza diversa (campo pu).
8. Se il terminale non è web, proponi una WebView e spiegami i limiti prima di procedere.
```

## Uso base
```html
<div id="pannello" style="height:600px"></div>
<script src="orderflow-heatmap.js"></script>
<script>
const heatmap = OrderflowHeatmap.create(document.getElementById('pannello'), {
  symbol: 'ETHUSDT',
  persistKey: 'heatmap-1',                 // salva le impostazioni dell'utente
  onPrice:  d => { if (d.live) console.log(d.symbol, d.price); },
  onStatus: s => console.log(s.state, s.detail),
  onTrade:  t => {}
});
</script>
```

API: `setSymbol(s)`, `setOptions(obj)`, `getOptions()`, `getStatus()`, `pause(bool)`, `center()`, `reconnect()`, `destroy()`.
Esiste anche l'evento DOM `orderflow:price`.

## Personalizzazione
Tutto si cambia da codice. Quasi tutto anche dal pulsante **Impostazioni** (o tasto destro sul grafico),
con esportazione e importazione in JSON.

| Gruppo | Chiavi |
|---|---|
| Generale | `symbol`, `symbols`, `demo` (`never`, `fallback`, `always`), `fallbackMs`, `maxFps`, `persistKey` |
| `data` | `slotMs`, `historyMinutes`, `levels`, `tickSize` (0 = stimato dal book) |
| `view` | `columnMs`, `group`, `rowHeight`, `colWidth`, `rangePct`, `contrast`, `percentile`, `gamma`, `followPrice`, `rightGapPct` |
| `bubbles` | `show`, `minRatio`, `size`, `maxRadius`, `style` (`sphere`, `flat`, `ring`) |
| `panels` | `toolbar`, `dom`, `domWidth`, `volume`, `volumeHeight`, `cvd`, `bidAsk`, `lastPrice`, `timeGrid`, `crosshair`, `axisWidth` |
| Aspetto | `theme` (`bookmap`, `inferno`, `chiaro`, `daltonici`), `colors` (inclusa la scala `heat`), `font` |
| Lingua | `locale`, `timeZone`, `labels` (testi di pulsanti e avvisi del grafico) |

Alcuni testi (stato connessione e nomi nel pannello impostazioni) sono scritti in italiano nel codice.
`demo` si imposta solo alla creazione o con `setOptions` da codice, non da JSON importato.

Parametri della connessione:
```js
provider: OrderflowHeatmap.providers.binance({ staleMs: 15000, limit: 5000, rest: '...', stream: '...' })
```

## Feed personalizzato
```js
const mioFeed = (symbol, emit) => {
  const bids = new Map(), asks = new Map();   // prezzo -> quantità (numeri)
  let ok = false;
  // ...aggiorna le mappe; emit.status('live','mio feed'); emit.trade({ price, qty, side: 'buy' });
  return { book: () => ok ? { bids, asks } : null, close() {} };
};
OrderflowHeatmap.create(el, { provider: mioFeed, data: { tickSize: 0.25 } });
```
Il provider è responsabile di sequenza, riconnessione e rilevamento del feed fermo.

## Affidabilità: cosa è coperto e cosa no
Coperto da test con feed simulato: sincronizzazione snapshot e aggiornamenti, snapshot vecchio, buco di
sequenza, feed muto, book incrociato, limite richieste (429), simbolo errato, chiusura del server.

Non verificato: comportamento sul mercato reale, prestazioni su molte ore, più pannelli insieme.

Limiti strutturali:
- Solo Binance spot. Lo storico parte dall'apertura e si perde ricaricando o cambiando simbolo.
- Lo snapshot ha un numero limitato di livelli: lontano dal prezzo la liquidità può essere incompleta.
- Un feed fermo viene rilevato dopo `staleMs` (10 s di default): in quell'intervallo l'ultimo book resta visibile.
- La liquidità in attesa può essere cancellata in qualsiasi momento (anche per spoofing).
- `tickSize` è stimato: per precisione impostalo dal valore ufficiale del simbolo.
- Con la scheda in background il browser può rallentare i timer e lasciare buchi.

## Funzioni aggiunte (tutte spente di default, grafica base invariata)
Si attivano da **Impostazioni**, con `setOptions`, con `preset('completo')` oppure aprendo `index.html#full`.

| Funzione | Opzione | Note |
|---|---|---|
| Muri, ritiri e muri eseguiti | `analysis.walls`, `wallMult`, `wallMinSec` | Muro = livello di almeno `wallMult` volte la mediana vicina. Ritirato (X) = sparito senza essere toccato dai prezzi. |
| Iceberg | `analysis.icebergs` | Euristica: eseguito molto superiore alla quantità visibile. Può sbagliare. |
| Assorbimento | `analysis.absorption` | Euristica: volume anomalo, a senso unico, con prezzo quasi fermo. |
| VWAP | `analysis.vwap` | Dall'apertura del pannello. |
| Volume profile, POC, value area | `panels.profile`, `profileRange`, `profilePoc` | `getProfile()` restituisce POC, VAH, VAL. |
| Delta per colonna | `panels.volumeMode: 'delta'` | CVD sempre disponibile. |
| Tape grandi eseguiti | `panels.tape` | |
| Quantità sulle bolle | `bubbles.labels` | |
| Avvisi | `alerts.*`, callback `onAlert`, evento `orderflow:alert` | Grandi eseguiti, squilibrio, muri/ritiri/iceberg, attraversamento linee. Ogni avviso ha `demo` e `live`. |
| Linee di prezzo e misura | `panels.tools`, tasti `H` e `M` | Clic destro su una linea per rimuoverla. Le linee si salvano con `persistKey`. |
| Tasti | `P` pausa, `C` centra, `H` linea, `M` misura, `S` impostazioni, `+`/`-` zoom, `Esc` annulla | Il grafico deve avere il focus. |
| Storico e replay | `exportHistory()`, `importHistory(file)`, `replay(velocità)` | File `.json.gz`. Un replay non è mai in tempo reale. |
| Immagine | `snapshot()` | PNG del solo grafico. |
| Più pannelli | `OrderflowHeatmap.multi(el, { symbols, columns, common })` | Ogni pannello apre le sue connessioni. |
| Binance futures | `market: 'futures'` o `providers.binanceFutures()` | **Non verificato sul mercato reale**: controlla indirizzi, CORS e sequenza con `verify-live.js`. |

Altri API: `getMarks()`, `getAlerts()`, `getWalls()`, `preset(nome)`.

Limiti delle nuove funzioni:
- Muri, iceberg e assorbimento sono **indizi statistici**, non fatti. Un muro può sparire in qualsiasi momento.
- L'avviso di squilibrio richiede almeno 12 secondi di dati e un volume almeno doppio del normale.
- L'esportazione conserva solo i livelli vicini al prezzo (`exportLevels`, 250 per lato) e può pesare molti MB.
- Non sono inclusi: footprint a celle, altri exchange oltre Binance, sincronizzazione dello zoom tra pannelli.
