/* Anshar · avisa o pixel da Meta (js/meta-pixel.js, só com aceite de cookies de marketing).
 * InitiateCheckout: clique em "Testar 30 dias grátis" ou "Assinar" de um plano. ViewContent: abrir a demonstração. */
(function () {
  'use strict';
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-teste],[data-assinar-app],a[href*="demos/sistemas/anshar"]') : null;
    if (!b || !window.brPixel) return;
    try {
      if (b.hasAttribute('data-produto')) window.brPixel('InitiateCheckout', { content_name: b.getAttribute('data-teste-nome') || 'Anshar', value: Number(b.getAttribute('data-teste-mensal')) || 0, currency: 'BRL' });
      else window.brPixel('ViewContent', { content_name: 'Anshar demonstração' });
    } catch (x) { /* medição nunca derruba o clique */ }
  }, true);
})();
