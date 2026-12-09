/*!
 * <footprint-panel> — pannello Footprint Chart per terminali di trading
 * Un solo file, zero dipendenze, Shadow DOM (non tocca il CSS del tuo terminale).
 * Funziona in qualsiasi app web: HTML puro, React/Vue/Svelte, Electron, Tauri.
 *
 * USO
 *   <script src="footprint-panel.js"></script>
 *   <footprint-panel symbol="NIFTY FUT" tick="5" timeframe="5" style="height:100%"></footprint-panel>
 *
 * ATTRIBUTI   symbol · tick · timeframe (1|5|15) · theme (light|dark) · simulate (true|false)
 * METODI      el.pushTrade({ts, price, size, side})   side = 'buy' (colpisce l'ask) | 'sell' (colpisce il bid)
 *             el.loadTrades([...])                    storico
 *             el.config({symbol, tick, timeframe, simulate})
 *             el.setLive(bool)                        segue / mette in pausa
 *             el.getCandles()                         candele con livelli bid/ask
 * EVENTI      'fp-hover' (detail: {candle, row}) · 'fp-candle' (detail: {candle}) a ogni nuova candela
 * FEED        FootprintPanel.connectWebSocket(el, url, { subscribe, map, inferSide })
 *             map(msg) trasforma il messaggio della tua piattaforma in {ts, price, size, side}
 */
