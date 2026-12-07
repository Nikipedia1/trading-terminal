// Test della logica dati con un Binance simulato. Esecuzione: node test.js
const assert = require('node:assert');
const H = require('./orderflow-heatmap.js');
const sleep = ms => new Promise(r => setTimeout(r, ms));

function rig({ snapshots, status = 200, headers = {}, opts = {} }) {
  const socks = [], log = [], trades = []; let calls = 0;
  class WS { constructor(url) { this.url = url; socks.push(this); } close() { this.closed = true; }
    send(d) { this.onmessage && this.onmessage({ data: JSON.stringify({ data: d }) }); } }
  const fetch = async () => { const s = snapshots[Math.min(calls++, snapshots.length - 1)];
    return { status, ok: status === 200, headers: { get: k => headers[k] }, json: async () => s }; };
  const p = H.providers.binance(Object.assign({ WebSocket: WS, fetch, retryMs: 20, watchdogMs: 10, snapshotRetryMs: 10 }, opts))
    ('BTCUSDT', { status: (s, d) => log.push([s, d]), trade: t => trades.push(t) });
  return { p, socks, log, trades, calls: () => calls, ws: () => socks[socks.length - 1], state: () => log[log.length - 1][0] };
}
const snap = (id = 100) => ({ lastUpdateId: id, bids: [['99', '1'], ['98', '2']], asks: [['101', '1'], ['102', '2']] });
const depth = (U, u, b = [], a = []) => ({ e: 'depthUpdate', U, u, b, a });
const fdepth = (U, u, pu, b = [], a = []) => ({ e: 'depthUpdate', U, u, pu, b, a });
const tests = {
  async 'futures: scarta gli eventi vecchi e controlla pu'() {
    const r = rig({ snapshots: [snap()], opts: { futures: true } });
    r.ws().send(fdepth(90, 94, 89)); r.ws().send(fdepth(99, 101, 98, [['99', '9']])); await sleep(5);
    assert.equal(r.state(), 'live'); r.ws().send(fdepth(102, 103, 101, [['99', '4']]));
    assert.equal(r.p.book().bids.get(99), 4); assert.match(r.log.at(-1)[1], /futures/); r.p.close();
  },
  async 'futures: pu errato invalida il book'() {
    const r = rig({ snapshots: [snap()], opts: { futures: true } });
    r.ws().send(fdepth(99, 101, 98)); await sleep(5); r.ws().send(fdepth(105, 106, 104));
    assert.equal(r.p.book(), null); assert.equal(r.state(), 'down'); r.p.close();
  },
  async 'futures: primo evento che non contiene lastUpdateId è un buco'() {
    const r = rig({ snapshots: [snap(100)], opts: { futures: true } });
    r.ws().send(fdepth(99, 99, 98)); r.ws().send(fdepth(103, 104, 102)); await sleep(15);
    assert.equal(r.p.book(), null); r.p.close();
  },

  async 'sincronizza, scarta eventi vecchi e applica quelli nuovi'() {
    const r = rig({ snapshots: [snap()] });
    r.ws().send(depth(95, 99, [['99', '50']])); r.ws().send(depth(100, 102, [['99', '7'], ['98', '0']]));
    await sleep(5);
    assert.equal(r.state(), 'live'); const b = r.p.book();
    assert.equal(b.bids.get(99), 7); assert.equal(b.bids.has(98), false); r.p.close();
  },
  async 'richiede di nuovo uno snapshot troppo vecchio'() {
    const r = rig({ snapshots: [snap(50), snap(100)] });
    r.ws().send(depth(90, 101)); await sleep(40);
    assert.equal(r.calls(), 2); assert.equal(r.state(), 'live'); r.p.close();
  },
  async 'un buco di sequenza invalida il book e riconnette'() {
    const r = rig({ snapshots: [snap()] });
    r.ws().send(depth(100, 101)); await sleep(5); r.ws().send(depth(150, 151));
    assert.equal(r.p.book(), null); assert.equal(r.state(), 'down'); await sleep(40);
    assert.equal(r.socks.length, 2); r.p.close();
  },
  async 'un feed muto non resta LIVE'() {
    const r = rig({ snapshots: [snap()], opts: { staleMs: 30, retryMs: 5000 } });
    r.ws().send(depth(100, 101)); await sleep(80);
    assert.equal(r.state(), 'down'); assert.equal(r.p.book(), null); r.p.close();
  },
  async 'un book incrociato viene rifiutato'() {
    const r = rig({ snapshots: [snap()] });
    r.ws().send(depth(100, 101, [['105', '1']])); await sleep(5);
    assert.equal(r.p.book(), null); assert.equal(r.state(), 'down'); r.p.close();
  },
  async 'rispetta Retry-After sul limite richieste'() {
    const r = rig({ snapshots: [snap()], status: 429, headers: { 'Retry-After': '30' } });
    r.ws().send(depth(100, 101)); await sleep(60);
    assert.equal(r.socks.length, 1); assert.match(r.log.at(-1)[1], /30s/); r.p.close();
  },
  async 'un simbolo errato si ferma con errore'() {
    const r = rig({ snapshots: [snap()], status: 400 });
    r.ws().send(depth(100, 101)); await sleep(60);
    assert.equal(r.state(), 'error'); assert.equal(r.socks.length, 1); r.p.close();
  },
  async 'lato aggressore dei trade corretto'() {
    const r = rig({ snapshots: [snap()] });
    r.ws().send(depth(100, 101)); await sleep(5);
    r.ws().send({ e: 'aggTrade', p: '100', q: '2', m: true }); r.ws().send({ e: 'aggTrade', p: '100', q: '3', m: false });
    assert.deepEqual(r.trades.map(t => t.side), ['sell', 'buy']); r.p.close();
  },
  async 'gestisce serverShutdown e close() ferma tutto'() {
    const r = rig({ snapshots: [snap()] });
    r.ws().send({ e: 'serverShutdown' }); assert.equal(r.state(), 'down'); r.p.close(); await sleep(60);
    assert.equal(r.socks.length, 1);
  },
  async 'configurazione errata corretta automaticamente'() {
    const c = H.util.validate({ data: { slotMs: 0 }, view: { rowHeight: 'x' }, theme: 'boh', colors: { bid: 'url(x)' }, demo: 'si' });
    assert.equal(c.data.slotMs, 100); assert.equal(c.view.rowHeight, 5); assert.equal(c.theme, 'bookmap'); assert.deepEqual(c.colors, {}); assert.equal(c.demo, 'never');
  }
};
(async () => {
  let failed = 0;
  for (const [name, fn] of Object.entries(tests)) {
    try { await fn(); console.log('OK   ', name); } catch (e) { failed++; console.log('FALLITO', name, '-', e.message); }
  }
  console.log(`${Object.keys(tests).length - failed}/${Object.keys(tests).length} superati`);
  process.exit(failed ? 1 : 0);
})();
