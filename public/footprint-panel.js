/*! footprint-panel bootstrap — loads full module (Shadow DOM component) */
(function () {
  if (customElements.get('footprint-panel')) {
    document.dispatchEvent(new Event('footprint-panel-ready'));
    return;
  }
  // Commit with full ~33KB UMD (before accidental loader overwrite)
  var src =
    'https://cdn.jsdelivr.net/gh/Nikipedia1/trading-terminal@ae7acca7fcf362d1d7782d2821e194e1b24839bd/public/footprint-panel.js';
  var s = document.createElement('script');
  s.src = src;
  s.async = true;
  s.onload = function () {
    document.dispatchEvent(new Event('footprint-panel-ready'));
  };
  s.onerror = function () {
    // Fallback: same path on GitHub raw
    var s2 = document.createElement('script');
    s2.src =
      'https://raw.githubusercontent.com/Nikipedia1/trading-terminal/ae7acca7fcf362d1d7782d2821e194e1b24839bd/public/footprint-panel.js';
    s2.onload = function () {
      document.dispatchEvent(new Event('footprint-panel-ready'));
    };
    s2.onerror = function () {
      document.dispatchEvent(
        new CustomEvent('footprint-panel-error', {
          detail: 'Impossibile caricare footprint-panel.js',
        })
      );
    };
    document.head.appendChild(s2);
  };
  document.head.appendChild(s);
})();
