/*! orderflow-heatmap.js - heatmap di liquidità dell'order book. Nessuna dipendenza.
 *  Browser: window.OrderflowHeatmap   |   Node/bundler: require('./orderflow-heatmap.js') */
(function (global, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else global.OrderflowHeatmap = api;
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

/* ============================ PROVIDER DATI ============================
 * Contratto (per collegare un altro exchange o il feed del tuo terminale):
 *   provider(symbol, emit) => { book(now), close(), backfill?(slotMs, sample) }
 *   book()  -> { bids: Map<prezzo,qty>, asks: Map<prezzo,qty> } oppure null se NON affidabile
 *   emit.trade({ price, qty, side })      side = lato aggressore: 'buy' | 'sell'
 *   emit.status(state, detail)            'connecting' | 'live' | 'down' | 'error' | 'demo'
 */
function binance(user = {}) {
  const o = Object.assign({
    rest: 'https://data-api.binance.vision/api/v3/depth',
    stream: 'wss://data-stream.binance.vision/stream?streams=',
    futures: false, limit: 5000, staleMs: 10000, syncTimeoutMs: 20000, snapshotTimeoutMs: 8000,
    retryMs: 1000, maxRetryMs: 60000, watchdogMs: 1000, snapshotRetryMs: 500, prunePct: 0.2
  }, user);
  return function (symbol, emit) {
    const WS = o.WebSocket || globalThis.WebSocket;
    const get = o.fetch || ((...a) => globalThis.fetch(...a));
    let ws, bids = new Map(), asks = new Map(), buffer = [], lastU = 0, firstU = null;
    let synced = false, closed = false, attempt = 0, lastDepth = 0, started = 0, syncedAt = 0, firstEv = false;
    let retryTimer, snapTimer, tries = 0;

    function open() {
      if (closed) return;
      bids = new Map(); asks = new Map(); buffer = []; firstU = null; synced = false; tries = 0;
      started = lastDepth = Date.now();
      emit.status('connecting', 'sincronizzazione order book');
      const s = symbol.toLowerCase();
      let sock;
      try { sock = ws = new WS(`${o.stream}${s}@depth@100ms/${s}@aggTrade`); }
      catch (e) { return restart('WebSocket non disponibile'); }
      sock.onmessage = ev => { if (sock === ws) onMessage(ev.data); };
      sock.onclose = () => { if (sock === ws) restart('connessione chiusa'); };
      sock.onerror = () => {};
    }
    function drop() {
      synced = false; clearTimeout(snapTimer);
      const sock = ws; ws = null;
      if (sock) { sock.onmessage = sock.onclose = null; try { sock.close(); } catch (e) {} }
    }
    // Riconnessione con attesa crescente: evita di martellare l'API
    function restart(reason, minWait = 0) {
      if (closed) return;
      drop(); clearTimeout(retryTimer);
      const wait = Math.max(minWait, Math.min(o.maxRetryMs, o.retryMs * 2 ** attempt++));
      emit.status('down', `${reason}, riprovo tra ${Math.ceil(wait / 1000)}s`);
      retryTimer = setTimeout(open, wait);
    }
    function fatal(reason) { drop(); closed = true; clearInterval(watchdog); emit.status('error', reason); }

    function onMessage(raw) {
      let d;
      try { const m = JSON.parse(raw); d = m.data || m; } catch (e) { return; }
      if (d.e === 'serverShutdown') return restart('server in chiusura');
      if (d.e === 'aggTrade') {
        const price = +d.p, qty = +d.q;
        if (synced && price > 0 && qty > 0) emit.trade({ price, qty, side: d.m ? 'sell' : 'buy', time: d.T });
        return;
      }
      if (d.e !== 'depthUpdate') return;
      lastDepth = Date.now();
      if (synced) return apply(d);
      buffer.push(d);
      if (firstU === null) { firstU = d.U; snapshot(); }
    }

    async function snapshot() {
      const sock = ws;
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), o.snapshotTimeoutMs);
      try {
        const r = await get(`${o.rest}?symbol=${encodeURIComponent(symbol)}&limit=${o.limit}`, { signal: ctl.signal });
        if (closed || sock !== ws) return;
        if (r.status === 429 || r.status === 418) return restart('limite richieste Binance', (+r.headers?.get('Retry-After') || 60) * 1000);
        if (r.status === 400) return fatal(`simbolo non valido: ${symbol}`);
        if (!r.ok) return restart('snapshot HTTP ' + r.status);
        const j = await r.json();
        if (closed || sock !== ws) return;
        // Documentazione Binance: snapshot più vecchio del primo evento -> va richiesto di nuovo
        if (j.lastUpdateId < firstU) {
          if (++tries > 5) return restart('snapshot sempre in ritardo');
          snapTimer = setTimeout(snapshot, o.snapshotRetryMs); return;
        }
        bids = new Map(j.bids.map(([p, q]) => [+p, +q]));
        asks = new Map(j.asks.map(([p, q]) => [+p, +q]));
        lastU = j.lastUpdateId; synced = true; syncedAt = Date.now(); firstEv = true;
        const pending = buffer; buffer = [];
        for (const d of pending) { if (!synced) return; apply(d); }
        if (synced) emit.status('live', o.futures ? 'Binance futures' : 'Binance spot');
      } catch (e) {
        if (!closed && sock === ws) restart('snapshot non raggiungibile');
      } finally { clearTimeout(t); }
    }

    function apply(d) {
      if (o.futures) {
        // Futures: il primo evento deve contenere lastUpdateId, poi ogni evento deve avere pu = u precedente
        if (d.u < lastU) return;
        if (firstEv) { if (d.U > lastU || d.u < lastU) return restart('buco nella sequenza'); firstEv = false; }
        else if (d.pu !== lastU) return restart('buco nella sequenza');
      } else {
        if (d.u <= lastU) return;
        if (d.U > lastU + 1) return restart('buco nella sequenza');
      }
      for (const [map, list] of [[bids, d.b], [asks, d.a]])
        for (const [p, q] of list) +q ? map.set(+p, +q) : map.delete(+p);
      lastU = d.u;
    }

    const watchdog = setInterval(() => {
      if (closed || !ws) return;
      const now = Date.now();
      if (synced && now - lastDepth > o.staleMs) restart('feed muto');
      else if (!synced && now - started > o.syncTimeoutMs) restart('sincronizzazione scaduta');
      else if (synced && now - syncedAt > 60000) attempt = 0;
    }, o.watchdogMs);
    open();

    return {
      book() {
        if (!synced) return null;
        let bid = 0, ask = Infinity;
        for (const p of bids.keys()) if (p > bid) bid = p;
        for (const p of asks.keys()) if (p < ask) ask = p;
        if (!bid || ask === Infinity || bid >= ask) { restart('book incoerente'); return null; }
        const mid = (bid + ask) / 2;
        for (const m of [bids, asks]) for (const p of m.keys()) if (Math.abs(p - mid) > mid * o.prunePct) m.delete(p);
        return { bids, asks };
      },
      close() { closed = true; clearTimeout(retryTimer); clearInterval(watchdog); drop(); }
    };
  };
}

function binanceFutures(user = {}) {
  // Non verificato sul mercato reale: gli indirizzi possono cambiare, quindi sono modificabili
  return binance(Object.assign({ futures: true, rest: 'https://fapi.binance.com/fapi/v1/depth', stream: 'wss://fstream.binance.com/stream?streams=', limit: 1000 }, user));
}

function demo(user = {}) {
  const o = Object.assign({ price: 2750, tick: 0.25 }, user);
  return function (symbol, emit) {
    let mid = o.price, drift = 0, timer;
    const walls = new Map(), bids = new Map(), asks = new Map(), t = o.tick;
    function step() {
      drift = drift * 0.97 + (Math.random() - 0.5) * 0.2 * t;
      mid += drift + (Math.random() - 0.5) * 0.9 * t + (o.price - mid) * 0.0004;
      const c = Math.round(mid / t);
      if (Math.random() < 0.05) walls.set(c + Math.round((Math.random() - 0.5) * 96), 150 + Math.random() ** 2 * 700);
      for (const k of walls.keys()) if (Math.random() < 0.004 || Math.abs(k - c) < 2 && Math.random() < 0.15) walls.delete(k);
      bids.clear(); asks.clear();
      for (let i = c - 200; i <= c + 200; i++) {
        const dist = Math.abs(i * t - mid) / t;
        if (dist < 0.5) continue;
        const q = (i % 2 ? 4 : 18) * (0.7 + Math.random() * 0.6) * Math.min(3, 0.3 + dist / 8) * (1.2 + Math.sin(i * 0.52) * 0.6 + Math.sin(i * 0.17) * 0.5) + (walls.get(i) || 0);
        (i * t < mid ? bids : asks).set(i * t, q);
      }
      if (Math.random() < 0.55) {
        const sell = Math.random() < 0.5 - drift / t / 2, qty = Math.random() < 0.025 ? 100 + Math.random() * 500 : Math.random() ** 3 * 60 + 0.1;
        emit.trade({ price: (c + (sell ? -1 : 1)) * t, qty, side: sell ? 'sell' : 'buy' });
      }
    }
    emit.status('demo', 'dati simulati, non reali');
    step();
    return {
      book() { step(); return { bids, asks }; },
      backfill(slotMs, sample) { const now = Date.now(); for (let i = 1200; i > 0; i--) sample(now - i * slotMs); },
      close() { clearTimeout(timer); }
    };
  };
}

