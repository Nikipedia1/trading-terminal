/*! footprint-panel assembler */
(function () {
  var N = 4;
  var parts = new Array(N);
  var left = N;
  function go() {
    if (left) return;
    var src = parts.join('');
    try {
      (0, eval)(src);
      document.dispatchEvent(new Event('footprint-panel-ready'));
    } catch (e) {
      console.error('[footprint-panel]', e);
      document.dispatchEvent(new CustomEvent('footprint-panel-error', { detail: String(e) }));
    }
  }
  for (var i = 0; i < N; i++) {
    (function (idx) {
      fetch('/footprint-panel.parts/p' + idx + '.js?v=1')
        .then(function (r) { if (!r.ok) throw new Error('p' + idx + ' ' + r.status); return r.text(); })
        .then(function (t) { parts[idx] = t; left--; go(); })
        .catch(function (e) {
          console.error(e);
          document.dispatchEvent(new CustomEvent('footprint-panel-error', { detail: String(e) }));
        });
    })(i);
  }
})();
