/* Pixel da Meta (anúncios do Instagram/Facebook).
 *
 * Só carrega com o aceite de cookies de marketing (js/cookies.js). Sem aceite, nada é enviado à Meta.
 * Eventos:
 *   PageView          ao abrir a página (depois do aceite)
 *   ViewContent       clique em "Testar a demonstração"
 *   InitiateCheckout  clique em "Assinar" (abre o teste de 7 dias)
 *   StartTrial        cartão enviado ao Mercado Pago no teste grátis (js/conta.js)
 * Uso: window.brPixel('StartTrial', { value: 179, currency: 'BRL' })
 * A página precisa liberar connect.facebook.net (script-src) e www.facebook.com (img-src e connect-src) na CSP.
 */
(function () {
  'use strict';
  var ID = '1026626687179961';
  var fila = [];

  window.brPixel = function (evento, dados) {
    if (!ID) return;
    if (window.fbq && window.fbq.brPronto) window.fbq('track', evento, dados || {});
    else fila.push([evento, dados || {}]);
  };

  function aceitou() { return !!(window.brConsentimento && window.brConsentimento('marketing')); }

  function carregar() {
    if (!ID || window.fbq || !aceitou()) return;
    var f = window.fbq = function () { f.callMethod ? f.callMethod.apply(f, arguments) : f.queue.push(arguments); };
    if (!window._fbq) window._fbq = f;
    f.push = f; f.loaded = true; f.version = '2.0'; f.queue = [];
    var s = document.createElement('script');
    s.async = true; s.src = 'https://connect.facebook.net/en_US/fbevents.js';
    document.head.appendChild(s);
    f('set', 'autoConfig', false, ID); // só os eventos daqui: a Meta não lê botões nem textos da página, que pode ter a lista de quem deve
    f('init', ID);
    f('track', 'PageView');
    f.brPronto = true;
    fila.splice(0).forEach(function (e) { f('track', e[0], e[1]); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', carregar); else carregar();
  document.addEventListener('br-consentimento', carregar);
})();
