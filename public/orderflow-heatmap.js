/**
 * Placeholder — replace this file with the full orderflow-heatmap.js (UMD, ~40KB).
 *
 *   cp orderflow-heatmap.js public/orderflow-heatmap.js
 *   git add public/orderflow-heatmap.js && git commit -m "feat(orderflow): full heatmap module" && git push
 *
 * Until then the panel shows a load error instead of a silent hang.
 */
(function (g) {
  console.error(
    '[OrderflowHeatmap] Missing full module. Copy orderflow-heatmap.js to public/orderflow-heatmap.js and redeploy.'
  );
  g.OrderflowHeatmap = {
    create: function () {
      throw new Error('orderflow-heatmap.js non installato in public/');
    },
    providers: { binance: function () { return function () { return { book: function () { return null; }, close: function () {} }; }; }, demo: function () { return function () { return { book: function () { return null; }, close: function () {} }; }; } },
    themes: {},
    defaults: {},
    util: {}
  };
})(typeof self !== 'undefined' ? self : this);