(() => {
if (customElements.get('footprint-panel')) return;

const CSS = `
:host{display:block;height:100%;min-height:320px;--panel:#faf8f2;--ink:#1d1d1b;--mut:#8a8575;--line:#e0d9c6;--buy:#1f9d55;--sell:#d6455d;--gold:#b8860b;--chip:#f1ede1;color-scheme:light}
:host([theme=dark]){--panel:#12171d;--ink:#e6e9ee;--mut:#7d8795;--line:#232b35;--buy:#2ecc83;--sell:#ff5d73;--gold:#e6b422;--chip:#1a2129;color-scheme:dark}
*{box-sizing:border-box}
.app{display:flex;flex-direction:column;height:100%;background:var(--panel);color:var(--ink);font-family:Inter,system-ui,sans-serif;border:1px solid var(--line);border-radius:10px;overflow:hidden;-webkit-font-smoothing:antialiased}
.hd{display:flex;align-items:center;gap:8px 12px;flex-wrap:wrap;padding:7px 10px;border-bottom:1px solid var(--line)}
.sym{font-weight:700;font-size:13px}
.px{font:700 14px "JetBrains Mono",ui-monospace,monospace}
.chg{font:500 11.5px "JetBrains Mono",ui-monospace,monospace}
.up{color:var(--buy)}.dn{color:var(--sell)}
.sp{flex:1}
.tag{font:500 9px "JetBrains Mono",ui-monospace,monospace;letter-spacing:1.4px;color:var(--mut)}
.pill{display:inline-flex;align-items:center;gap:5px;font:700 10px "JetBrains Mono",ui-monospace,monospace;letter-spacing:1px;padding:4px 8px;border-radius:6px;background:var(--sell);color:#fff;cursor:pointer;border:0}
.pill i{width:6px;height:6px;border-radius:50%;background:#fff;animation:bl 1.2s infinite}
.pill.off{background:var(--chip);color:var(--mut)}.pill.off i{animation:none;background:var(--mut)}
@keyframes bl{50%{opacity:.25}}
.bar{display:flex;align-items:center;gap:6px 10px;flex-wrap:wrap;padding:6px 10px;border-bottom:1px solid var(--line)}
.grp{display:flex;align-items:center;gap:5px}
.lbl{font:500 9px "JetBrains Mono",ui-monospace,monospace;letter-spacing:1px;color:var(--mut);text-transform:uppercase}
.seg{display:inline-flex;background:var(--chip);border:1px solid var(--line);border-radius:7px;padding:2px}
.seg button,.btn{font:600 11px Inter,system-ui,sans-serif;color:var(--mut);background:transparent;border:0;padding:4px 8px;border-radius:5px;cursor:pointer;white-space:nowrap}
.seg button.on{background:var(--ink);color:var(--panel)}
.btn{background:var(--chip);border:1px solid var(--line);color:var(--ink);border-radius:6px}
.wrap{position:relative;flex:1;min-height:0}
canvas{position:absolute;inset:0;width:100%;height:100%;display:block;cursor:crosshair;touch-action:pan-y;user-select:none}
.tip{position:absolute;display:none;pointer-events:none;background:var(--ink);color:var(--panel);border-radius:8px;padding:7px 9px;font:500 11px "JetBrains Mono",ui-monospace,monospace;line-height:1.5;min-width:124px;box-shadow:0 6px 24px rgba(0,0,0,.25);z-index:3}
.tip b{display:block;margin-bottom:3px;font-weight:700}
.tip .r{display:flex;justify-content:space-between;gap:14px}
.tip .s{color:var(--sell)}.tip .g{color:var(--buy)}
.tip em{display:block;margin-top:4px;font-style:normal;color:var(--gold)}
.info{display:flex;gap:4px 14px;flex-wrap:wrap;padding:6px 10px;border-top:1px solid var(--line);font:500 11px "JetBrains Mono",ui-monospace,monospace}
.info span{white-space:nowrap}.info i{font-style:normal;color:var(--mut);margin-right:5px;font-size:9.5px;letter-spacing:.8px}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}
`;

const HTML = `
<div class="app">
  <div class="hd">
    <span class="sym" id="symb">NIFTY FUT</span><span class="px" id="px">–</span><span class="chg" id="chg">–</span>
    <span class="sp"></span><span class="tag" id="simtag">DATI SIMULATI</span>
    <button class="pill" id="livePill" title="Segui / pausa"><i></i><span>LIVE</span></button>
    <button class="btn" id="theme" title="Tema chiaro / scuro">◐</button>
  </div>
  <div class="bar">
    <div class="seg" data-k="tf"><button data-v="1">1m</button><button data-v="5" class="on">5m</button><button data-v="15">15m</button></div>
    <div class="seg" data-k="view"><button data-v="cd">Candele</button><button data-v="fp" class="on">Footprint</button></div>
    <div class="grp"><span class="lbl">Celle</span><div class="seg" data-k="mode"><button data-v="ba" class="on">Bid×Ask</button><button data-v="dl">Delta</button><button data-v="vl">Vol</button></div></div>
    <div class="grp"><span class="lbl">Cluster</span><div class="seg" data-k="m"><button data-v="1" class="on">1×</button><button data-v="2">2×</button><button data-v="4">4×</button></div></div>
    <div class="grp"><span class="lbl">Imb</span><div class="seg" data-k="ratio"><button data-v="2">200%</button><button data-v="3" class="on">300%</button><button data-v="4">400%</button></div></div>
    <div class="grp"><button class="btn" id="zOut" title="Colonne più strette">↔−</button><button class="btn" id="zIn" title="Colonne più larghe">↔+</button><button class="btn" id="rOut" title="Righe più basse">↕−</button><button class="btn" id="rIn" title="Righe più alte">↕+</button><button class="btn" id="fit" title="Adatta al prezzo">Fit</button><button class="btn" id="last" title="Vai all'ultima candela">›|</button></div>
  </div>
  <div class="wrap"><canvas></canvas><div class="tip"></div></div>
  <div class="info" id="info"></div>
</div>`;

/* ------------------------------------------------------------------ */
function init(root, host) {
  const AX = 64, TH = 22, SR = 17, SH = SR * 3, TPC = 150;
  let T = 5, dec = 0, simulate = true;
  const $ = s => root.querySelector(s);
  const cv = $('canvas'), ctx = cv.getContext('2d'), tip = $('.tip'), infoEl = $('#info');
  const S = { tf: 5, view: 'fp', mode: 'ba', m: 1, ratio: 3, live: true, colW: 118, rowBase: 24, scrollX: 0, cp: 24520, mx: 0, my: 0, inside: false, drag: null, needFit: true, hv: null };
  let candles = [], raw = [], dirty = true, C = {}, G = null, W = 0, H = 0, dpr = 1, sim = null, seed = 7, lastInfo = '', lastHead = '', timer = 0, raf = 0, ro = null, running = false;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* colori (lette dalle variabili CSS dell'host, così il tema è controllabile da fuori) */
  const hex = h => { h = h.trim(); if (h.length === 4) h = '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3]; return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; };
  function readColors() {
    const cs = getComputedStyle(host), g = n => cs.getPropertyValue(n).trim();
    C = { bg: g('--panel'), ink: g('--ink'), mut: g('--mut'), line: g('--line'), gold: g('--gold'), buyH: g('--buy'), sellH: g('--sell'), buy: hex(g('--buy')), sell: hex(g('--sell')), goldRGB: hex(g('--gold')) };
    dirty = true;
  }
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

  /* formattazione */
  const fmtP = p => Number(p).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const sgn = d => (d > 0 ? '+' : d < 0 ? '−' : '') + Math.abs(Math.round(d)).toLocaleString('en-US');
  const fmtV = v => v >= 10000 ? (v / 1000).toFixed(1) + 'k' : Math.round(v).toLocaleString('en-US');
  const hhmm = t => { const d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };

  /* ---------- dati ---------- */
  function ingest({ ts, price, size, side }) {
    const bs = S.tf * 60000, b = Math.floor(ts / bs) * bs;
    let c = candles[candles.length - 1];
    if (c && b < c.t) return;
    if (!c || c.t !== b) {
      c = { t: b, o: price, h: price, l: price, c: price, v: {}, vol: 0, delta: 0, ver: 0 };
      candles.push(c);
      if (candles.length > 500) candles.shift();
      if (S.scrollX > S.colW * .5) S.scrollX += S.colW;
      if (candles.length > 1) host.dispatchEvent(new CustomEvent('fp-candle', { detail: { candle: candles[candles.length - 2] } }));
    }
    if (price > c.h) c.h = price; if (price < c.l) c.l = price; c.c = price;
    const k = Math.round(price / T), lv = c.v[k] || (c.v[k] = { b: 0, a: 0 });
    if (side === 'buy') { lv.a += size; c.delta += size; } else { lv.b += size; c.delta -= size; }
    c.vol += size; c.ver++; dirty = true;
  }
  function pushTrade(t) {
    if (!t || !isFinite(t.price) || !isFinite(t.size)) return;
    const tr = { ts: t.ts == null ? Date.now() : +t.ts, price: +t.price, size: +t.size, side: t.side === 'sell' ? 'sell' : 'buy' };
    raw.push(tr); if (raw.length > 400000) raw.splice(0, 50000);   // serve per ricostruire al cambio timeframe
    ingest(tr);
  }

  /* ---------- simulatore ---------- */
  function rnd() { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
  function gauss() { let u = 0; while (!u) u = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd()); }
  function newSim() { const d = new Date(); d.setHours(9, 15, 0, 0); const bs = S.tf * 60000; return { ts: Math.floor(d.getTime() / bs) * bs, p: 24520, mood: 0, bucket: -1 }; }
  function simTrade() {
    const bs = S.tf * 60000, b = Math.floor(sim.ts / bs) * bs;
    if (b !== sim.bucket) { sim.bucket = b; sim.mood = rnd() < .2 ? (rnd() < .5 ? -1 : 1) * (.8 + rnd() * .5) : gauss() * .3; }
    sim.p += gauss() * 1.8 * (T / 5) + sim.mood * .15 * (T / 5) + (24520 - sim.p) * .0006;
    const px = Math.round(sim.p / T) * T;
    const side = rnd() < clamp(.5 + .17 * sim.mood, .12, .88) ? 'buy' : 'sell';
    const size = Math.max(1, Math.round((1 + Math.pow(rnd(), 2.2) * 26) * Math.sqrt(S.tf / 5)));
    ingest({ ts: sim.ts, price: px, size, side });
    sim.ts += bs / TPC;
  }
  function reload() {
    candles = []; S.scrollX = 0; S.hv = null;
    if (simulate) {
      seed = 7 + S.tf; sim = newSim(); const N = { 1: 80, 5: 48, 15: 26 }[S.tf] || 48;
      for (let i = 0; i < N * TPC + 70; i++) simTrade();
    } else raw.forEach(ingest);
    S.needFit = true; dirty = true;
  }

  /* ---------- aggregazione cluster + imbalance ---------- */
  function agg(c) {
    const key = S.m + ':' + S.ratio + ':' + c.ver; if (c._k === key) return c._a;
    const mp = new Map();
    for (const k in c.v) { const lv = c.v[k], r = Math.floor(+k / S.m); let o = mp.get(r); if (!o) { o = { r, b: 0, a: 0 }; mp.set(r, o); } o.b += lv.b; o.a += lv.a; }
    const rows = [...mp.values()].sort((x, y) => x.r - y.r);
    let poc = null, pm = -1; const minV = Math.max(2, (c.vol / Math.max(1, rows.length)) * .45), R = S.ratio;
    for (const o of rows) { o.t = o.a + o.b; if (o.t > pm) { pm = o.t; poc = o; } }
    for (const o of rows) {
      const lo = mp.get(o.r - 1), hi = mp.get(o.r + 1);
      o.bi = !!(lo && o.a >= R * Math.max(lo.b, 1) && o.a >= minV);   // ask vs bid del livello sotto
      o.si = !!(hi && o.b >= R * Math.max(hi.a, 1) && o.b >= minV);   // bid vs ask del livello sopra
    }
    const stack = (f, out) => { let run = []; const end = () => { if (run.length >= 3) run.forEach(x => x[out] = 1); };
      for (const o of rows) { if (o[f] && (!run.length || run[run.length - 1].r === o.r - 1)) run.push(o); else { end(); run = o[f] ? [o] : []; } } end(); };
    stack('bi', 'kb'); stack('si', 'ks');
    c._k = key; return c._a = { rows, poc, by: mp, nb: rows.filter(o => o.bi).length, ns: rows.filter(o => o.si).length };
  }

  /* ---------- geometria ---------- */
  const geo = () => ({ pr: W - AX, pt: 6, pb: H - TH - SH });
  function visIdx() { const { pr } = geo(), n = candles.length, out = []; for (let i = 0; i < n; i++) { const x = pr - 12 - (n - i) * S.colW + S.scrollX; if (x + S.colW >= 0 && x <= pr) out.push(i); } return out; }
  function fit() {
    if (!W || !candles.length) return;
    const v = visIdx(); if (!v.length) return; let hi = -1e18, lo = 1e18;
    for (const i of v) { hi = Math.max(hi, candles[i].h); lo = Math.min(lo, candles[i].l); }
    const { pt, pb } = geo(), rows = (hi - lo) / (S.m * T) + 3;
    S.rowBase = clamp((pb - pt) / rows / S.m, 11, 46); S.cp = (hi + lo) / 2; dirty = true;
  }
  function clampScroll() { const { pr } = geo(); S.scrollX = clamp(S.scrollX, -S.colW * 3, Math.max(0, candles.length * S.colW - (pr - 30))); }
  function resize() {
    const r = cv.getBoundingClientRect(); if (!r.width || !r.height) return;
    dpr = window.devicePixelRatio || 1; W = r.width; H = r.height; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    if (S.needFit && candles.length) { S.needFit = false; fit(); } dirty = true;
  }

  /* ---------- disegno ---------- */
  function rr(x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function tag(x, y, w, h, txt, bg, fg) { ctx.fillStyle = bg; rr(x, y - h / 2, w, h, 4); ctx.fill(); ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, x + w / 2, y + .5); }
  const FONT = (s, w = 500) => `${w} ${s}px "JetBrains Mono",ui-monospace,monospace`;

  function draw() {
    if (!W || !H) return;
    const n = candles.length, m = S.m, { pr, pt, pb } = geo(), midY = (pt + pb) / 2, ppx = S.rowBase / T, colW = S.colW, rowH = S.rowBase * m;
    const yOf = p => midY - (p - S.cp) * ppx, pOf = y => S.cp + (midY - y) / ppx, xOf = i => pr - 12 - (n - i) * colW + S.scrollX;
    const rowC = r => (r * m + (m - 1) / 2) * T;
    G = { pr, pt, pb, midY, colW, rowH, n, m, xOf, yOf, pOf, rowC };
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    const vis = []; for (let i = 0; i < n; i++) { const x = xOf(i); if (x + colW >= 0 && x <= pr) vis.push(i); }

    /* griglia e asse prezzi */
    ctx.font = FONT(10.5); ctx.textBaseline = 'middle';
    const step = Math.max(1, Math.ceil(17 / rowH));
    const rLo = Math.floor((pOf(pb) / T - (m - 1) / 2) / m) - 1, rHi = Math.ceil((pOf(pt) / T - (m - 1) / 2) / m) + 1;
    for (let r = rLo; r <= rHi; r++) {
      if (((r % step) + step) % step) continue; const y = Math.round(yOf(rowC(r))) + .5; if (y < pt || y > pb) continue;
      ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(pr, y); ctx.stroke();
      ctx.fillStyle = C.mut; ctx.textAlign = 'left'; ctx.fillText(fmtP(r * m * T), pr + 8, y);
    }

    /* massimi visibili per l'intensità del colore */
    let mx = 1, mD = 1;
    for (const i of vis) { const a = agg(candles[i]); mD = Math.max(mD, Math.abs(candles[i].delta));
      for (const o of a.rows) { const v = S.mode === 'ba' ? Math.max(o.a, o.b) : S.mode === 'dl' ? Math.abs(o.a - o.b) : o.t; if (v > mx) mx = v; } }

    /* colonne */
    ctx.save(); ctx.beginPath(); ctx.rect(0, pt, pr, pb - pt); ctx.clip();
    const wickW = 14, cellH = Math.max(3, rowH - 2), inner = colW - wickW - 5, cw = (inner - 2) / 2, fs = clamp(cellH - 4, 8, 12.5);
    for (const i of vis) {
      const c = candles[i], x0 = xOf(i), up = c.c >= c.o, col = up ? C.buy : C.sell;
      ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(Math.round(x0 + colW) + .5, pt); ctx.lineTo(Math.round(x0 + colW) + .5, pb); ctx.stroke();
      if (S.view === 'cd') {
        const cx = x0 + colW / 2, bw = clamp(colW * .34, 4, 20), yo = yOf(c.o), yc = yOf(c.c);
        ctx.strokeStyle = rgba(col, 1); ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(cx, yOf(c.h)); ctx.lineTo(cx, yOf(c.l)); ctx.stroke();
        ctx.fillStyle = rgba(col, 1); ctx.fillRect(cx - bw / 2, Math.min(yo, yc), bw, Math.max(2, Math.abs(yc - yo)));
        continue;
      }
      ctx.strokeStyle = rgba(col, 1); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x0 + 6, yOf(c.h)); ctx.lineTo(x0 + 6, yOf(c.l)); ctx.stroke();
      const yo = yOf(c.o), yc = yOf(c.c); ctx.fillStyle = rgba(col, 1); ctx.fillRect(x0 + 3.5, Math.min(yo, yc), 5, Math.max(2, Math.abs(yc - yo)));
      const a = agg(c), bx = x0 + wickW, ax = bx + cw + 2, single = S.mode !== 'ba', showTxt = cellH >= 10 && cw >= 24;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const o of a.rows) {
        const y = yOf(rowC(o.r)) - cellH / 2; if (y > pb || y + cellH < pt) continue;
        if (single) {
          const d = o.a - o.b, v = S.mode === 'dl' ? Math.abs(d) : o.t, t = Math.pow(Math.min(1, v / mx), .75);
          const base = S.mode === 'dl' ? (d >= 0 ? C.buy : C.sell) : C.goldRGB;
          ctx.fillStyle = rgba(base, .10 + .6 * t); rr(bx, y, inner, cellH, 3); ctx.fill();
          if (showTxt) { ctx.fillStyle = C.ink; ctx.font = FONT(fs, 600); ctx.fillText(S.mode === 'dl' ? sgn(d) : Math.round(o.t), bx + inner / 2, y + cellH / 2 + .5); }
        } else {
          const tb = Math.pow(Math.min(1, o.b / mx), .75), ta = Math.pow(Math.min(1, o.a / mx), .75);
          ctx.fillStyle = rgba(C.sell, o.si ? .88 : .10 + .55 * tb); rr(bx, y, cw, cellH, 3); ctx.fill();
          ctx.fillStyle = rgba(C.buy, o.bi ? .88 : .10 + .55 * ta); rr(ax, y, cw, cellH, 3); ctx.fill();
          if (o.si) { ctx.strokeStyle = C.sellH; ctx.lineWidth = 1.6; rr(bx + .5, y + .5, cw - 1, cellH - 1, 3); ctx.stroke(); }
          if (o.bi) { ctx.strokeStyle = C.buyH; ctx.lineWidth = 1.6; rr(ax + .5, y + .5, cw - 1, cellH - 1, 3); ctx.stroke(); }
          if (o.ks) { ctx.fillStyle = C.sellH; ctx.fillRect(bx - 3, y, 2.5, cellH); }
          if (o.kb) { ctx.fillStyle = C.buyH; ctx.fillRect(ax + cw + .5, y, 2.5, cellH); }
          if (showTxt) {
            ctx.font = FONT(fs, o.si ? 700 : 500); ctx.fillStyle = o.si ? '#fff' : C.ink; ctx.fillText(Math.round(o.b), bx + cw / 2, y + cellH / 2 + .5);
            ctx.font = FONT(fs, o.bi ? 700 : 500); ctx.fillStyle = o.bi ? '#fff' : C.ink; ctx.fillText(Math.round(o.a), ax + cw / 2, y + cellH / 2 + .5);
          }
        }
      }
      if (a.poc) { const y = yOf(rowC(a.poc.r)) - cellH / 2; ctx.strokeStyle = C.gold; ctx.lineWidth = 1.8; rr(bx - 1, y - 1, inner + 2, cellH + 2, 4); ctx.stroke(); }
    }
    if (S.inside && S.hv && S.hv.r != null && S.view === 'fp') {
      const h = S.hv, x0 = xOf(h.i), bx = x0 + wickW, y = yOf(rowC(h.r)) - cellH / 2;
      ctx.strokeStyle = C.ink; ctx.lineWidth = 1.4; rr(S.mode === 'ba' ? (h.side === 'b' ? bx : bx + cw + 2) : bx, y - .5, S.mode === 'ba' ? cw : inner, cellH + 1, 3); ctx.stroke();
    }
    ctx.restore();

    /* righe statistiche: Delta · Volume · Delta cumulato */
    let cum = 0; const cums = candles.map(c => cum += c.delta);
    ctx.fillStyle = C.line; ctx.globalAlpha = .35; ctx.fillRect(0, pb + SR, pr, SR); ctx.globalAlpha = 1;
    ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, pb + .5); ctx.lineTo(W, pb + .5); ctx.stroke();
    ctx.font = FONT(10); ctx.textAlign = 'left'; ctx.fillStyle = C.mut;
    ['Δ', 'VOL', 'CΔ'].forEach((l, k) => ctx.fillText(l, pr + 8, pb + k * SR + SR / 2 + 1));
    ctx.textAlign = 'center';
    for (const i of vis) {
      const c = candles[i], x0 = xOf(i), cx = x0 + colW / 2, d = c.delta, t = Math.min(1, Math.abs(d) / mD);
      ctx.fillStyle = rgba(d >= 0 ? C.buy : C.sell, .12 + .5 * t); rr(x0 + 3, pb + 2, colW - 6, SR - 3, 3); ctx.fill();
      ctx.font = FONT(10.5, 600); ctx.fillStyle = C.ink; ctx.fillText(sgn(d), cx, pb + SR / 2 + 1);
      ctx.font = FONT(10.5); ctx.fillText(fmtV(c.vol), cx, pb + SR * 1.5 + 1);
      ctx.font = FONT(10.5, 600); ctx.fillStyle = cums[i] >= 0 ? C.buyH : C.sellH; ctx.fillText(sgn(cums[i]), cx, pb + SR * 2.5 + 1);
    }
    /* asse tempi */
    const ev = Math.max(1, Math.ceil(52 / colW)); ctx.font = FONT(10.5); ctx.fillStyle = C.mut;
    for (const i of vis) { if ((n - 1 - i) % ev) continue; ctx.fillText(hhmm(candles[i].t), xOf(i) + colW / 2, pb + SH + TH / 2); }
    ctx.strokeStyle = C.line; ctx.beginPath(); ctx.moveTo(pr + .5, 0); ctx.lineTo(pr + .5, H); ctx.stroke();

    /* ultimo prezzo */
    if (n) {
      const lc = candles[n - 1], y = yOf(lc.c);
      if (y > pt && y < pb) { const colr = lc.c >= lc.o ? C.buyH : C.sellH; ctx.setLineDash([2, 3]); ctx.strokeStyle = colr; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, y + .5); ctx.lineTo(pr, y + .5); ctx.stroke(); ctx.setLineDash([]); ctx.font = FONT(11, 700); tag(pr + 2, y, AX - 6, 18, fmtP(lc.c), colr, '#fff'); }
    }
    /* crosshair */
    if (S.inside && S.my >= pt && S.my <= pb && S.mx <= pr) {
      ctx.setLineDash([4, 4]); ctx.strokeStyle = C.mut; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(S.mx + .5, pt); ctx.lineTo(S.mx + .5, pb); ctx.moveTo(0, S.my + .5); ctx.lineTo(pr, S.my + .5); ctx.stroke(); ctx.setLineDash([]);
      const p = Math.round(pOf(S.my) / T) * T; ctx.font = FONT(11, 700); tag(pr + 2, S.my, AX - 6, 18, fmtP(p), C.ink, C.bg);
      if (S.hv && candles[S.hv.i]) { const tw = 44; tag(clamp(S.mx - tw / 2, 0, pr - tw), pb + SH + TH / 2, tw, 17, hhmm(candles[S.hv.i].t), C.ink, C.bg); }
    }
    updateHover();
  }

  /* ---------- hover, tooltip, barra info ---------- */
  function updateHover() {
    if (!G || !S.inside || S.mx > G.pr || S.my < G.pt || S.my > G.pb) { S.hv = null; tip.style.display = 'none'; renderInfo(candles.length - 1); return; }
    const { n, colW, xOf, pOf, m } = G; let i = -1;
    for (let k = 0; k < n; k++) { const x = xOf(k); if (S.mx >= x && S.mx < x + colW) { i = k; break; } }
    if (i < 0) { S.hv = null; tip.style.display = 'none'; renderInfo(n - 1); return; }
    const c = candles[i], a = agg(c), x0 = xOf(i);
    const r = Math.round((pOf(S.my) / T - (m - 1) / 2) / m), o = a.by.get(r);
    const wickW = 14, inner = colW - wickW - 5, cw = (inner - 2) / 2;
    S.hv = { i, r: o ? r : null, side: (S.mx - x0 - wickW) < cw + 1 ? 'b' : 'a' };
    renderInfo(i);
    host.dispatchEvent(new CustomEvent('fp-hover', { detail: { candle: c, row: o ? { price: r * m * T, bid: o.b, ask: o.a } : null } }));
    let html = '';
    if (S.view === 'cd' || !o) {
      html = `<b>${hhmm(c.t)}</b><div class="r"><span>O</span>${fmtP(c.o)}</div><div class="r"><span>H</span>${fmtP(c.h)}</div><div class="r"><span>L</span>${fmtP(c.l)}</div><div class="r"><span>C</span>${fmtP(c.c)}</div><div class="r"><span>Vol</span>${fmtV(c.vol)}</div><div class="r"><span>Δ</span>${sgn(c.delta)}</div>`;
    } else {
      const pLo = r * m * T, pHi = pLo + (m - 1) * T;
      html = `<b>${hhmm(c.t)} · ${m > 1 ? fmtP(pLo) + '–' + fmtP(pHi) : fmtP(pLo)}</b><div class="r"><span class="s">Bid</span>${Math.round(o.b)}</div><div class="r"><span class="g">Ask</span>${Math.round(o.a)}</div><div class="r"><span>Δ</span>${sgn(o.a - o.b)}</div><div class="r"><span>Vol</span>${Math.round(o.t)}</div>`;
      if (o.bi) html += `<em>▲ Imbalance compratori${o.kb ? ' (stacked)' : ''}</em>`;
      if (o.si) html += `<em>▼ Imbalance venditori${o.ks ? ' (stacked)' : ''}</em>`;
      if (a.poc === o) html += `<em>● POC</em>`;
    }
    tip.innerHTML = html; tip.style.display = 'block';
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    tip.style.left = (S.mx + 16 + tw > W ? S.mx - 16 - tw : S.mx + 16) + 'px'; tip.style.top = clamp(S.my + 14, 4, H - th - 4) + 'px';
  }
  function renderInfo(i) {
    const c = candles[i]; if (!c) return; const a = agg(c), dp = c.vol ? c.delta / c.vol * 100 : 0;
    const f = (k, v, cls = '') => `<span><i>${k}</i><b class="${cls}">${v}</b></span>`;
    const s = [f('ORA', hhmm(c.t)), f('O', fmtP(c.o)), f('H', fmtP(c.h)), f('L', fmtP(c.l)), f('C', fmtP(c.c), c.c >= c.o ? 'up' : 'dn'),
      f('VOL', Math.round(c.vol).toLocaleString('en-US')), f('Δ', sgn(c.delta), c.delta >= 0 ? 'up' : 'dn'), f('Δ%', (dp >= 0 ? '+' : '−') + Math.abs(dp).toFixed(1) + '%', dp >= 0 ? 'up' : 'dn'),
      f('POC', a.poc ? fmtP(a.poc.r * S.m * T) : '–'), f('IMB', `<span class="up">▲${a.nb}</span> <span class="dn">▼${a.ns}</span>`)].join('');
    if (s !== lastInfo) { infoEl.innerHTML = s; lastInfo = s; }
  }
  function updateHead() {
    const n = candles.length; if (!n) return; const l = candles[n - 1], o = candles[0].o, d = l.c - o, p = d / o * 100;
    const s = fmtP(l.c) + '|' + d.toFixed(2); if (s === lastHead) return; lastHead = s;
    $('#px').textContent = fmtP(l.c); const e = $('#chg');
    e.textContent = (d >= 0 ? '+' : '−') + Math.abs(d).toFixed(dec || 1) + ' (' + (d >= 0 ? '+' : '−') + Math.abs(p).toFixed(2) + '%)'; e.className = 'chg ' + (d >= 0 ? 'up' : 'dn');
  }

  /* ---------- interazione ---------- */
  cv.addEventListener('pointerdown', e => { S.drag = { x: e.clientX, y: e.clientY, sx: S.scrollX, cp: S.cp, t: e.pointerType }; cv.setPointerCapture(e.pointerId); cv.style.cursor = 'grabbing'; });
  cv.addEventListener('pointermove', e => {
    const r = cv.getBoundingClientRect(); S.mx = e.clientX - r.left; S.my = e.clientY - r.top; S.inside = true;
    if (S.drag) { S.scrollX = S.drag.sx + (e.clientX - S.drag.x); clampScroll(); if (S.drag.t !== 'touch') S.cp = S.drag.cp + (e.clientY - S.drag.y) / (S.rowBase / T); }
    dirty = true;
  });
  const endDrag = () => { S.drag = null; cv.style.cursor = 'crosshair'; };
  cv.addEventListener('pointerup', endDrag); cv.addEventListener('pointercancel', endDrag);
  cv.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { S.inside = false; dirty = true; } });
  cv.addEventListener('wheel', e => {
    e.preventDefault();
    if (e.shiftKey) S.rowBase = clamp(S.rowBase * Math.exp(-e.deltaY * .0015), 8, 60);
    else { S.colW = clamp(S.colW * Math.exp(-e.deltaY * .0015), 30, 240); clampScroll(); }
    dirty = true;
  }, { passive: false });

  const setSeg = (k, v) => root.querySelectorAll(`.seg[data-k="${k}"] button`).forEach(x => x.classList.toggle('on', x.dataset.v === String(v)));
  root.querySelectorAll('.seg').forEach(g => g.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const k = g.dataset.k, v = b.dataset.v;
    setSeg(k, v); S[k] = isNaN(+v) ? v : +v;
    if (k === 'tf') reload(); else if (k === 'm') fit();
    dirty = true;
  }));
  $('#zIn').onclick = () => { S.colW = clamp(S.colW * 1.18, 30, 240); clampScroll(); dirty = true; };
  $('#zOut').onclick = () => { S.colW = clamp(S.colW / 1.18, 30, 240); clampScroll(); dirty = true; };
  $('#rIn').onclick = () => { S.rowBase = clamp(S.rowBase * 1.15, 8, 60); dirty = true; };
  $('#rOut').onclick = () => { S.rowBase = clamp(S.rowBase / 1.15, 8, 60); dirty = true; };
  $('#fit').onclick = fit;
  $('#last').onclick = () => { S.scrollX = 0; fit(); };
  $('#theme').onclick = () => { host.setAttribute('theme', host.getAttribute('theme') === 'dark' ? 'light' : 'dark'); };
  const pill = $('#livePill');
  function setLive(v) { S.live = !!v; pill.classList.toggle('off', !S.live); pill.querySelector('span').textContent = S.live ? 'LIVE' : 'PAUSA'; }
  pill.onclick = () => setLive(!S.live);

  /* ---------- config / attributi ---------- */
  function config(o = {}) {
    let rebuild = false;
    if (o.symbol != null) $('#symb').textContent = o.symbol;
    if (o.tick) { T = +o.tick; dec = (String(T).split('.')[1] || '').length; raw = []; rebuild = true; }
    if (o.timeframe) { S.tf = +o.timeframe; setSeg('tf', S.tf); rebuild = true; }
    if (o.simulate !== undefined) { simulate = o.simulate === true || o.simulate === 'true'; $('#simtag').style.display = simulate ? '' : 'none'; rebuild = true; }
    if (rebuild) { lastHead = ''; reload(); }
  }
  function attr(name, v) {
    if (name === 'theme') readColors();
    else if (name === 'symbol') config({ symbol: v });
    else if (name === 'tick') config({ tick: v });
    else if (name === 'timeframe') config({ timeframe: v });
    else if (name === 'simulate') config({ simulate: v !== 'false' });
  }

  /* ---------- ciclo di vita ---------- */
  function tick() {
    if (!simulate || !S.live || !sim) return;
    simTrade(); if (rnd() < .45) simTrade();
    if (!S.drag) { const c = candles[candles.length - 1]; if (G && c) { const { pt, pb, yOf } = G; if (yOf(c.h) < pt + 14 || yOf(c.l) > pb - 14) S.cp += ((c.h + c.l) / 2 - S.cp) * .5; } }
  }
  function loop() { if (!running) return; if (dirty) { dirty = false; draw(); updateHead(); } raf = requestAnimationFrame(loop); }
  function start() {
    if (running) return; running = true; readColors();
    ro = new ResizeObserver(resize); ro.observe(cv.parentElement);
    timer = setInterval(tick, 140); resize(); loop();
  }
  function stop() { running = false; clearInterval(timer); cancelAnimationFrame(raf); ro && ro.disconnect(); }

  /* stato iniziale dagli attributi dell'host */
  if (host.hasAttribute('symbol')) $('#symb').textContent = host.getAttribute('symbol');
  if (host.hasAttribute('tick')) { T = +host.getAttribute('tick') || 5; dec = (String(T).split('.')[1] || '').length; }
  if (host.hasAttribute('timeframe')) { S.tf = +host.getAttribute('timeframe') || 5; setSeg('tf', S.tf); }
  if (host.getAttribute('simulate') === 'false') { simulate = false; $('#simtag').style.display = 'none'; }
  reload();

  return { start, stop, attr, config, pushTrade, loadTrades(arr) { raw = []; candles = []; arr.forEach(pushTrade); S.needFit = true; resize(); }, setLive, getCandles: () => candles };
}