/* ============================ CONFIGURAZIONE ============================ */
const THEMES = {
  bookmap: { background: '#1b2124', toolbar: '#37474f', control: '#263238', border: '#546e7a', text: '#eceff1', muted: '#90a4ae', bid: '#2ecc71', ask: '#ef5350', buy: '#36b877', sell: '#b4463c', cvd: '#ffd54f',
    heat: ['#1b2124', '#0c2a3e', '#07649f', '#1896d6', '#82c4e2', '#e8ece8', '#fffa82', '#ffd600', '#ff8000'],
    heatPos: [0, 0.08, 0.28, 0.48, 0.64, 0.74, 0.82, 0.91, 1],
    lastTag: '#145a32', lastTagText: '#ffffff', cross: 'rgba(255,255,255,.5)', crossTag: '#37474f', tip: 'rgba(20,26,30,.92)',
    grid: 'rgba(200,210,215,.35)', divider: '#455a64', label: '#b0bec5', volText: '#cfd8dc' },
  inferno: { background: '#0b0910', toolbar: '#1a1623', control: '#100d17', border: '#3b3350', text: '#f0ecf5', muted: '#9a90ac', bid: '#4dd0e1', ask: '#ff7597', buy: '#4dd0e1', sell: '#ff5c8a', cvd: '#ffffff',
    heat: ['#0b0910', '#1b0c41', '#4a0c6b', '#781c6d', '#a52c60', '#cf4446', '#ed6925', '#fb9b06', '#fcffa4'] },
  chiaro: { background: '#ffffff', toolbar: '#eceff1', control: '#ffffff', border: '#b0bec5', text: '#16202a', muted: '#546e7a', bid: '#00897b', ask: '#d81b60', buy: '#26a69a', sell: '#ec407a', cvd: '#e65100', wall: '#000000', vwap: '#6a1b9a', line: '#1565c0', pull: '#c62828', iceberg: '#e65100', absorb: '#6a1b9a',
    heat: ['#ffffff', '#e3f2fd', '#bbdefb', '#90caf9', '#64b5f6', '#42a5f5', '#1e88e5', '#1565c0', '#0d2a6b'] },
  daltonici: { background: '#111417', toolbar: '#2b3036', control: '#1b1f24', border: '#59616b', text: '#f2f2f2', muted: '#a0a8b0', bid: '#56b4e9', ask: '#e69f00', buy: '#56b4e9', sell: '#e69f00', cvd: '#f0e442',
    heat: ['#111417', '#1c1f33', '#2c2f52', '#434a6b', '#62687a', '#86857a', '#b0a46c', '#d9c654', '#fde725'] }
};

const EXTRA = { vwap: '#ffffff', wall: '#ffffff', pull: '#ff6b6b', iceberg: '#ffd54f', absorb: '#ba68c8', line: '#90caf9' };
const EMPTY = new Map();
const PRESETS = {
  base: { analysis: { walls: false, icebergs: false, absorption: false, vwap: false }, panels: { profile: false, tape: false, tools: false, volumeMode: 'volume' }, bubbles: { labels: false }, alerts: { enabled: false } },
  completo: { analysis: { walls: true, icebergs: true, absorption: true, vwap: true }, panels: { profile: true, tape: true, tools: true, volumeMode: 'delta' }, bubbles: { labels: true }, alerts: { enabled: true } }
};

const DEFAULTS = {
  symbol: 'BTCUSDT',
  symbols: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'DOGEUSDT'],
  demo: 'never',            // 'never' | 'fallback' | 'always'. In un terminale reale lasciare 'never'
  fallbackMs: 9000,
  data: { slotMs: 500, historyMinutes: 30, levels: 1500, tickSize: 0 },
  view: { columnMs: 1000, group: 0, rowHeight: 5, colWidth: 4, rangePct: 0.3, contrast: 1, percentile: 97, gamma: 0.65, followPrice: true, rightGapPct: 7 },
  bubbles: { show: true, minRatio: 0.04, size: 15, maxRadius: 26, style: 'sphere', labels: false },
  panels: { toolbar: true, quickControls: true, dom: true, domWidth: 110, volume: true, volumeHeight: 64, cvd: true, bidAsk: true, lastPrice: true, timeGrid: true, crosshair: true, axisWidth: 78, profile: false, profileWidth: 120, profileRange: 'visible', profilePoc: true, volumeMode: 'volume', tape: false, tools: false },
  theme: 'bookmap',
  market: 'spot',           // 'spot' | 'futures' (solo se non passi un provider)
  exportLevels: 250,        // livelli per lato salvati nell'esportazione dello storico
  drawings: {},             // linee di prezzo per simbolo: { BTCUSDT: [{ type: 'hline', price, alert }] }
  analysis: { walls: false, wallMult: 8, wallMinSec: 4, icebergs: false, absorption: false, vwap: false },
  alerts: { enabled: false, sound: false, bigTrade: true, bigTradeMult: 25, imbalance: true, imbalanceRatio: 3, walls: true, levels: true, cooldownSec: 15 },
  colors: {},               // sovrascrive qualunque chiave del tema, inclusa heat: [...]
  font: { family: 'ui-monospace,Menlo,Consolas,monospace', size: 11 },
  locale: 'it-IT', timeZone: '',
  labels: { hline: 'Linea', measure: 'Misura', replay: 'REPLAY', symbol: 'Simbolo', column: 'Colonna', group: 'Aggregazione', contrast: 'Contrasto', minBubble: 'Bolle min', pause: 'Pausa', resume: 'Riprendi', center: 'Centra', retry: 'Riconnetti', settings: 'Impostazioni',
    waiting: 'In attesa dei dati…', notLive: 'DATI NON IN TEMPO REALE', demo: 'DEMO: DATI SIMULATI', volume: 'Volume', cvd: 'CVD',
    exportImport: 'Configurazione (JSON)', apply: 'Applica JSON', reset: 'Ripristina', close: 'Chiudi', badJson: 'JSON non valido' },
  persistKey: '',           // se valorizzato, le impostazioni utente restano in localStorage
  maxFps: 20
};

// [percorso, etichetta, tipo, min, max, passo | opzioni]
const SCHEMA = [
  ['theme', 'Tema', 'select', Object.keys(THEMES)],
  ['view.columnMs', 'Durata colonna', 'select', [500, 1000, 5000, 15000, 60000]],
  ['view.group', 'Aggregazione (x tick, 0=auto)', 'range', 0, 200, 1],
  ['view.rowHeight', 'Altezza riga', 'range', 2, 28, 1],
  ['view.colWidth', 'Larghezza colonna', 'range', 1, 24, 1],
  ['view.rangePct', 'Escursione auto %', 'range', 0.05, 3, 0.05],
  ['view.contrast', 'Contrasto', 'range', 0.3, 3, 0.1],
  ['view.percentile', 'Percentile colore max', 'range', 80, 100, 0.5],
  ['view.gamma', 'Gamma', 'range', 0.2, 2, 0.05],
  ['view.rightGapPct', 'Spazio a destra %', 'range', 0, 40, 1],
  ['view.followPrice', 'Segui il prezzo', 'check'],
  ['panels.quickControls', 'Comandi rapidi nella barra', 'check'],
  ['bubbles.show', 'Bolle', 'check'],
  ['bubbles.style', 'Stile bolle', 'select', ['sphere', 'flat', 'ring']],
  ['bubbles.minRatio', 'Volume minimo bolle', 'range', 0, 0.9, 0.01],
  ['bubbles.size', 'Dimensione bolle', 'range', 4, 40, 1],
  ['bubbles.maxRadius', 'Raggio massimo', 'range', 4, 60, 1],
  ['panels.dom', 'Profondità a destra', 'check'],
  ['panels.domWidth', 'Larghezza profondità', 'range', 50, 300, 5],
  ['panels.volume', 'Pannello volume', 'check'],
  ['panels.volumeHeight', 'Altezza volume', 'range', 30, 200, 2],
  ['panels.cvd', 'CVD', 'check'],
  ['panels.bidAsk', 'Linee bid/ask', 'check'],
  ['panels.lastPrice', 'Ultimo prezzo', 'check'],
  ['panels.timeGrid', 'Griglia tempo', 'check'],
  ['panels.crosshair', 'Mirino', 'check'],
  ['panels.axisWidth', 'Larghezza asse prezzi', 'range', 50, 140, 2],
  ['font.size', 'Dimensione testo', 'range', 8, 18, 1],
  ['data.slotMs', 'Campionamento ms (azzera storico)', 'range', 100, 2000, 100],
  ['data.historyMinutes', 'Storico minuti (azzera storico)', 'range', 1, 120, 1],
  ['data.levels', 'Livelli salvati per lato (azzera storico)', 'range', 200, 5000, 100],
  ['analysis.walls', 'Rileva muri e ritiri', 'check'],
  ['analysis.wallMult', 'Soglia muro (x mediana)', 'range', 2, 60, 1],
  ['analysis.wallMinSec', 'Durata minima muro (s)', 'range', 1, 60, 1],
  ['analysis.icebergs', 'Iceberg (euristica)', 'check'],
  ['analysis.absorption', 'Assorbimento (euristica)', 'check'],
  ['analysis.vwap', 'VWAP', 'check'],
  ['panels.profile', 'Volume profile', 'check'],
  ['panels.profileWidth', 'Larghezza profile', 'range', 40, 400, 10],
  ['panels.profileRange', 'Profile calcolato su', 'select', ['visible', 'all']],
  ['panels.profilePoc', 'POC e value area', 'check'],
  ['panels.volumeMode', 'Pannello in basso', 'select', ['volume', 'delta']],
  ['panels.tape', 'Tape grandi eseguiti', 'check'],
  ['panels.tools', 'Pulsanti Linea e Misura', 'check'],
  ['bubbles.labels', 'Quantità sulle bolle', 'check'],
  ['alerts.enabled', 'Avvisi attivi', 'check'],
  ['alerts.sound', 'Suono degli avvisi', 'check'],
  ['alerts.bigTrade', 'Avviso grandi eseguiti', 'check'],
  ['alerts.bigTradeMult', 'Grande = x taglia media', 'range', 5, 200, 1],
  ['alerts.imbalance', 'Avviso squilibrio acquisti/vendite', 'check'],
  ['alerts.imbalanceRatio', 'Rapporto squilibrio', 'range', 1.5, 10, 0.5],
  ['alerts.walls', 'Avviso muri, ritiri, iceberg', 'check'],
  ['alerts.levels', 'Avviso linee di prezzo', 'check'],
  ['alerts.cooldownSec', 'Pausa tra avvisi (s)', 'range', 1, 120, 1],
  ['maxFps', 'FPS massimi', 'range', 1, 60, 1]
];
const COLOR_KEYS = ['background', 'toolbar', 'control', 'border', 'text', 'muted', 'bid', 'ask', 'buy', 'sell', 'cvd', 'vwap', 'wall', 'pull', 'iceberg', 'absorb', 'line'];
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
function merge(a, b) {
  const out = Object.assign({}, a);
  for (const [k, v] of Object.entries(b || {})) {
    if (k === '__proto__' || k === 'constructor') continue;
    out[k] = isObj(v) && isObj(a?.[k]) ? merge(a[k], v) : v;
  }
  return out;
}
const read = (o, path) => path.split('.').reduce((x, k) => x?.[k], o);
const nest = (path, v) => path.split('.').reverse().reduce((x, k) => ({ [k]: x }), v);
const HEX = /^#[0-9a-f]{6}$/i;
// Valori fuori scala o di tipo errato vengono corretti: un JSON sbagliato non deve bloccare il pannello
function validate(c) {
  let out = merge(DEFAULTS, c);
  for (const [path, , type, a, b] of SCHEMA) {
    let v = read(out, path); const def = read(DEFAULTS, path);
    if (type === 'range') v = Number.isFinite(+v) ? Math.min(b, Math.max(a, +v)) : def;
    else if (type === 'check') v = !!v;
    else { const hit = a.find(x => String(x) === String(v)); v = hit === undefined ? def : hit; }
    out = merge(out, nest(path, v));
  }
  const colors = {};
  for (const k of COLOR_KEYS) if (HEX.test(out.colors?.[k])) colors[k] = out.colors[k];
  const h = out.colors?.heat;
  if (Array.isArray(h) && h.length >= 2 && h.every(x => HEX.test(x))) colors.heat = h.slice();
  out.colors = colors;
  if (!['never', 'fallback', 'always'].includes(out.demo)) out.demo = 'never';
  if (!['spot', 'futures'].includes(out.market)) out.market = 'spot';
  out.exportLevels = Math.min(1500, Math.max(20, +out.exportLevels || 250));
  const dr = {};
  for (const [sym, arr] of Object.entries(isObj(out.drawings) ? out.drawings : {}))
    if (Array.isArray(arr)) dr[sym.replace(/[^A-Za-z0-9._-]/g, '')] = arr.filter(d => d && d.type === 'hline' && Number.isFinite(+d.price) && +d.price > 0).slice(0, 50).map(d => ({ type: 'hline', price: +d.price, alert: d.alert !== false }));
  out.drawings = dr;
  out.symbol = String(out.symbol).toUpperCase().replace(/[^A-Z0-9._-]/g, '') || DEFAULTS.symbol;
  return out;
}

