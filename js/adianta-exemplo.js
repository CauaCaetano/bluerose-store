/* Quando a pessoa mostra interesse (toca num problema ou lança na caixa), o exemplo do Anshar começa a baixar em silêncio. Quem economiza dados não baixa nada. */
(function () {
  'use strict';
  var c = navigator.connection || {}, foi = false, D = new URL('../demos/sistemas/anshar/', document.currentScript.src).href;
  if (c.saveData || /2g/.test(c.effectiveType || '')) return;
  function pega(u) { var l = document.createElement('link'); if (l.relList && l.relList.supports && l.relList.supports('prefetch')) { l.rel = 'prefetch'; l.as = 'fetch'; l.href = D + u; document.head.append(l); } else fetch(D + u, { priority: 'low' }).catch(function () {}); }
  function vai() {
    if (foi) return; foi = true; ['vendor/pglite/pglite.wasm', 'vendor/pglite/pglite.data'].forEach(pega);
    fetch(D + 'banco/copias/indice.json').then(function (r) { return r.json(); }).then(function (i) { pega('banco/copias/equipe-geral.tgz?v=' + i.copias['equipe-geral']); }).catch(function () {});
  }
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[data-dor],[data-adianta]')) vai(); });
  document.addEventListener('submit', function (e) { if (e.target.matches('[data-adianta]')) vai(); });
})();