/* ------------------------------------------------------------------ */
class FootprintPanel extends HTMLElement {
  static get observedAttributes() { return ['symbol', 'tick', 'timeframe', 'theme', 'simulate']; }
  constructor() { super(); this.attachShadow({ mode: 'open' }); this._api = null; }
  connectedCallback() {
    if (!document.getElementById('fp-fonts')) {            // font opzionale: se manca si usa il monospace di sistema
      const l = document.createElement('link'); l.id = 'fp-fonts'; l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;700&family=Inter:wght@500;600;700&display=swap';
      document.head.appendChild(l);
    }
    if (!this._api) { this.shadowRoot.innerHTML = `<style>${CSS}</style>${HTML}`; this._api = init(this.shadowRoot, this); }
    this._api.start();
  }
  disconnectedCallback() { this._api && this._api.stop(); }
  attributeChangedCallback(n, o, v) { if (this._api && o !== v) this._api.attr(n, v); }
  pushTrade(t) { this._api && this._api.pushTrade(t); }
  loadTrades(a) { this._api && this._api.loadTrades(a); }
  config(o) { this._api && this._api.config(o); }
  setLive(v) { this._api && this._api.setLive(v); }
  getCandles() { return this._api ? this._api.getCandles() : []; }

  /* Helper per feed WebSocket: la tua piattaforma → pushTrade. Se il feed non indica l'aggressore usa inferSide (tick rule). */
  static connectWebSocket(el, url, opts = {}) {
    const { subscribe, map = m => m, inferSide = false, protocols, onStatus } = opts;
    el.setAttribute('simulate', 'false');
    let ws, closed = false, retry = 0, lastP = null, lastSide = 'buy';
    const norm = t => {
      if (!t) return;
      if (inferSide || !t.side) { if (lastP != null) { if (t.price > lastP) lastSide = 'buy'; else if (t.price < lastP) lastSide = 'sell'; } lastP = t.price; t = { ...t, side: lastSide }; }
      el.pushTrade(t);
    };
    const open = () => {
      ws = new WebSocket(url, protocols);
      ws.onopen = () => { retry = 0; onStatus && onStatus('open'); if (subscribe) ws.send(typeof subscribe === 'string' ? subscribe : JSON.stringify(subscribe)); };
      ws.onmessage = ev => { let d = ev.data; try { d = JSON.parse(d); } catch (e) {} const out = map(d); Array.isArray(out) ? out.forEach(norm) : norm(out); };
      ws.onclose = () => { onStatus && onStatus('closed'); if (!closed) setTimeout(open, Math.min(15000, 500 * 2 ** retry++)); };
      ws.onerror = () => ws.close();
    };
    open();
    return { close() { closed = true; ws && ws.close(); } };
  }
}
customElements.define('footprint-panel', FootprintPanel);
window.FootprintPanel = FootprintPanel;
})();
