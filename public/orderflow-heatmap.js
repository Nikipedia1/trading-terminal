/*! orderflow-heatmap bootstrap — assembles deepchart module */
(function () {
  var PARTS = 3;
  var buf = [];
  function done() {
    try {
      (0, eval)(buf.join(''));
      document.dispatchEvent(new Event('orderflow-heatmap-ready'));
    } catch (e) {
      console.error('[OrderflowHeatmap] eval failed', e);
      document.dispatchEvent(new CustomEvent('orderflow-heatmap-error', { detail: String(e) }));
    }
  }
  function load(i) {
    if (i >= PARTS) return done();
    fetch('/orderflow-heatmap.parts/p' + i + '.js?v=deep2')
      .then(function (r) {
        if (!r.ok) throw new Error('part ' + i + ' HTTP ' + r.status);
        return r.text();
      })
      .then(function (t) { buf.push(t); load(i + 1); })
      .catch(function (e) {
        console.error('[OrderflowHeatmap] load failed', e);
        document.dispatchEvent(new CustomEvent('orderflow-heatmap-error', { detail: String(e) }));
      });
  }
  if (window.OrderflowHeatmap && window.OrderflowHeatmap.create) {
    document.dispatchEvent(new Event('orderflow-heatmap-ready'));
    return;
  }
  load(0);
})();