function nice(v) { const p = 10 ** Math.floor(Math.log10(v)), f = v / p; return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p; }
function inferTick(book) {
  let best = Infinity;
  for (const m of [book.bids, book.asks]) {
    const p = [...m.keys()].sort((a, b) => a - b);
    for (let i = 1; i < p.length; i++) { const d = p[i] - p[i - 1]; if (d > 1e-10 && d < best) best = d; }
  }
  return best === Infinity ? 0 : +best.toPrecision(6);
}

/* ================================ PANNELLO ============================== */
function multi(root, opts = {}) {
  const symbols = opts.symbols || ['BTCUSDT', 'ETHUSDT'], columns = Math.max(1, opts.columns || Math.min(symbols.length, 2)), doc = root.ownerDocument;
  root.style.display = 'grid'; root.style.gridTemplateColumns = `repeat(${columns},minmax(0,1fr))`; root.style.gridAutoRows = 'minmax(260px,1fr)'; root.style.gap = '2px';
  const panels = symbols.map((s, i) => {
    const d = doc.createElement('div'); d.style.minHeight = '0'; d.style.minWidth = '0'; root.append(d);
    const o = Object.assign({}, opts.common, { symbol: s }); if (o.persistKey) o.persistKey += '-' + i;
    return create(d, o);
  });
  return { panels, destroy() { panels.forEach(x => x.destroy()); root.textContent = ''; } };
}

let instances = 0;
const CSS = `
.ofh{--bg:#000;position:relative;display:flex;flex-direction:column;height:100%;min-height:260px;overflow:hidden;background:var(--bg);color:var(--text)}
.ofh *{box-sizing:border-box}
.ofh-bar{display:flex;flex-wrap:wrap;gap:12px;align-items:center;padding:6px 8px;background:var(--toolbar)}
.ofh-bar label{display:flex;gap:5px;align-items:center;color:var(--label)}.ofh-bar label[hidden]{display:none}.ofh-bar input[type=range]{width:80px;padding:0}
.ofh-bar[hidden],.ofh-set[hidden]{display:none}
.ofh button,.ofh input,.ofh select,.ofh textarea{font:inherit;background:var(--control);color:var(--text);border:1px solid var(--border);padding:3px 7px}
.ofh button{cursor:pointer}.ofh-sym{width:110px;text-transform:uppercase}
.ofh-status{margin-left:auto}.ofh-status b{padding:1px 6px;margin-right:6px;color:#111;background:#b0bec5}
.ofh-status[data-s=live] b{background:#2ecc71}.ofh-status[data-s=demo] b{background:#ffb300}.ofh-status[data-s=down] b,.ofh-status[data-s=error] b{background:#ef5350}
.ofh-wrap{flex:1;position:relative;min-height:0}
.ofh canvas{position:absolute;inset:0;width:100%;height:100%;cursor:crosshair;touch-action:none}
.ofh-set{position:absolute;top:0;right:0;bottom:0;width:min(340px,100%);overflow:auto;padding:10px;background:var(--toolbar);border-left:1px solid var(--border);z-index:3}
.ofh-set label{display:flex;justify-content:space-between;align-items:center;gap:8px;margin:5px 0}
.ofh-set input[type=range]{width:110px;padding:0}.ofh-set output{width:40px;text-align:right}
.ofh-set input[type=color]{width:44px;height:24px;padding:1px}
.ofh-set textarea{width:100%;height:120px}
.ofh canvas:focus{outline:none}.ofh button[aria-pressed=true]{background:var(--border)}.ofh-status[data-s=replay] b{background:#64b5f6}.ofh-set div{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}`;

