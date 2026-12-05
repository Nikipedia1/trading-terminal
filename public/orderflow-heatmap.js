/**
 * Order Flow Heatmap — UMD (from Claude standalone HTML)
 * Exposes window.OrderflowHeatmap.create(el, opts) → { setSymbol, destroy }
 */
(function (root, factory) {
  if (typeof define === "function" && define.amd) {
    define([], factory);
  } else if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.OrderflowHeatmap = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {

function createOrderflowHeatmap(root, opts = {}) {
  const cfg = Object.assign({
    symbol: 'BTCUSDT',
    rest: 'https://data-api.binance.vision/api/v3/depth',
    stream: 'wss://data-stream.binance.vision/stream?streams=',
    onPrice: null
  }, opts);

  const SLOT = 500;
  const MAX = 3600;
  const HALF = 1500;
  const AXIS = 78, DOM = 110, TIME = 20, SUB = 64;

  root.innerHTML = `<div class="of">
    <div class="of-bar">
      <label>Simbolo <input type="text" list="of-syms" aria-label="Simbolo"></label>
      <datalist id="of-syms"><option>BTCUSDT<option>ETHUSDT<option>SOLUSDT<option>BNBUSDT<option>XRPUSDT<option>DOGEUSDT</datalist>
      <label>Colonna <select data-k="k"><option value="1">0,5s</option><option value="2" selected>1s</option><option value="10">5s</option><option value="30">15s</option></select></label>
      <label>Aggregazione <select data-k="group"></select></label>
      <label>Contrasto <input type="range" data-k="gain" min="0.3" max="3" step="0.1" value="1"></label>
      <label>Bolle min <input type="range" data-k="minBubble" min="0" max="0.6" step="0.02" value="0.04"></label>
      <button data-a="pause">Pausa</button><button data-a="center">Centra</button><button data-a="retry">Riconnetti</button>
      <span class="of-status"></span>
    </div>
    <div class="of-wrap"><canvas></canvas></div>
  </div>`;

  // inject styles once
  if (!document.getElementById('of-heatmap-css')) {
    const st = document.createElement('style');
    st.id = 'of-heatmap-css';
    st.textContent = `
.of{display:flex;flex-direction:column;height:100%;min-height:360px;background:#1b2124;color:#cfd8dc;font:12px ui-monospace,Menlo,Consolas,monospace}
.of-bar{display:flex;flex-wrap:wrap;gap:12px;align-items:center;padding:6px 8px;background:#37474f}
.of-bar label{display:flex;gap:5px;align-items:center;color:#b0bec5}
.of-bar select,.of-bar button,.of-bar input[type=text]{font:inherit;background:#263238;color:#eceff1;border:1px solid #546e7a;padding:3px 7px}
.of-bar input[type=text]{width:90px;text-transform:uppercase}
.of-bar input[type=range]{width:80px}
.of-bar button{cursor:pointer}
.of-status{margin-left:auto}
.of-status b{padding:1px 6px;margin-right:6px;color:#111;background:#90a4ae}
.of-status[data-s=live] b{background:#2ecc71}.of-status[data-s=demo] b{background:#ffb300}.of-status[data-s=down] b{background:#ef5350}
.of-wrap{flex:1;position:relative;min-height:0}
.of-wrap canvas{position:absolute;inset:0;width:100%;height:100%;cursor:crosshair;touch-action:none}
`;
    document.head.appendChild(st);
  }

  const $ = s => root.querySelector(s);
  const canvas = $('canvas'), ctx = canvas.getContext('2d'), symInput = $('input[type=text]');
  const ui = { k: 2, group: 0, gain: 1, minBubble: 0.04, rowH: 5, colW: 4, center: null, offset: 0, paused: false, mouse: null, manual: false };
  let S, gen = 0, dirty = true, W = 0, H = 0, view = null, dead = false;

  function reset(symbol) {
    if (S) { clearTimeout(S.fail); clearTimeout(S.again); S.ws?.close(); }
    S = { symbol, gen: ++gen, bids: new Map(), asks: new Map(), cols: [], base: 0, mid: 0, last: null,
          status: 'load', synced: false, buffer: [], lastU: 0, trades: blank(), demo: null };
    ui.center = null; ui.offset = 0; ui.paused = false; ui.group = 0; ui.manual = false; view = null;
    symInput.value = symbol;
    $('[data-a=pause]').textContent = 'Pausa';
    setStatus('load'); dirty = true;
  }
  function blank() { return { buy: 0, sell: 0, pv: 0 }; }
  function setStatus(s) {
    S.status = s;
    const t = { load: ['…', 'sincronizzazione order book'], live: ['LIVE', 'Binance spot'], down: ['OFFLINE', 'riconnessione…'], demo: ['DEMO', 'dati simulati, non reali'] }[s];
    const el = $('.of-status'); el.dataset.s = s; el.innerHTML = `<b>${t[0]}</b>${t[1]}`;
  }
  const nice = v => { const p = 10 ** Math.floor(Math.log10(v)), f = v / p; return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p; };
  function setBase(mid) {
    S.base = nice(mid * 0.00001);
    const sel = $('[data-k=group]');
    sel.innerHTML = '<option value="0">Auto</option>' + [1, 2, 5, 10, 25, 50, 100].map(m => `<option value="${m}">${fmt(m * S.base)}</option>`).join('');
  }
  const decimals = () => { let d = 0; while (d < 10 && Math.abs(S.base * 10 ** d - Math.round(S.base * 10 ** d)) > 1e-6) d++; return d; };
  const fmt = p => p.toFixed(S.base ? decimals() : 2);
  const qfmt = q => q >= 1000 ? (q / 1000).toFixed(1) + 'k' : q >= 10 ? q.toFixed(0) : q >= 1 ? q.toFixed(1) : q.toFixed(3);

  function connect() {
    const me = S, s = me.symbol.toLowerCase();
    const alive = () => !dead && me === S && !me.demo;
    const ws = me.ws = new WebSocket(`${cfg.stream}${s}@depth@100ms/${s}@aggTrade`);
    me.synced = false; me.buffer = []; me.bids.clear(); me.asks.clear();
    me.fail ??= setTimeout(() => { if (alive() && !me.cols.length) startDemo(); }, 9000);
    ws.onopen = () => alive() && snapshot(me, ws);
    ws.onmessage = ev => {
      if (!alive() || me.ws !== ws) return;
      const d = JSON.parse(ev.data).data;
      if (d.e === 'aggTrade') { if (me.synced) addTrade(+d.p, +d.q, d.m); }
      else if (d.e === 'depthUpdate') { if (me.synced) applyDiff(d, ws); else me.buffer.push(d); }
    };
    ws.onclose = () => {
      if (!alive() || me.ws !== ws) return;
      me.synced = false;
      if (me.cols.length) setStatus('down');
      me.again = setTimeout(() => alive() && connect(), 3000);
    };
  }

  async function snapshot(me, ws) {
    try {
      const r = await fetch(`${cfg.rest}?symbol=${encodeURIComponent(me.symbol)}&limit=5000`, { signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      if (dead || me !== S || me.ws !== ws || me.demo) return;
      if (me.buffer.length && j.lastUpdateId + 1 < me.buffer[0].U) { me.again = setTimeout(() => snapshot(me, ws), 500); return; }
      me.bids = new Map(j.bids.map(([p, q]) => [+p, +q]));
      me.asks = new Map(j.asks.map(([p, q]) => [+p, +q]));
      me.lastU = j.lastUpdateId; me.synced = true;
      if (!me.base) setBase((+j.bids[0][0] + +j.asks[0][0]) / 2);
      const pending = me.buffer; me.buffer = [];
      for (const d of pending) { if (!me.synced) break; applyDiff(d, ws); }
      if (me.synced) { clearTimeout(me.fail); setStatus('live'); }
    } catch (e) {
      console.warn('Order flow: snapshot non disponibile', e);
      if (!dead && me === S && me.ws === ws) ws.close();
    }
  }

  function applyDiff(d, ws) {
    if (d.u <= S.lastU) return;
    if (d.U > S.lastU + 1) { S.synced = false; setStatus('down'); ws.close(); return; }
    for (const [map, list] of [[S.bids, d.b], [S.asks, d.a]])
      for (const [p, q] of list) +q ? map.set(+p, +q) : map.delete(+p);
    S.lastU = d.u;
  }

  function addTrade(price, qty, sellAggressor) {
    S.trades[sellAggressor ? 'sell' : 'buy'] += qty;
    S.trades.pv += price * qty; S.last = price;
  }

  function sample(now = Date.now()) {
    if (!S.synced && !S.demo) return;
    let bid = 0, ask = Infinity;
    for (const p of S.bids.keys()) if (p > bid) bid = p;
    for (const p of S.asks.keys()) if (p < ask) ask = p;
    if (!bid || ask === Infinity) return;
    S.mid = (bid + ask) / 2;
    const lo = Math.floor(S.mid / S.base) - HALF, data = new Float32Array(HALF * 2);
    for (const m of [S.bids, S.asks]) for (const [p, q] of m) {
      const i = Math.floor(p / S.base + 1e-7) - lo;
      if (i >= 0 && i < data.length) data[i] += q;
      else if (Math.abs(p - S.mid) > S.mid * 0.2) m.delete(p);
    }
    const slot = Math.floor(now / SLOT), prev = S.cols.at(-1);
    const col = { slot, lo, data, bid, ask, ...S.trades };
    S.trades = blank();
    if (prev && prev.slot === slot) { col.buy += prev.buy; col.sell += prev.sell; col.pv += prev.pv; S.cols.pop(); }
    else if (prev && slot - prev.slot <= 4) for (let t = prev.slot + 1; t < slot; t++) S.cols.push({ ...prev, slot: t, buy: 0, sell: 0, pv: 0 });
    S.cols.push(col);
    if (S.cols.length > MAX) S.cols.splice(0, S.cols.length - MAX);
    if (!ui.paused) dirty = true;
  }

  function startDemo() {
    const me = S; me.ws?.close(); clearTimeout(me.again);
    let mid = 2750, drift = 0;
    me.cols = []; me.base = 0.25;
    $('[data-k=group]').innerHTML = '<option value="0">Auto</option>' + [1, 2, 4, 8].map(m => `<option value="${m}">${(m * .25).toFixed(2)}</option>`).join('');
    const walls = new Map();
    me.demo = {
      step(now) {
        drift = drift * 0.97 + (Math.random() - 0.5) * 0.05;
        mid += drift + (Math.random() - 0.5) * 0.22 + (2745 - mid) * 0.0004;
        if (Math.random() < 0.05) walls.set(Math.round((mid + (Math.random() - 0.5) * 24) * 2) / 2, 150 + Math.random() ** 2 * 700);
        for (const [p, q] of walls) if (Math.random() < 0.004 || Math.abs(p - mid) < 0.3 && Math.random() < 0.15) walls.delete(p);
        me.bids.clear(); me.asks.clear();
        const c = Math.round(mid * 4);
        for (let i = c - 120; i <= c + 120; i++) {
          const p = i / 4, dist = Math.abs(p - mid);
          if (dist < 0.12) continue;
          const q = (p % 0.5 ? 4 : 18) * (0.7 + Math.random() * 0.6) * Math.min(3, 0.3 + dist / 2) * (1.2 + Math.sin(p * 2.1) * 0.6 + Math.sin(p * 0.7) * 0.5) + (walls.get(p) || 0);
          (p < mid ? me.bids : me.asks).set(p, q);
        }
        if (Math.random() < 0.55) {
          const sell = Math.random() < 0.5 - drift * 2, q = Math.random() < 0.025 ? 100 + Math.random() * 500 : Math.random() ** 3 * 60;
          addTrade(Math.round((mid + (sell ? -0.12 : 0.12)) * 4) / 4, q, sell);
        }
        sample(now);
      }
    };
    setStatus('demo');
    const now = Date.now();
    for (let i = 1200; i >= 0; i--) me.demo.step(now - i * SLOT);
  }

  const STOPS = [[0, [27, 33, 36]], [.08, [12, 42, 62]], [.28, [7, 100, 160]], [.48, [24, 150, 214]], [.64, [130, 196, 226]], [.74, [232, 236, 232]], [.82, [255, 250, 130]], [.91, [255, 214, 0]], [1, [255, 128, 0]]];
  const LUT = Array.from({ length: 256 }, (_, n) => {
    const t = n / 255, j = Math.max(1, STOPS.findIndex(s => s[0] >= t)), [a, x] = STOPS[j - 1], [b, y] = STOPS[j];
    return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * (t - a) / (b - a)))})`;
  });

  function columns(n) {
    const k = ui.k, out = [], end = S.cols.length ? Math.floor((S.cols.at(-1).slot) / k) - ui.offset : 0;
    for (let i = S.cols.length - 1; i >= 0; i--) {
      const c = S.cols[i], x = n - 1 - (end - Math.floor(c.slot / k));
      if (x >= n) continue;
      if (x < 0) break;
      let a = out[x];
      if (!a) out[x] = a = { x, t: c.slot * SLOT, src: c, buy: 0, sell: 0, pv: 0 };
      a.buy += c.buy; a.sell += c.sell; a.pv += c.pv;
    }
    return out;
  }

  function draw() {
    ctx.fillStyle = '#1b2124'; ctx.fillRect(0, 0, W, H);
    ctx.font = '11px ui-monospace,Menlo,Consolas,monospace'; ctx.textBaseline = 'middle';
    if (!S.cols.length) { ctx.fillStyle = '#90a4ae'; ctx.fillText('In attesa dei dati…', 16, 24); return; }
    const narrow = W < 600, domW = narrow ? 0 : DOM, subH = H < 420 ? 0 : SUB;
    const pw = W - AXIS - domW, ph = H - TIME - subH;
    if (pw < 40 || ph < 40) return;
    const g = ui.group || Math.max(1, Math.round(nice(Math.max(1, S.mid * 0.003 / S.base / (ph / ui.rowH)))));
    const step = g * S.base, rows = Math.ceil(ph / ui.rowH) + 1;
    if (ui.center == null || (!ui.paused && !ui.manual && Math.abs(S.mid - ui.center) > rows * step * 0.22)) { ui.center = S.mid; ui.manual = false; }
    const top = ui.center + ph / 2 / ui.rowH * step;
    const Y = p => (top - p) / step * ui.rowH;
    const n = Math.ceil(pw * 0.93 / ui.colW), cols = columns(n), X = i => i * ui.colW;
    const first = Math.floor(top / step), g0 = Math.round(step / S.base);

    const cells = [], sizes = [];
    for (const c of cols) {
      if (!c) continue;
      const { data, lo } = c.src, vals = new Array(rows);
      for (let r = 0; r < rows; r++) {
        let sum = 0; const from = (first - r) * g0 - lo;
        for (let i = Math.max(0, from); i < Math.min(data.length, from + g0); i++) sum += data[i];
        vals[r] = sum; if (sum && (r + c.x) % 5 === 0) sizes.push(sum);
      }
      cells.push([c.x, vals]);
    }
    sizes.sort((a, b) => a - b);
    const ref = (sizes[Math.floor(sizes.length * 0.97)] || 1) / ui.gain;
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, pw, ph); ctx.clip();
    for (const [x, vals] of cells) for (let r = 0; r < rows; r++) {
      if (!vals[r]) continue;
      ctx.fillStyle = LUT[Math.min(255, Math.floor((vals[r] / ref) ** 0.65 * 235))];
      ctx.fillRect(X(x), Y((first - r + 1) * step), ui.colW + 0.5, Math.max(1, ui.rowH - 0.5));
    }

    for (const [key, color] of [['bid', '#2ecc71'], ['ask', '#ef5350']]) {
      ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.beginPath();
      let pen = false;
      for (let i = 0; i < n; i++) {
        const c = cols[i]; if (!c) { pen = false; continue; }
        const y = Y(c.src[key]);
        pen ? ctx.lineTo(X(i), y) : ctx.moveTo(X(i), y);
        ctx.lineTo(X(i + 1), y); pen = true;
      }
      ctx.stroke();
    }

    const vols = cols.filter(c => c && c.buy + c.sell).map(c => c.buy + c.sell).sort((a, b) => a - b);
    const big = vols[Math.floor(vols.length * 0.98)] || 1;
    for (const c of cols) {
      if (!c) continue;
      const v = c.buy + c.sell; if (!v || v < big * ui.minBubble) continue;
      const r = Math.min(26, 2 + Math.sqrt(v / big) * 15), x = X(c.x) + ui.colW / 2, y = Y(c.pv / v);
      const cut = y - r + 2 * r * (c.buy / v);
      ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.clip();
      ctx.fillStyle = '#36b877'; ctx.fillRect(x - r, y - r, 2 * r, cut - (y - r));
      ctx.fillStyle = '#b4463c'; ctx.fillRect(x - r, cut, 2 * r, y + r - cut);
      const sh = ctx.createRadialGradient(x - r * .35, y - r * .4, 0, x, y, r);
      sh.addColorStop(0, 'rgba(255,255,255,.45)'); sh.addColorStop(.45, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(0,0,0,.45)');
      ctx.fillStyle = sh; ctx.fillRect(x - r, y - r, 2 * r, 2 * r); ctx.restore();
    }
    ctx.restore();

    const lastCol = cols.findLast(Boolean)?.src;
    if (domW && lastCol) {
      const vals = [];
      for (let r = 0; r < rows; r++) {
        let sum = 0; const from = (first - r) * g0 - lastCol.lo;
        for (let i = Math.max(0, from); i < Math.min(lastCol.data.length, from + g0); i++) sum += lastCol.data[i];
        vals.push(sum);
      }
      const max = Math.max(...vals, 1);
      ctx.save(); ctx.beginPath(); ctx.rect(pw, 0, domW, ph); ctx.clip();
      for (let r = 0; r < rows; r++) {
        if (!vals[r]) continue;
        const p = (first - r) * step, y = Y(p + step);
        ctx.fillStyle = p < lastCol.bid ? 'rgba(46,204,113,.55)' : 'rgba(239,83,80,.55)';
        ctx.fillRect(pw, y, vals[r] / max * (domW - 4), Math.max(1, ui.rowH - 1));
        if (ui.rowH >= 10) { ctx.fillStyle = '#eceff1'; ctx.fillText(qfmt(vals[r]), pw + 4, y + ui.rowH / 2); }
      }
      ctx.restore();
    }

    const every = Math.max(1, Math.ceil(18 / ui.rowH)), tickEvery = nice(every);
    ctx.fillStyle = '#90a4ae';
    for (let r = 0; r < rows; r++) {
      const idx = first - r; if (idx % Math.max(1, Math.round(tickEvery))) continue;
      const y = Y(idx * step); if (y > 6 && y < ph - 6) ctx.fillText((idx * step).toFixed(decimals()), W - AXIS + 8, y);
    }
    const lastPrice = S.last ?? S.mid, ly = Y(lastPrice);
    if (ly > 0 && ly < ph) {
      ctx.setLineDash([6, 5]); ctx.strokeStyle = '#2ecc71'; ctx.beginPath(); ctx.moveTo(pw * 0.93, ly); ctx.lineTo(W - AXIS, ly); ctx.stroke(); ctx.setLineDash([]);
      tag(lastPrice.toFixed(decimals()), ly, '#145a32');
    }

    if (subH) {
      const base = ph + subH - 2, max = vols.at(-1) || 1;
      let cvd = 0; const line = [];
      for (const c of cols) {
        if (!c) continue;
        const hb = c.buy / max * (subH - 8), hs = c.sell / max * (subH - 8);
        ctx.fillStyle = '#b4463c'; ctx.fillRect(X(c.x), base - hs, Math.max(1, ui.colW - 1), hs);
        ctx.fillStyle = '#36b877'; ctx.fillRect(X(c.x), base - hs - hb, Math.max(1, ui.colW - 1), hb);
        cvd += c.buy - c.sell; line.push([X(c.x), cvd]);
      }
      const lo = Math.min(...line.map(l => l[1])), hi = Math.max(...line.map(l => l[1]));
      ctx.strokeStyle = '#ffd54f'; ctx.lineWidth = 1.2; ctx.beginPath();
      line.forEach(([x, v], i) => ctx[i ? 'lineTo' : 'moveTo'](x, base - (v - lo) / (hi - lo || 1) * (subH - 10)));
      ctx.stroke();
      ctx.strokeStyle = '#455a64'; ctx.beginPath(); ctx.moveTo(0, ph + .5); ctx.lineTo(W, ph + .5); ctx.stroke();
      ctx.fillStyle = '#cfd8dc'; ctx.fillText('Volume', 6, ph + 9);
      ctx.fillStyle = '#ffd54f'; ctx.fillText('CVD ' + (cvd > 0 ? '+' : '') + (cvd < 0 ? '-' : '') + qfmt(Math.abs(cvd)), 60, ph + 9);
    }

    const gap = Math.ceil(90 / ui.colW);
    for (const c of cols) {
      if (!c || Math.floor(c.t / (ui.k * SLOT)) % gap) continue;
      ctx.setLineDash([2, 4]); ctx.strokeStyle = 'rgba(200,210,215,.35)'; ctx.beginPath(); ctx.moveTo(X(c.x), 0); ctx.lineTo(X(c.x), ph); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#90a4ae'; ctx.fillText(new Date(c.t).toLocaleTimeString('it-IT'), Math.max(2, X(c.x) - 25), H - TIME / 2);
    }

    if (S.status === 'demo') { ctx.fillStyle = 'rgba(255,179,0,.9)'; ctx.font = 'bold 13px monospace'; ctx.fillText('DEMO: DATI SIMULATI', 10, 14); ctx.font = '11px ui-monospace,monospace'; }
    view = { pw, ph, top, step, cols };

    const m = ui.mouse;
    if (m && m.x < pw && m.y < ph) {
      const idx = Math.floor((top - m.y / ui.rowH * step) / step), price = idx * step, c = cols[Math.floor(m.x / ui.colW)];
      ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(m.x, 0); ctx.lineTo(m.x, ph); ctx.moveTo(0, m.y); ctx.lineTo(W - AXIS, m.y); ctx.stroke();
      tag(price.toFixed(decimals()), m.y, '#37474f');
      if (c) {
        let q = 0; const from = idx * g0 - c.src.lo;
        for (let i = Math.max(0, from); i < Math.min(c.src.data.length, from + g0); i++) q += c.src.data[i];
        const text = `${new Date(c.t).toLocaleTimeString('it-IT')}  liq ${qfmt(q)}  buy ${qfmt(c.buy)}  sell ${qfmt(c.sell)}`;
        const w = ctx.measureText(text).width + 12, x = Math.max(0, Math.min(m.x + 12, pw - w)), y = m.y < 40 ? m.y + 18 : m.y - 18;
        ctx.fillStyle = 'rgba(20,26,30,.92)'; ctx.fillRect(x, y - 10, w, 20); ctx.fillStyle = '#fff'; ctx.fillText(text, x + 6, y);
      }
    }

    function tag(text, y, bg) { ctx.fillStyle = bg; ctx.fillRect(W - AXIS, y - 9, AXIS, 18); ctx.fillStyle = '#fff'; ctx.fillText(text, W - AXIS + 8, y); }
  }

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  let drag = null;
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    const f = (e.deltaY || e.deltaX) > 0 ? 1 / 1.15 : 1.15;
    if (e.shiftKey) ui.colW = clamp(ui.colW * f, 1, 24); else ui.rowH = clamp(ui.rowH * f, 2, 28);
    dirty = true;
  }, { passive: false });
  canvas.addEventListener('pointerdown', e => { drag = { x: e.offsetX, y: e.offsetY, center: ui.center, offset: ui.offset, moved: false }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => {
    ui.mouse = { x: e.offsetX, y: e.offsetY }; dirty = true;
    if (!drag || !view) return;
    const dx = e.offsetX - drag.x, dy = e.offsetY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    if (drag.moved) { ui.manual = true; ui.center = drag.center + dy / ui.rowH * view.step; ui.offset = Math.max(0, drag.offset + Math.round(dx / ui.colW)); }
  });
  canvas.addEventListener('pointerup', e => {
    if (drag && !drag.moved && view && e.offsetX < view.pw && e.offsetY < view.ph) {
      const price = +(Math.floor((view.top - e.offsetY / ui.rowH * view.step) / view.step) * view.step).toFixed(decimals());
      const detail = { symbol: S.symbol, price, demo: S.status === 'demo' };
      cfg.onPrice?.(price, S.symbol, detail.demo);
      root.dispatchEvent(new CustomEvent('orderflow:price', { bubbles: true, detail }));
    }
    drag = null;
  });
  canvas.addEventListener('pointerleave', () => { ui.mouse = null; dirty = true; });
  canvas.addEventListener('dblclick', center);
  function center() { ui.center = null; ui.manual = false; ui.offset = 0; dirty = true; }

  let frozen = null;
  function togglePause() {
    ui.paused = !ui.paused; frozen = ui.paused ? S.cols.slice() : null; dirty = true;
    $('[data-a=pause]').textContent = ui.paused ? 'Riprendi' : 'Pausa';
  }
  function render() {
    if (dead) return;
    if (dirty) {
      dirty = false;
      if (ui.paused && frozen) { const live = S.cols; S.cols = frozen; draw(); S.cols = live; } else draw();
    }
    requestAnimationFrame(render);
  }

  function setSymbol(sym) {
    sym = String(sym).toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!sym) return;
    frozen = null; reset(sym); connect();
  }
  symInput.addEventListener('change', () => setSymbol(symInput.value));
  root.querySelectorAll('[data-k]').forEach(el => el.addEventListener('input', () => { ui[el.dataset.k] = +el.value; if (el.dataset.k === 'k') ui.offset = 0; dirty = true; }));
  root.querySelector('.of-bar').addEventListener('click', e => {
    const a = e.target.dataset?.a;
    if (a === 'pause') togglePause();
    if (a === 'center') center();
    if (a === 'retry') setSymbol(S.symbol);
  });
  const ro = new ResizeObserver(() => {
    const r = canvas.getBoundingClientRect(), d = window.devicePixelRatio || 1;
    W = r.width; H = r.height; canvas.width = W * d; canvas.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0); dirty = true;
  });
  ro.observe(canvas);

  setSymbol(cfg.symbol);
  const timer = setInterval(() => S.demo ? S.demo.step(Date.now()) : sample(), SLOT);
  requestAnimationFrame(render);

  return {
    setSymbol,
    destroy() { dead = true; clearInterval(timer); clearTimeout(S.fail); clearTimeout(S.again); S.ws?.close(); ro.disconnect(); root.textContent = ''; }
  };
}

  return {
    create: function (el, opts) {
      return createOrderflowHeatmap(el, opts || {});
    },
    version: 'claude-html-1.0'
  };
});
