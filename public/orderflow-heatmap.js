/*! orderflow-heatmap deepchart — base64 assembler (wrapped) */
(function () {
  var N = 16;
  var parts = new Array(N);
  var left = N;
  function tryAssemble() {
    if (left) return;
    var b64 = parts.join('').replace(/\s+/g, '');
    var bin = atob(b64);
    var u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    var src = (typeof TextDecoder !== 'undefined') ? new TextDecoder('utf-8').decode(u8) : Array.from(u8, function (c) { return String.fromCharCode(c); }).join('');
    try {
      (0, eval)(src);
      document.dispatchEvent(new Event('orderflow-heatmap-ready'));
    } catch (e) {
      console.error('[OrderflowHeatmap]', e);
      document.dispatchEvent(new CustomEvent('orderflow-heatmap-error', { detail: String(e) }));
    }
  }
  for (var i = 0; i < N; i++) {
    (function (idx) {
      fetch('/orderflow-heatmap.parts/b' + idx + '.txt?v=dc3')
        .then(function (r) { if (!r.ok) throw new Error('b' + idx + ' ' + r.status); return r.text(); })
        .then(function (t) { parts[idx] = t; left--; tryAssemble(); })
        .catch(function (e) {
          console.error(e);
          document.dispatchEvent(new CustomEvent('orderflow-heatmap-error', { detail: String(e) }));
        });
    })(i);
  }
})();
