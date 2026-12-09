/*! footprint-panel — base64 assembler (axis scale) */
(function () {
  var N = 6, parts = new Array(N), left = N;
  function go() {
    if (left) return;
    var b64 = parts.join('').replace(/\s+/g, '');
    var bin = atob(b64);
    var u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    var src = new TextDecoder('utf-8').decode(u8);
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
      fetch('/footprint-panel.parts/a' + idx + '.txt?v=axis1')
        .then(function (r) { if (!r.ok) throw new Error('a' + idx + ' ' + r.status); return r.text(); })
        .then(function (t) { parts[idx] = t; left--; go(); })
        .catch(function (e) {
          console.error(e);
          document.dispatchEvent(new CustomEvent('footprint-panel-error', { detail: String(e) }));
        });
    })(i);
  }
})();
