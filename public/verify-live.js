// Confronta il book locale con Binance vero. Richiede Node 22+ e internet.
// Uso: node verify-live.js BTCUSDT 120
const H = require('./orderflow-heatmap.js');
const symbol = (process.argv[2] || 'BTCUSDT').toUpperCase(), seconds = +process.argv[3] || 120;
let trades = 0, downs = 0, checks = 0, bad = 0, unsynced = 0, state = '';
const p = H.providers.binance()(symbol, {
  trade: () => trades++,
  status: (s, d) => { state = s; if (s === 'down' || s === 'error') downs++; console.log(new Date().toISOString(), s, d); }
});
const timer = setInterval(async () => {
  try {
    const r = await fetch(`https://data-api.binance.vision/api/v3/ticker/bookTicker?symbol=${symbol}`);
    const t = await r.json(), b = p.book();
    if (!b) { unsynced++; return console.log('book non sincronizzato'); }
    const bid = Math.max(...b.bids.keys()), ask = Math.min(...b.asks.keys());
    // Le due letture non sono simultanee: si tollera lo 0,05%
    const err = Math.max(Math.abs(bid / +t.bidPrice - 1), Math.abs(ask / +t.askPrice - 1));
    checks++; if (err > 0.0005) bad++;
    console.log(`locale ${bid}/${ask}  Binance ${+t.bidPrice}/${+t.askPrice}  scarto ${(err * 100).toFixed(4)}%  trade ${trades}`);
  } catch (e) { console.log('controllo fallito:', e.message); }
}, 5000);
setTimeout(() => {
  clearInterval(timer); p.close();
  const ok = checks >= Math.floor(seconds / 5) - 4 && bad <= checks * 0.05 && trades > 0 && state === 'live';
  console.log(`\nControlli ${checks}, fuori tolleranza ${bad}, non sincronizzato ${unsynced}, disconnessioni ${downs}, trade ${trades}`);
  console.log(ok ? 'ESITO: SUPERATO' : 'ESITO: NON SUPERATO');
  process.exit(ok ? 0 : 1);
}, seconds * 1000 + 500);