function create(root, user = {}) {
  const doc = root.ownerDocument;
  if (!doc.getElementById('ofh-css')) { const s = doc.createElement('style'); s.id = 'ofh-css'; s.textContent = CSS; doc.head.appendChild(s); }
  const id = ++instances;
  const events = { price: user.onPrice, status: user.onStatus, trade: user.onTrade, alert: user.onAlert };
  const provider = user.provider || null;
  const initial = Object.assign({}, user);
  ['onPrice', 'onStatus', 'onTrade', 'onAlert', 'provider'].forEach(k => delete initial[k]);
  let saved = {};
  if (initial.persistKey) try { saved = JSON.parse(localStorage.getItem(initial.persistKey)) || {}; } catch (e) {}
  let overrides = saved, cfg = validate(merge(initial, overrides));

  root.innerHTML = `<div class="ofh">
    <div class="ofh-bar">
      <label><span data-l="symbol"></span> <input class="ofh-sym" list="ofh-list-${id}"></label><datalist id="ofh-list-${id}"></datalist>
      <label class="ofh-q"><span data-l="column"></span> <select data-q="view.columnMs"><option value="500">0,5s</option><option value="1000">1s</option><option value="5000">5s</option><option value="15000">15s</option><option value="60000">60s</option></select></label>
      <label class="ofh-q"><span data-l="group"></span> <select data-q="view.group"></select></label>
      <label class="ofh-q"><span data-l="contrast"></span> <input type="range" data-q="view.contrast" min="0.3" max="3" step="0.1"></label>
      <label class="ofh-q"><span data-l="minBubble"></span> <input type="range" data-q="bubbles.minRatio" min="0" max="0.6" step="0.02"></label>
      <button data-a="pause"></button><button data-a="center" data-l="center"></button><button data-a="retry" data-l="retry"></button><button class="ofh-t" data-a="hline" data-l="hline"></button><button class="ofh-t" data-a="measure" data-l="measure"></button><button data-a="settings" data-l="settings"></button>
      <span class="ofh-status" role="status"><b></b><span></span></span>
    </div>
    <div class="ofh-wrap"><canvas></canvas><div class="ofh-set" hidden></div></div>
  </div>`;
  const $ = s => root.querySelector(s);
  const box = $('.ofh'), canvas = $('canvas'), ctx = canvas.getContext('2d'), panel = $('.ofh-set'), symInput = $('.ofh-sym');
  let S, theme, lut, W = 0, H = 0, view = null, dead = false, dirty = true, frozen = null, sampler, raf, lastDraw = 0, replayTimer, actx;
  const ui = { center: null, offset: 0, manual: false, mouse: null, paused: false, tool: null, measure: null, replay: null };

  /* ---------- tema ---------- */
  function applyTheme() {
    theme = Object.assign({}, EXTRA, THEMES[cfg.theme], cfg.colors);
    for (const k of COLOR_KEYS) box.style.setProperty('--' + (k === 'background' ? 'bg' : k), theme[k]);
    box.style.font = `${cfg.font.size + 1}px ${cfg.font.family}`;
    const rgb = theme.heat.map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
    const pos = theme.heatPos?.length === rgb.length ? theme.heatPos : rgb.map((_, i) => i / (rgb.length - 1));
    lut = Array.from({ length: 256 }, (_, n) => {
      const t = n / 255, j = Math.max(1, pos.findIndex(x => x >= t)) - 1, f = (t - pos[j]) / (pos[j + 1] - pos[j]);
      return `rgb(${rgb[j].map((v, i) => Math.round(v + (rgb[j + 1][i] - v) * f))})`;
    });
    box.style.setProperty('--label', theme.label || theme.muted);
    $('.ofh-bar').hidden = !cfg.panels.toolbar;
    root.querySelectorAll('.ofh-q').forEach(e => e.hidden = !cfg.panels.quickControls);
    root.querySelectorAll('.ofh-t').forEach(e => e.hidden = !cfg.panels.tools);
    syncQuick();
    root.querySelectorAll('[data-l]').forEach(e => e.textContent = cfg.labels[e.dataset.l]);
    $('[data-a=pause]').textContent = cfg.labels[ui.paused ? 'resume' : 'pause'];
    $('datalist').replaceChildren(...cfg.symbols.map(s => { const o = doc.createElement('option'); o.value = s; return o; }));
    dirty = true;
  }

  function syncQuick() {
    const sel = $('[data-q="view.group"]'), base = S?.base;
    const list = [...new Set([0, 1, 2, 5, 10, 25, 50, 100, cfg.view.group])].sort((a, b) => a - b);
    sel.replaceChildren(...list.map(m => { const o = doc.createElement('option'); o.value = m; o.textContent = !m ? 'Auto' : base ? (m * base).toFixed(decimals()) : 'x' + m; return o; }));
    root.querySelectorAll('[data-q]').forEach(e => e.value = read(cfg, e.dataset.q));
  }

  /* ---------- dati ---------- */
  function start() {
    stop();
    const me = S = { symbol: cfg.symbol, cols: [], base: 0, mid: 0, last: null, state: 'connecting', detail: '', trades: blank(), gap: false, source: null, isDemo: false,
      vw: { pv: 0, v: 0 }, qEma: 0, nTr: 0, tape: [], walls: new Map(), marks: [], alerts: [], lastAlert: {}, lastIce: new Map(), backfilling: false, lp: null, vEma: 0, profile: null };
    ui.center = null; ui.offset = 0; ui.manual = false; ui.paused = false; frozen = null; view = null; ui.measure = null; stopReplay();
    symInput.value = cfg.symbol;
    $('[data-a=pause]').textContent = cfg.labels.pause;
    attach(me, cfg.demo === 'always' ? demo() : provider || (cfg.market === 'futures' ? binanceFutures() : binance()), cfg.demo === 'always');
    if (cfg.demo === 'fallback') me.fallback = setTimeout(() => { if (S === me && !me.cols.length) { me.source.close(); me.base = 0; attach(me, demo(), true); } }, cfg.fallbackMs);
    sampler = setInterval(() => sample(Date.now()), cfg.data.slotMs);
  }
  function attach(me, factory, isDemo) {
    me.isDemo = isDemo;
    const token = me.token = {};
    const ok = () => !dead && S === me && me.token === token;
    me.source = factory(me.symbol, {
      trade(t) {
        if (!ok() || !(t.price > 0 && t.qty > 0)) return;
        recordTrade(me, t);
        events.trade?.(Object.assign({ symbol: me.symbol, demo: isDemo }, t));
      },
      status(state, detail) { if (ok()) setStatus(state, detail); }
    });
    me.backfilling = true;
    try { me.source.backfill?.(cfg.data.slotMs, sample); } finally { me.backfilling = false; }
  }
  function stop() { clearInterval(sampler); if (S) { clearTimeout(S.fallback); S.token = null; S.source?.close(); } }
  function setStatus(state, detail = '') {
    S.state = state; S.detail = detail;
    if (state !== 'live' && state !== 'demo') { S.gap = true; S.trades = blank(); }
    const el = $('.ofh-status'); el.dataset.s = state;
    el.firstChild.textContent = { connecting: '…', live: 'LIVE', down: 'OFFLINE', error: 'ERRORE', demo: 'DEMO', replay: 'STORICO' }[state] || state;
    el.lastChild.textContent = detail; dirty = true;
    events.status?.(getStatus());
  }
  function blank() { return { buy: 0, sell: 0, pv: 0, thi: 0, tlo: Infinity, tp: new Map() }; }
  function isLive() {
    const c = S.cols[S.cols.length - 1];
    return S.state === 'live' && !S.isDemo && !!c && Date.now() - c.time < Math.max(3000, cfg.data.slotMs * 4);
  }
  function getStatus() { return { symbol: S.symbol, state: S.state, detail: S.detail, demo: S.isDemo, live: isLive() }; }

  function recordTrade(me, t) {
    const side = t.side === 'sell' ? 'sell' : 'buy', tr = me.trades;
    tr[side] += t.qty; tr.pv += t.price * t.qty; me.last = t.price;
    if (t.price > tr.thi) tr.thi = t.price;
    if (t.price < tr.tlo) tr.tlo = t.price;
    if (me.base) { const i = Math.floor(t.price / me.base + 1e-6); let e = tr.tp.get(i); if (!e) tr.tp.set(i, e = [0, 0]); e[side === 'buy' ? 0 : 1] += t.qty; }
    me.vw.pv += t.price * t.qty; me.vw.v += t.qty;
    const avg = me.qEma; me.nTr++;
    me.qEma = avg ? avg * 0.98 + t.qty * 0.02 : t.qty;
    if (me.nTr > 50 && avg) {
      if (t.qty >= avg * cfg.alerts.bigTradeMult) raise('bigTrade', `Grande eseguito ${side === 'buy' ? 'acquisto' : 'vendita'} ${qfmt(t.qty)} @ ${t.price.toFixed(decimals())}`, t.price, side);
      if (t.qty >= avg * 4) { me.tape.push({ time: Date.now(), price: t.price, qty: t.qty, side }); if (me.tape.length > 40) me.tape.shift(); }
    }
  }
  function pushMark(m) { S.marks.push(m); if (S.marks.length > 300) S.marks.shift(); }
  function raise(type, text, price, side) {
    const L = cfg.alerts;
    if (!L.enabled || S.backfilling) return;
    const gate = { bigTrade: L.bigTrade, imbalance: L.imbalance, wall: L.walls, wallPull: L.walls, iceberg: L.walls, level: L.levels }[type];
    if (!gate) return;
    const now = Date.now(), key = type === 'level' ? type + price : type, cd = type === 'bigTrade' ? 3 : L.cooldownSec;
    if (now - (S.lastAlert[key] || 0) < cd * 1000) return;
    S.lastAlert[key] = now;
    const a = { type, text, price, side, time: now, symbol: S.symbol, demo: S.isDemo, live: isLive() };
    S.alerts.push(a); if (S.alerts.length > 50) S.alerts.shift();
    events.alert?.(a); root.dispatchEvent(new CustomEvent('orderflow:alert', { bubbles: true, detail: a }));
    if (L.sound) try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const o = actx.createOscillator(), g = actx.createGain(); o.connect(g); g.connect(actx.destination); o.frequency.value = 880; g.gain.value = 0.05; o.start(); o.stop(actx.currentTime + 0.12);
    } catch (e) {}
    dirty = true;
  }
  function analyze(col) {
    const A = cfg.analysis, L = cfg.alerts, list = S.cols, prev = list[list.length - 2];
    let med = 0;
    if (A.walls || A.icebergs || (L.enabled && L.walls)) {
      const mid = Math.floor(S.mid / S.base) - col.lo, from = Math.max(0, mid - 200), to = Math.min(col.data.length, mid + 200), v = [];
      for (let i = from; i < to; i++) if (col.data[i] > 0) v.push(col.data[i]);
      if (v.length > 20) { v.sort((a, b) => a - b); med = v[v.length >> 1]; }
    }
    if (med && (A.walls || (L.enabled && L.walls))) trackWalls(col, med * A.wallMult);
    if (med && A.icebergs && prev) icebergs(col, prev, med);
    if (A.absorption) absorption(col);
    imbalance();
    levelAlerts();
  }
  function trackWalls(col, T) {
    const A = cfg.analysis, W = S.walls, d = col.data, base = S.base, t = col.time;
    for (let i = 0; i < d.length; i++) {
      if (d[i] < T) continue;
      const k = i + col.lo;
      if (!W.has(k)) W.set(k, { slot: col.slot, t0: t, qty: d[i], max: d[i], side: k * base < S.mid ? 'bid' : 'ask', touched: false, said: false });
    }
    for (const [k, w] of W) {
      const price = k * base, i = k - col.lo, q = i >= 0 && i < d.length ? d[i] : 0;
      if (col.thi && col.tlo <= price + base && col.thi >= price) w.touched = true;
      if (q >= T * 0.6) {
        w.qty = q; if (q > w.max) w.max = q;
        if (!w.said && (t - w.t0) / 1000 >= A.wallMinSec) { w.said = true; raise('wall', `Muro ${w.side} ${qfmt(q)} @ ${price.toFixed(decimals())}`, price, w.side); }
        continue;
      }
      W.delete(k);
      const dur = (t - w.t0) / 1000;
      if (dur >= A.wallMinSec) {
        const type = w.touched ? 'filled' : 'pull';
        pushMark({ type, slot: col.slot, time: t, price, qty: w.max, side: w.side, dur });
        if (type === 'pull') raise('wallPull', `Muro ritirato ${w.side} ${qfmt(w.max)} @ ${price.toFixed(decimals())} dopo ${dur.toFixed(0)}s`, price, w.side);
      }
    }
  }
  function icebergs(col, prev, med) {
    for (const [i, e] of col.tp) {
      const vol = e[0] + e[1]; if (vol < med * 3) continue;
      const j = i - prev.lo; if (j < 0 || j >= prev.data.length) continue;
      const shown = prev.data[j];
      if (!(shown > 0) || vol < shown * 3) continue;     // un iceberg mostra sempre una parte visibile
      if (col.time - (S.lastIce.get(i) || 0) < 10000) continue;
      S.lastIce.set(i, col.time); if (S.lastIce.size > 500) S.lastIce.clear();
      const price = i * S.base, side = e[0] >= e[1] ? 'ask' : 'bid';
      pushMark({ type: 'iceberg', slot: col.slot, time: col.time, price, qty: vol, side });
      raise('iceberg', `Possibile iceberg ${side} ${qfmt(vol)} @ ${price.toFixed(decimals())}`, price, side);
    }
  }
  function absorption(col) {
    const l = S.cols; if (l.length < 60 || col.tlo === Infinity) return;
    const vols = []; for (let i = Math.max(0, l.length - 120); i < l.length - 1; i++) vols.push(l[i].buy + l[i].sell);
    vols.sort((a, b) => a - b);
    const med = vols[vols.length >> 1] || 0, v = col.buy + col.sell;
    if (!med || v < med * 6 || Math.abs(col.buy - col.sell) / v < 0.6) return;
    if (col.thi - col.tlo > Math.max(S.base * 3, S.mid * 0.00003)) return;
    if (col.time - (S.lastAbs || 0) < 5000) return;
    S.lastAbs = col.time;
    pushMark({ type: 'absorb', slot: col.slot, time: col.time, price: (col.thi + col.tlo) / 2, qty: v, side: col.sell > col.buy ? 'bid' : 'ask' });
  }
  function imbalance() {
    const l = S.cols, N = 20; if (l.length < 120) return;
    let b = 0, s = 0; for (let i = l.length - N; i < l.length; i++) { b += l[i].buy; s += l[i].sell; }
    const v = b + s; S.vEma = S.vEma ? S.vEma * 0.99 + v * 0.01 : v;
    if (!S.vEma || v < S.vEma * 2) return;
    const ratio = b > s ? b / Math.max(s, 1e-12) : s / Math.max(b, 1e-12);
    if (ratio >= cfg.alerts.imbalanceRatio) raise('imbalance', `Squilibrio ${b > s ? 'acquisti' : 'vendite'} ${Math.min(ratio, 99).toFixed(1)}x negli ultimi ${(N * cfg.data.slotMs / 1000).toFixed(0)}s`, S.last ?? S.mid, b > s ? 'buy' : 'sell');
  }
  function levelAlerts() {
    const p = S.last ?? S.mid;
    if (S.lp != null) for (const d of cfg.drawings[S.symbol] || []) if (d.alert && (S.lp - d.price) * (p - d.price) < 0) raise('level', `Prezzo ha attraversato ${d.price.toFixed(decimals())}`, d.price, p > d.price ? 'buy' : 'sell');
    S.lp = p;
  }

  function sample(now) {
    const book = S.source?.book(now);
    if (!book) { S.gap = true; S.trades = blank(); S.walls.clear(); dirty = true; return; }
    let bid = 0, ask = Infinity;
    for (const p of book.bids.keys()) if (p > bid) bid = p;
    for (const p of book.asks.keys()) if (p < ask) ask = p;
    if (!bid || ask === Infinity || bid >= ask) { S.gap = true; return; }
    S.mid = (bid + ask) / 2;
    if (!S.base) {
      const tick = cfg.data.tickSize > 0 ? +cfg.data.tickSize : inferTick(book), wanted = nice(S.mid * 0.00001);
      // La riga base non è mai più fine del tick, altrimenti compaiono righe vuote
      S.base = tick ? +(tick * Math.max(1, Math.round(wanted / tick))).toPrecision(8) : wanted;
      syncQuick();
    }
    const half = cfg.data.levels, lo = Math.floor(S.mid / S.base) - half, data = new Float32Array(half * 2);
    for (const m of [book.bids, book.asks]) for (const [p, q] of m) {
      const i = Math.floor(p / S.base + 1e-6) - lo;
      if (i >= 0 && i < data.length) data[i] += q;
    }
    const slot = Math.floor(now / cfg.data.slotMs), prev = S.cols[S.cols.length - 1];
    const col = Object.assign({ slot, time: now, lo, data, bid, ask, vwap: S.vw.v ? S.vw.pv / S.vw.v : 0 }, S.trades);
    S.trades = blank();
    if (prev && prev.slot === slot) {
      col.buy += prev.buy; col.sell += prev.sell; col.pv += prev.pv; col.thi = Math.max(col.thi, prev.thi); col.tlo = Math.min(col.tlo, prev.tlo);
      for (const [i, e] of prev.tp) { const x = col.tp.get(i); if (x) { x[0] += e[0]; x[1] += e[1]; } else col.tp.set(i, e.slice()); }
      S.cols.pop();
    }
    // Ritardi del timer (scheda in background): si riempie solo se il feed non si è interrotto
    else if (prev && !S.gap && slot - prev.slot <= 4) for (let t = prev.slot + 1; t < slot; t++) S.cols.push(Object.assign({}, prev, { slot: t, buy: 0, sell: 0, pv: 0, thi: 0, tlo: Infinity, tp: EMPTY }));
    S.gap = false; S.cols.push(col);
    const max = Math.ceil(cfg.data.historyMinutes * 60000 / cfg.data.slotMs);
    if (S.cols.length > max) S.cols.splice(0, S.cols.length - max);
    analyze(col);
    if (!ui.paused) dirty = true;
  }

  /* ---------- disegno ---------- */
  const decimals = () => { let d = 0; while (d < 10 && Math.abs(S.base * 10 ** d - Math.round(S.base * 10 ** d)) > 1e-6) d++; return d; };
  const qfmt = q => { const a = Math.abs(q); return a >= 1e6 ? (q / 1e6).toFixed(1) + 'M' : a >= 1000 ? (q / 1000).toFixed(1) + 'k' : a >= 10 ? q.toFixed(0) : a >= 1 ? q.toFixed(1) : q.toFixed(3); };
  function time(t) {
    const o = { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' };
    try { return new Date(t).toLocaleTimeString(cfg.locale, cfg.timeZone ? Object.assign({ timeZone: cfg.timeZone }, o) : o); }
    catch (e) { return new Date(t).toLocaleTimeString(); }
  }
  const per = () => Math.max(1, Math.round(cfg.view.columnMs / cfg.data.slotMs));
  function columns(list, n) {
    const k = per(), out = new Array(n), end = Math.floor(list[list.length - 1].slot / k) - ui.offset;
    for (let i = list.length - 1; i >= 0; i--) {
      const c = list[i], x = n - 1 - (end - Math.floor(c.slot / k));
      if (x >= n) continue;
      if (x < 0) break;
      const a = out[x] || (out[x] = { x, src: c, buy: 0, sell: 0, pv: 0 });
      a.buy += c.buy; a.sell += c.sell; a.pv += c.pv;
    }
    return out;
  }
  function sumRow(c, idx, g) {
    let s = 0; const from = idx * g - c.lo;
    for (let i = Math.max(0, from), end = Math.min(c.data.length, from + g); i < end; i++) s += c.data[i];
    return s;
  }

  function draw() {
    const v = cfg.view, p = cfg.panels, b = cfg.bubbles, list = ui.replay ? ui.replay.cols.slice(0, ui.replay.i) : ui.paused ? frozen : S.cols, fs = cfg.font.size;
    const font = `${fs}px ${cfg.font.family}`;
    ctx.fillStyle = theme.background; ctx.fillRect(0, 0, W, H); ctx.font = font; ctx.textBaseline = 'middle';
    if (!list || !list.length) { ctx.fillStyle = theme.muted; ctx.fillText(S.detail || cfg.labels.waiting, 16, 24); return; }
    const lc = list[list.length - 1], mid = (lc.bid + lc.ask) / 2;
    const domW = p.dom && W >= 600 ? p.domWidth : 0, subH = p.volume && H >= 420 ? p.volumeHeight : 0, timeH = fs + 9;
    const pw = W - p.axisWidth - domW, ph = H - timeH - subH, rh = v.rowHeight, cw = v.colWidth;
    if (pw < 40 || ph < 40) return;
    const g = v.group || Math.max(1, Math.round(nice(Math.max(1, mid * v.rangePct / 100 / S.base / (ph / rh)))));
    const step = g * S.base, rows = Math.ceil(ph / rh) + 1;
    if (ui.center === null || (v.followPrice && !ui.paused && !ui.manual && Math.abs(mid - ui.center) > rows * step * 0.22)) ui.center = mid;
    const top = ui.center + ph / 2 / rh * step, first = Math.floor(top / step);
    const Y = price => (top - price) / step * rh, X = i => i * cw;
    const n = Math.max(1, Math.ceil(pw * (1 - v.rightGapPct / 100) / cw)), cols = columns(list, n), shown = cols.filter(Boolean);
    const kk = per(), endB = Math.floor(lc.slot / kk) - ui.offset, xs = slot => n - 1 - (endB - Math.floor(slot / kk));

    const cells = [], sizes = [];
    for (const c of shown) {
      const vals = new Float64Array(rows);
      for (let r = 0; r < rows; r++) { const s = vals[r] = sumRow(c.src, first - r, g); if (s && (r + c.x) % 5 === 0) sizes.push(s); }
      cells.push([c.x, vals]);
    }
    sizes.sort((x, y) => x - y);
    const ref = (sizes[Math.min(sizes.length - 1, Math.floor(sizes.length * v.percentile / 100))] || 1) / v.contrast;
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, pw, ph); ctx.clip();
    for (const [x, vals] of cells) for (let r = 0; r < rows; r++) {
      if (!vals[r]) continue;
      ctx.fillStyle = lut[Math.min(255, Math.floor((vals[r] / ref) ** v.gamma * 235))];
      ctx.fillRect(X(x), Y((first - r + 1) * step), cw + 0.5, Math.max(1, rh - 0.5));
    }
    if (p.bidAsk) for (const [key, color] of [['bid', theme.bid], ['ask', theme.ask]]) {
      ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.beginPath();
      let pen = false;
      for (let i = 0; i < n; i++) {
        const c = cols[i]; if (!c) { pen = false; continue; }
        const y = Y(c.src[key]); pen ? ctx.lineTo(X(i), y) : ctx.moveTo(X(i), y); ctx.lineTo(X(i + 1), y); pen = true;
      }
      ctx.stroke();
    }
    const vols = shown.map(c => c.buy + c.sell).filter(Boolean).sort((x, y) => x - y);
    const big = vols[Math.floor(vols.length * 0.98)] || 1;
    if (b.show) for (const c of shown) {
      const q = c.buy + c.sell; if (!q || q < big * b.minRatio) continue;
      const r = Math.min(b.maxRadius, 2 + Math.sqrt(q / big) * b.size), x = X(c.x) + cw / 2, y = Y(c.pv / q), cut = y - r + 2 * r * c.buy / q;
      ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI);
      if (b.style === 'ring') { ctx.strokeStyle = c.buy >= c.sell ? theme.buy : theme.sell; ctx.lineWidth = 2; ctx.stroke(); }
      else {
        ctx.clip(); ctx.fillStyle = theme.buy; ctx.fillRect(x - r, y - r, 2 * r, cut - y + r); ctx.fillStyle = theme.sell; ctx.fillRect(x - r, cut, 2 * r, y + r - cut);
        if (b.style === 'sphere') {
          const sh = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, 0, x, y, r);
          sh.addColorStop(0, 'rgba(255,255,255,.45)'); sh.addColorStop(0.45, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(0,0,0,.45)');
          ctx.fillStyle = sh; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
        }
      }
      ctx.restore();
      if (b.labels && r >= 13) { ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText(qfmt(q), x, y); ctx.textAlign = 'left'; }
    }
    const A = cfg.analysis, base0 = S.base;
    function glyph(t, x, y, c) {
      ctx.strokeStyle = c; ctx.fillStyle = c; ctx.lineWidth = 1.5; ctx.beginPath();
      if (t === 'pull') { ctx.moveTo(x - 4, y - 4); ctx.lineTo(x + 4, y + 4); ctx.moveTo(x + 4, y - 4); ctx.lineTo(x - 4, y + 4); ctx.stroke(); }
      else if (t === 'filled') { ctx.arc(x, y, 4, 0, 6.3); ctx.stroke(); }
      else if (t === 'iceberg') { ctx.moveTo(x, y - 5); ctx.lineTo(x + 5, y); ctx.lineTo(x, y + 5); ctx.lineTo(x - 5, y); ctx.closePath(); ctx.fill(); }
      else ctx.strokeRect(x - 4, y - 4, 8, 8);
    }
    if (A.vwap) {
      ctx.strokeStyle = theme.vwap; ctx.lineWidth = 1.2; ctx.beginPath();
      let pen = false;
      for (let i = 0; i < n; i++) { const c = cols[i]; if (!c || !c.src.vwap) { pen = false; continue; } const y = Y(c.src.vwap); pen ? ctx.lineTo(X(i) + cw / 2, y) : ctx.moveTo(X(i) + cw / 2, y); pen = true; }
      ctx.stroke();
    }
    ctx.setLineDash([8, 4]); ctx.strokeStyle = theme.line; ctx.lineWidth = 1;
    for (const d of cfg.drawings[S.symbol] || []) { const y = Y(d.price); if (y < 0 || y > ph) continue; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(pw, y); ctx.stroke(); }
    ctx.setLineDash([]);
    if (A.walls && list === S.cols) for (const [k, w] of S.walls) {
      const x0 = Math.max(0, xs(w.slot)); if (x0 >= n) continue;
      const yTop = Y((k + 1) * base0), h = Math.max(2, Y(k * base0) - yTop);
      ctx.strokeStyle = theme.wall; ctx.globalAlpha = 0.9; ctx.lineWidth = 1; ctx.strokeRect(X(x0) + 0.5, yTop + 0.5, X(n) - X(x0), h); ctx.globalAlpha = 1;
      ctx.fillStyle = theme.wall; ctx.fillText(qfmt(w.qty), X(n) + 3, yTop + h / 2);
    }
    for (const m of S.marks) {
      if (m.type === 'pull' || m.type === 'filled' ? !A.walls : m.type === 'iceberg' ? !A.icebergs : !A.absorption) continue;
      if (list !== S.cols && m.slot > lc.slot) continue;
      const x = xs(m.slot); if (x < 0 || x >= n) continue;
      const y = Y(m.price + base0 / 2), col2 = m.type === 'pull' ? theme.pull : m.type === 'iceberg' ? theme.iceberg : m.type === 'absorb' ? theme.absorb : theme.wall;
      glyph(m.type, X(x) + cw / 2, y, col2); ctx.fillStyle = col2; ctx.fillText(qfmt(m.qty), X(x) + cw / 2 + 8, y);
    }
    S.profile = null;
    if (p.profile) {
      const s0 = p.profileRange === 'all' || !shown.length ? -Infinity : Math.floor(shown[0].src.slot / kk) * kk, rv = new Float64Array(rows * 2);
      for (let li = list.length - 1; li >= 0; li--) {
        const c = list[li]; if (c.slot < s0) break;
        for (const [i, e] of c.tp) { const r = first - Math.floor(i / g); if (r >= 0 && r < rows) { rv[2 * r] += e[0]; rv[2 * r + 1] += e[1]; } }
      }
      let mx = 0, poc = -1, tot = 0;
      for (let r = 0; r < rows; r++) { const t = rv[2 * r] + rv[2 * r + 1]; tot += t; if (t > mx) { mx = t; poc = r; } }
      if (mx > 0) {
        let lo = poc, hi = poc, acc = mx;
        while (acc < tot * 0.7 && (lo > 0 || hi < rows - 1)) {
          const a = lo > 0 ? rv[2 * (lo - 1)] + rv[2 * (lo - 1) + 1] : -1, c2 = hi < rows - 1 ? rv[2 * (hi + 1)] + rv[2 * (hi + 1) + 1] : -1;
          if (a >= c2) { lo--; acc += a; } else { hi++; acc += c2; }
        }
        const PW = p.profileWidth;
        for (let r = 0; r < rows; r++) {
          const sb = rv[2 * r], ss = rv[2 * r + 1]; if (!(sb + ss)) continue;
          const y = Y((first - r + 1) * step), hh = Math.max(1, rh - 1), ws = ss / mx * PW, wb = sb / mx * PW;
          ctx.globalAlpha = r >= lo && r <= hi ? 0.6 : 0.3;
          ctx.fillStyle = theme.sell; ctx.fillRect(pw - ws, y, ws, hh); ctx.fillStyle = theme.buy; ctx.fillRect(pw - ws - wb, y, wb, hh);
        }
        ctx.globalAlpha = 1;
        const pocP = (first - poc) * step + step / 2, vah = (first - lo + 1) * step, val = (first - hi) * step;
        S.profile = { poc: pocP, vah, val, volume: tot };
        if (p.profilePoc) {
          ctx.lineWidth = 1; ctx.setLineDash([2, 3]);
          ctx.strokeStyle = theme.cvd; ctx.beginPath(); ctx.moveTo(0, Y(pocP)); ctx.lineTo(pw, Y(pocP)); ctx.stroke();
          ctx.strokeStyle = theme.muted; ctx.beginPath(); ctx.moveTo(0, Y(vah)); ctx.lineTo(pw, Y(vah)); ctx.moveTo(0, Y(val)); ctx.lineTo(pw, Y(val)); ctx.stroke();
          ctx.setLineDash([]); ctx.textAlign = 'right'; ctx.fillStyle = theme.cvd; ctx.fillText('POC ' + pocP.toFixed(decimals()), pw - PW - 6, Y(pocP) - 7);
          ctx.fillStyle = theme.muted; ctx.fillText('VAH ' + vah.toFixed(decimals()), pw - PW - 6, Y(vah) - 7); ctx.fillText('VAL ' + val.toFixed(decimals()), pw - PW - 6, Y(val) + 7); ctx.textAlign = 'left';
        }
      }
    }
    ctx.restore();

    const lastCol = shown.length ? shown[shown.length - 1].src : null;
    if (domW && lastCol) {
      const vals = []; for (let r = 0; r < rows; r++) vals.push(sumRow(lastCol, first - r, g));
      const max = Math.max(1e-12, ...vals);
      ctx.save(); ctx.beginPath(); ctx.rect(pw, 0, domW, ph); ctx.clip();
      for (let r = 0; r < rows; r++) {
        if (!vals[r]) continue;
        const price = (first - r) * step, y = Y(price + step);
        ctx.globalAlpha = 0.55; ctx.fillStyle = price < lastCol.bid ? theme.bid : theme.ask; ctx.fillRect(pw, y, vals[r] / max * (domW - 4), Math.max(1, rh - 1)); ctx.globalAlpha = 1;
        if (rh >= fs - 1) { ctx.fillStyle = theme.text; ctx.fillText(qfmt(vals[r]), pw + 4, y + rh / 2); }
      }
      ctx.restore();
    }

    const every = Math.max(1, Math.round(nice(Math.max(1, (fs + 8) / rh)))), ax = W - p.axisWidth;
    ctx.fillStyle = theme.muted;
    for (let r = 0; r < rows; r++) { const idx = first - r; if (idx % every) continue; const y = Y(idx * step); if (y > 6 && y < ph - 6) ctx.fillText((idx * step).toFixed(decimals()), ax + 8, y); }
    function tag(text, y, bg, fg) { ctx.fillStyle = bg; ctx.fillRect(ax, y - fs * 0.8, p.axisWidth, fs * 1.6); ctx.fillStyle = fg; ctx.fillText(text, ax + 8, y); }
    const lp = S.last === null || ui.replay ? mid : S.last, ly = Y(lp);
    if (p.lastPrice && ly > 0 && ly < ph) {
      ctx.setLineDash([6, 5]); ctx.strokeStyle = theme.bid; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(pw * (1 - v.rightGapPct / 100), ly); ctx.lineTo(ax, ly); ctx.stroke(); ctx.setLineDash([]);
      tag(lp.toFixed(decimals()), ly, theme.lastTag || theme.bid, theme.lastTagText || '#000');
    }
    for (const d of cfg.drawings[S.symbol] || []) { const y = Y(d.price); if (y > 0 && y < ph) tag(d.price.toFixed(decimals()), y, theme.line, '#000'); }
    if (subH) {
      const base = ph + subH - 2, max = vols.length ? vols[vols.length - 1] : 1, line = [];
      let cvd = 0;
      for (const c of shown) {
        const hb = c.buy / max * (subH - 8), hs = c.sell / max * (subH - 8), bw = Math.max(1, cw - 1);
        if (p.volumeMode === 'delta') { const dl = (c.buy - c.sell) / max * (subH - 8) / 2, m0 = base - (subH - 8) / 2; ctx.fillStyle = dl >= 0 ? theme.buy : theme.sell; ctx.fillRect(X(c.x), dl >= 0 ? m0 - dl : m0, bw, Math.max(1, Math.abs(dl))); }
        else { ctx.fillStyle = theme.sell; ctx.fillRect(X(c.x), base - hs, bw, hs); ctx.fillStyle = theme.buy; ctx.fillRect(X(c.x), base - hs - hb, bw, hb); }
        cvd += c.buy - c.sell; line.push([X(c.x), cvd]);
      }
      ctx.fillStyle = theme.volText || theme.text; ctx.fillText(cfg.labels.volume, 6, ph + 9);
      if (p.cvd && line.length) {
        let lo = Infinity, hi = -Infinity; for (const l of line) { lo = Math.min(lo, l[1]); hi = Math.max(hi, l[1]); }
        ctx.strokeStyle = theme.cvd; ctx.lineWidth = 1.2; ctx.beginPath();
        line.forEach(([x, val], i) => ctx[i ? 'lineTo' : 'moveTo'](x, base - (val - lo) / (hi - lo || 1) * (subH - 10))); ctx.stroke();
        ctx.fillStyle = theme.cvd; ctx.fillText(`${cfg.labels.cvd} ${cvd > 0 ? '+' : ''}${qfmt(cvd)}`, 60, ph + 9);
      }
      ctx.strokeStyle = theme.divider || theme.border; ctx.beginPath(); ctx.moveTo(0, ph + 0.5); ctx.lineTo(W, ph + 0.5); ctx.stroke();
    }
    const gapCols = Math.ceil((fs * 90 / 11) / cw), k = per();
    for (const c of shown) {
      if (Math.floor(c.src.slot / k) % gapCols) continue;
      if (p.timeGrid) { ctx.setLineDash([2, 4]); ctx.globalAlpha = theme.grid ? 1 : 0.4; ctx.strokeStyle = theme.grid || theme.muted; ctx.beginPath(); ctx.moveTo(X(c.x), 0); ctx.lineTo(X(c.x), ph); ctx.stroke(); ctx.globalAlpha = 1; ctx.setLineDash([]); }
      ctx.fillStyle = theme.muted; ctx.fillText(time(c.src.time), Math.max(2, X(c.x) - fs * 25 / 11), H - timeH / 2);
    }
    // Avviso di sicurezza: un grafico fermo non deve mai sembrare in tempo reale
    const warn = ui.replay ? `${cfg.labels.replay} x${ui.replay.speed}` : S.isDemo ? cfg.labels.demo : S.state !== 'live' ? `${cfg.labels.notLive} (${S.detail})` : '';
    if (warn) { ctx.font = `bold ${fs + 2}px ${cfg.font.family}`; ctx.fillStyle = '#000'; ctx.fillRect(6, 6, ctx.measureText(warn).width + 12, fs + 12); ctx.fillStyle = S.isDemo || ui.replay ? '#ffb300' : '#ff6b6b'; ctx.fillText(warn, 12, 12 + fs / 2); ctx.font = font; }
    if (p.tape && S.tape.length && !ui.replay) S.tape.slice(-8).reverse().forEach((t, i) => { ctx.fillStyle = t.side === 'buy' ? theme.buy : theme.sell; ctx.fillText(`${time(t.time)} ${t.price.toFixed(decimals())} ${qfmt(t.qty)}`, 8, (warn ? 38 : 16) + i * (fs + 3)); });
    if (!ui.replay) {
      const nowT = Date.now(), recent = S.alerts.filter(a => nowT - a.time < 8000).slice(-5);
      ctx.textAlign = 'right';
      recent.forEach((a, i) => {
        const txt = (a.demo ? '[DEMO] ' : '') + a.text, w = ctx.measureText(txt).width + 12, y = 16 + i * (fs + 9);
        ctx.fillStyle = theme.tip || theme.control; ctx.fillRect(pw - w - 6, y - fs / 2 - 3, w, fs + 8);
        ctx.fillStyle = a.side === 'buy' || a.side === 'bid' ? theme.buy : a.side === 'sell' || a.side === 'ask' ? theme.sell : theme.text; ctx.fillText(txt, pw - 12, y + 1);
      });
      ctx.textAlign = 'left';
    }
    const me = ui.measure;
    if (me) {
      const xa = (n - 1 - (endB - me.b0)) * cw + cw / 2, xb = (n - 1 - (endB - me.b1)) * cw + cw / 2, ya = Y(me.p0), yb = Y(me.p1);
      ctx.fillStyle = theme.line; ctx.globalAlpha = 0.18; ctx.fillRect(Math.min(xa, xb), Math.min(ya, yb), Math.abs(xb - xa), Math.abs(yb - ya)); ctx.globalAlpha = 1;
      ctx.strokeStyle = theme.line; ctx.lineWidth = 1; ctx.strokeRect(Math.min(xa, xb) + 0.5, Math.min(ya, yb) + 0.5, Math.abs(xb - xa), Math.abs(yb - ya));
      const dp = me.p1 - me.p0, txt = `${dp >= 0 ? '+' : ''}${dp.toFixed(decimals())} (${(dp / me.p0 * 100).toFixed(3)}%)  ${(Math.abs(me.b1 - me.b0) * cfg.view.columnMs / 1000).toFixed(0)}s`;
      const w = ctx.measureText(txt).width + 12, x = Math.max(0, Math.min(Math.max(xa, xb) + 8, pw - w)), y = Math.max(12, Math.min(ph - 12, yb));
      ctx.fillStyle = theme.tip || theme.control; ctx.fillRect(x, y - 10, w, 20); ctx.fillStyle = theme.text; ctx.fillText(txt, x + 6, y);
    }
    view = { pw, ph, top, step, g, cols, n, endB };

    const m = ui.mouse;
    if (p.crosshair && m && m.x < pw && m.y < ph) {
      const idx = Math.floor((top - m.y / rh * step) / step), c = cols[Math.floor(m.x / cw)];
      ctx.strokeStyle = theme.cross || theme.muted; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(m.x, 0); ctx.lineTo(m.x, ph); ctx.moveTo(0, m.y); ctx.lineTo(ax, m.y); ctx.stroke();
      tag((idx * step).toFixed(decimals()), m.y, theme.crossTag || theme.control, theme.text);
      if (c) {
        const text = `${time(c.src.time)}  liq ${qfmt(sumRow(c.src, idx, g))}  buy ${qfmt(c.buy)}  sell ${qfmt(c.sell)}`;
        const w = ctx.measureText(text).width + 12, x = Math.max(0, Math.min(m.x + 12, pw - w)), y = m.y < 40 ? m.y + 18 : m.y - 18;
        ctx.fillStyle = theme.tip || theme.control; ctx.fillRect(x, y - 10, w, 20); ctx.fillStyle = theme.text; ctx.fillText(text, x + 6, y);
      }
    }
  }

  /* ---------- impostazioni ---------- */
  function el(tag, props, ...kids) { const e = Object.assign(doc.createElement(tag), props); e.append(...kids); return e; }
  function buildSettings() {
    panel.replaceChildren(el('button', { textContent: cfg.labels.close, onclick: () => panel.hidden = true }));
    for (const [path, label, type, a, b, s] of SCHEMA) {
      const val = read(cfg, path);
      let input, out = '';
      if (type === 'select') { input = el('select', {}, ...a.map(x => el('option', { value: x, textContent: x }))); input.value = val; }
      else if (type === 'check') input = el('input', { type: 'checkbox', checked: val });
      else { input = el('input', { type: 'range', min: a, max: b, step: s }); input.value = val; out = el('output', { textContent: val }); }
      input.dataset.path = path;
      const heavy = path.startsWith('data.');
      input.addEventListener(type === 'range' && !heavy ? 'input' : 'change', () => {
        const x = type === 'check' ? input.checked : input.value;
        if (out) out.textContent = x;
        // Scegliendo un tema si azzerano i colori personalizzati
        change(path === 'theme' ? { theme: x, colors: null } : nest(path, x));
        if (path === 'theme') buildSettings();
      });
      panel.append(el('label', {}, label, el('span', {}, input, out)));
    }
    for (const k of COLOR_KEYS) {
      const input = el('input', { type: 'color', value: theme[k] });
      input.addEventListener('input', () => change({ colors: { [k]: input.value } }));
      panel.append(el('label', {}, 'Colore ' + k, input));
    }
    theme.heat.forEach((hex, i) => {
      const input = el('input', { type: 'color', value: hex });
      input.addEventListener('input', () => { const heat = theme.heat.slice(); heat[i] = input.value; change({ colors: { heat } }); });
      panel.append(el('label', {}, 'Heatmap livello ' + (i + 1), input));
    });
    const msg2 = el('span', {}), speed = el('select', {}, ...[1, 2, 5, 10, 30].map(x => el('option', { value: x, textContent: 'x' + x })));
    speed.value = 5;
    const file = el('input', { type: 'file', accept: '.json,.gz,application/json,application/gzip', hidden: true });
    const run = fn => async () => { try { msg2.textContent = ''; await fn(); } catch (e) { msg2.textContent = ' ' + (e.message || e); } };
    file.addEventListener('change', run(async () => { if (file.files[0]) await importHistory(file.files[0]); file.value = ''; }));
    const btn = (t, fn) => el('button', { textContent: t, onclick: run(fn) });
    panel.append(el('p', { textContent: 'Preset e strumenti' }),
      el('div', {}, btn('Preset base', async () => { preset('base', true); buildSettings(); }), btn('Preset order flow completo', async () => { preset('completo', true); buildSettings(); })),
      el('div', {}, btn('Salva immagine', async () => save(await snapshot(), `heatmap-${S.symbol}.png`)), btn('Esporta storico', async () => save(await exportHistory(), `storico-${S.symbol}.json.gz`)), btn('Importa storico', async () => file.click()), file),
      el('div', {}, btn('Replay', async () => replay(speed.value)), speed, btn('Ferma replay', async () => stopReplay()), btn('Cancella linee', async () => change({ drawings: { [S.symbol]: [] } }))), msg2);
    const area = el('textarea', { value: JSON.stringify(getOptions(), null, 2), ariaLabel: cfg.labels.exportImport });
    const msg = el('span', {});
    panel.append(el('p', { textContent: cfg.labels.exportImport }), area,
      el('button', { textContent: cfg.labels.apply, onclick: () => { try { const j = JSON.parse(area.value); setOptions(j, true); buildSettings(); } catch (e) { msg.textContent = ' ' + cfg.labels.badJson; } } }),
      el('button', { textContent: cfg.labels.reset, onclick: () => { overrides = {}; persist(); update(validate(initial)); buildSettings(); } }), msg);
  }
  function persist() { if (initial.persistKey) try { localStorage.setItem(initial.persistKey, JSON.stringify(overrides)); } catch (e) {} }
  function change(partial) { setOptions(partial, true); }
  function setOptions(partial, remember) {
    partial = merge({}, partial);
    ['persistKey', 'provider', 'onPrice', 'onStatus', 'onTrade', 'onAlert'].forEach(k => delete partial[k]);
    // La sorgente demo si decide solo da codice, mai da JSON importato o salvato
    if (remember) delete partial.demo;
    const base = merge(cfg, partial);
    if (partial.colors === null) base.colors = {};
    if (remember) { overrides = merge(overrides, partial); if (partial.colors === null) overrides.colors = {}; persist(); }
    update(validate(base));
  }
  function update(next) {
    const restart = ['symbol', 'demo'].some(k => next[k] !== cfg[k]) || JSON.stringify(next.data) !== JSON.stringify(cfg.data);
    if (next.view.group !== cfg.view.group || next.view.columnMs !== cfg.view.columnMs) ui.offset = 0;
    cfg = next; applyTheme(); if (restart) start();
  }
  function getOptions() { const o = JSON.parse(JSON.stringify(cfg)); delete o.persistKey; delete o.demo; return o; }

  /* ---------- interazioni ---------- */
  function center() { ui.center = null; ui.manual = false; ui.offset = 0; dirty = true; }
  function pause(on = !ui.paused) { ui.paused = on; frozen = on ? S.cols.slice() : null; $('[data-a=pause]').textContent = cfg.labels[on ? 'resume' : 'pause']; dirty = true; }
  function setSymbol(sym) { setOptions({ symbol: sym }); symInput.value = cfg.symbol; }
  symInput.addEventListener('change', () => setSymbol(symInput.value));
  root.querySelectorAll('[data-q]').forEach(e => e.addEventListener('input', () => change(nest(e.dataset.q, +e.value))));
  $('.ofh-bar').addEventListener('click', e => {
    const a = e.target.dataset.a;
    if (a === 'pause') pause();
    if (a === 'center') center();
    if (a === 'hline' || a === 'measure') setTool(a);
    if (a === 'retry') start();
    if (a === 'settings') { if (panel.hidden) buildSettings(); panel.hidden = !panel.hidden; }
  });
  // Con la barra nascosta le impostazioni si aprono con il tasto destro
  canvas.addEventListener('contextmenu', e => { e.preventDefault(); const hit = lineAt(e.offsetX, e.offsetY); if (hit >= 0) return removeLine(hit); buildSettings(); panel.hidden = false; });
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    const key = e.shiftKey ? 'colWidth' : 'rowHeight', dir = (e.deltaY || e.deltaX) > 0 ? -1 : 1;
    const cur = cfg.view[key]; change({ view: { [key]: Math.round(cur + dir * Math.max(1, cur * 0.15)) } });
  }, { passive: false });
  let drag = null;
  canvas.addEventListener('pointerdown', e => {
    if (e.button) return;
    canvas.focus({ preventScroll: true });
    if (ui.tool === 'measure' && view && e.offsetX < view.pw && e.offsetY < view.ph) { const q = pt(e.offsetX, e.offsetY); ui.measure = { b0: q.b, p0: q.p, b1: q.b, p1: q.p }; drag = { measure: true }; canvas.setPointerCapture(e.pointerId); return; }
    drag = { x: e.offsetX, y: e.offsetY, center: ui.center, offset: ui.offset, moved: false }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => {
    ui.mouse = { x: e.offsetX, y: e.offsetY }; dirty = true;
    if (!drag || !view) return;
    if (drag.measure) { const q = pt(e.offsetX, e.offsetY); ui.measure.b1 = q.b; ui.measure.p1 = q.p; return; }
    const dx = e.offsetX - drag.x, dy = e.offsetY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    if (drag.moved) { ui.manual = true; ui.center = drag.center + dy / cfg.view.rowHeight * view.step; ui.offset = Math.max(0, drag.offset + Math.round(dx / cfg.view.colWidth)); }
  });
  canvas.addEventListener('pointerup', e => {
    if (drag?.measure) { drag = null; ui.tool = null; syncTools(); dirty = true; return; }
    if (drag && !drag.moved && ui.tool === 'hline' && view && e.offsetX < view.pw && e.offsetY < view.ph) { addLine(e.offsetY); drag = null; return; }
    if (drag && !drag.moved && view && e.offsetX < view.pw && e.offsetY < view.ph) {
      const price = +(Math.floor((view.top - e.offsetY / cfg.view.rowHeight * view.step) / view.step) * view.step).toFixed(decimals());
      // live=false se in pausa, su storico, demo o feed non aggiornato: NON usare per ordini
      const detail = Object.assign(getStatus(), { price }); detail.live = detail.live && !ui.paused && !ui.offset;
      events.price?.(detail);
      root.dispatchEvent(new CustomEvent('orderflow:price', { bubbles: true, detail }));
    }
    drag = null;
  });
  canvas.addEventListener('pointercancel', () => drag = null);
  canvas.addEventListener('pointerleave', () => { ui.mouse = null; dirty = true; });
  canvas.addEventListener('dblclick', center);
  canvas.tabIndex = 0;
  canvas.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'p') pause(); else if (k === 'c') center(); else if (k === 'h') setTool('hline'); else if (k === 'm') setTool('measure');
    else if (k === 's') { if (panel.hidden) buildSettings(); panel.hidden = !panel.hidden; }
    else if (k === '+' || k === '=') change({ view: { rowHeight: cfg.view.rowHeight + 1 } });
    else if (k === '-') change({ view: { rowHeight: cfg.view.rowHeight - 1 } });
    else if (k === 'escape') { ui.tool = null; ui.measure = null; stopReplay(); panel.hidden = true; syncTools(); }
    else return;
    e.preventDefault(); dirty = true;
  });
  const pt = (x, y) => ({ b: view.endB - (view.n - 1 - Math.floor(x / cfg.view.colWidth)), p: view.top - y / cfg.view.rowHeight * view.step });
  function syncTools() { root.querySelectorAll('.ofh-t').forEach(b => b.setAttribute('aria-pressed', ui.tool === b.dataset.a)); canvas.style.cursor = ui.tool ? 'cell' : ''; }
  function setTool(t) { ui.tool = ui.tool === t ? null : t; ui.measure = null; syncTools(); dirty = true; }
  function addLine(y) {
    const price = +pt(0, y).p.toFixed(decimals()), arr = (cfg.drawings[S.symbol] || []).concat([{ type: 'hline', price, alert: true }]);
    ui.tool = null; syncTools(); change({ drawings: { [S.symbol]: arr } });
  }
  function lineAt(x, y) {
    if (!view || x >= view.pw || y >= view.ph) return -1;
    return (cfg.drawings[S.symbol] || []).findIndex(d => Math.abs((view.top - d.price) / view.step * cfg.view.rowHeight - y) <= 5);
  }
  function removeLine(i) { const arr = (cfg.drawings[S.symbol] || []).slice(); arr.splice(i, 1); change({ drawings: { [S.symbol]: arr } }); }

  /* ---------- replay, esportazione, immagine ---------- */
  function stopReplay() { clearInterval(replayTimer); replayTimer = null; if (ui.replay) { ui.replay = null; dirty = true; } }
  function replay(speed = 5) {
    if (!S || S.cols.length < 2) throw new Error('storico insufficiente');
    stopReplay(); speed = Math.min(60, Math.max(1, +speed || 5));
    const rp = ui.replay = { cols: S.cols.slice(), i: 1, f: 1, speed };
    replayTimer = setInterval(() => {
      rp.f = Math.min(rp.cols.length, rp.f + speed * 100 / cfg.data.slotMs); rp.i = Math.floor(rp.f); dirty = true;
      if (rp.f >= rp.cols.length) { clearInterval(replayTimer); replayTimer = null; }
    }, 100);
    dirty = true;
  }
  function snapshot() { return new Promise((res, rej) => canvas.toBlob(b => b ? res(b) : rej(new Error('immagine non disponibile')), 'image/png')); }
  async function exportHistory() {
    if (!S.cols.length) throw new Error('nessuno storico da esportare');
    const L = cfg.exportLevels;
    const cols = S.cols.map(c => {
      const m = Math.floor((c.bid + c.ask) / 2 / S.base) - c.lo, d = [], tp = [];
      for (let i = Math.max(0, m - L); i < Math.min(c.data.length, m + L); i++) if (c.data[i] > 0) d.push(i, +c.data[i].toPrecision(5));
      for (const [i, e] of c.tp) tp.push(i, e[0], e[1]);
      return { s: c.slot, t: c.time, lo: c.lo, n: c.data.length, bid: c.bid, ask: c.ask, b: c.buy, se: c.sell, pv: c.pv, hi: c.thi, tl: c.tlo === Infinity ? 0 : c.tlo, vw: c.vwap, d, tp };
    });
    const blob = new Blob([JSON.stringify({ v: 1, symbol: S.symbol, base: S.base, slotMs: cfg.data.slotMs, marks: S.marks, cols })], { type: 'application/json' });
    return typeof CompressionStream === 'undefined' ? blob : new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob();
  }
  async function importHistory(src, o = {}) {
    let blob = src instanceof Blob ? src : new Blob([JSON.stringify(src)]);
    const head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
    if (head[0] === 0x1f && head[1] === 0x8b) blob = await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).blob();
    const j = JSON.parse(await blob.text());
    if (!j || j.v !== 1 || !Array.isArray(j.cols) || !j.cols.length || !(j.base > 0)) throw new Error('file di storico non valido');
    const cols = j.cols.map(c => {
      const data = new Float32Array(Math.min(20000, Math.max(0, +c.n || 0)));
      for (let i = 0; i + 1 < c.d.length; i += 2) if (c.d[i] < data.length) data[c.d[i]] = c.d[i + 1];
      const tp = new Map(); for (let i = 0; i + 2 < c.tp.length; i += 3) tp.set(c.tp[i], [c.tp[i + 1], c.tp[i + 2]]);
      return { slot: c.s, time: c.t, lo: c.lo, data, bid: c.bid, ask: c.ask, buy: c.b, sell: c.se, pv: c.pv, thi: c.hi, tlo: c.tl || Infinity, vwap: c.vw, tp };
    });
    setOptions({ symbol: j.symbol, data: { slotMs: j.slotMs } }, false);
    stop(); stopReplay(); ui.measure = null;
    S.source = null; S.cols = cols; S.base = j.base; S.marks = Array.isArray(j.marks) ? j.marks : []; S.last = null; S.walls.clear();
    S.mid = (cols[cols.length - 1].bid + cols[cols.length - 1].ask) / 2; ui.center = null;
    syncQuick(); setStatus('replay', 'storico importato, non in tempo reale');
    if (o.replay) replay(o.speed);
  }
  function save(blob, name) { const a = doc.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; doc.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); }
  function preset(name, remember) { if (!PRESETS[name]) throw new Error('preset sconosciuto: ' + name); setOptions(PRESETS[name], remember); }

  const ro = new ResizeObserver(() => {
    const r = canvas.getBoundingClientRect(), d = window.devicePixelRatio || 1;
    W = r.width; H = r.height; canvas.width = W * d; canvas.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0); dirty = true;
  });
  ro.observe(canvas);
  function loop(t) { if (dead) return; if (dirty && t - lastDraw >= 1000 / cfg.maxFps) { dirty = false; lastDraw = t; draw(); } raf = requestAnimationFrame(loop); }

  applyTheme(); start(); raf = requestAnimationFrame(loop);
  return {
    setSymbol, setOptions: p => setOptions(p, false), getOptions, getStatus, pause, center, reconnect: () => start(),
    preset: n => preset(n, false), replay, stopReplay, exportHistory, importHistory, snapshot,
    getMarks: () => S.marks.slice(), getAlerts: () => S.alerts.slice(), getProfile: () => S.profile && Object.assign({}, S.profile), getWalls: () => [...S.walls].map(([k, w]) => ({ price: k * S.base, qty: w.qty, side: w.side, since: w.t0 })),
    destroy() { dead = true; stop(); stopReplay(); cancelAnimationFrame(raf); ro.disconnect(); root.textContent = ''; }
  };
}

return { create, multi, providers: { binance, binanceFutures, demo }, themes: THEMES, defaults: DEFAULTS, presets: PRESETS, util: { validate, inferTick, nice } };
});
