/* Hersa · página de venda (hersa.html).
 *
 * PONTO ÚNICO DE CONVERSÃO: window.hersaConversao(evento)
 *   evento = 'assinar'  clique em "Assinar" (abre o teste de 7 dias / assinatura do js/conta.js)
 *            'demo'     clique em "Testar a demonstração" (abre o app em modo demonstração)
 * Está vazio de propósito. Quando o ID do Google Ads chegar, o disparo entra SÓ aqui, por exemplo:
 *   if (window.gtag) gtag('event', 'conversion', { send_to: 'AW-XXXXXXXXX/' + (evento === 'assinar' ? 'ROTULO_ASSINAR' : 'ROTULO_DEMO') });
 * Lembrar: a CSP do hersa.html só aceita script do próprio site. Para o gtag, liberar www.googletagmanager.com em
 * script-src e www.google.com / www.googleadservices.com / googleads.g.doubleclick.net em connect-src e img-src,
 * e só carregar depois do aceite de cookies (js/cookies.js).
 */
(function () {
  'use strict';
  window.hersaConversao = window.hersaConversao || function (evento) {
    if (!window.brPixel) return;
    if (evento === 'assinar') window.brPixel('InitiateCheckout', { content_name: 'Hersa', value: 179, currency: 'BRL' });
    else if (evento === 'demo') window.brPixel('ViewContent', { content_name: 'Hersa demonstração' });
  };

  // todo botão com data-conv avisa o ponto único (fase de captura: roda antes de a página sair ou de a janela abrir)
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-conv]') : null;
    if (!b) return;
    try { window.hersaConversao(b.getAttribute('data-conv')); } catch (x) { /* medição nunca derruba o clique */ }
  }, true);

  // barra fixa do celular: só aparece quando os botões do topo saíram da tela
  function barra() {
    var b = document.querySelector('.hv-barra'), topo = document.querySelector('.hv-topo .hv-acoes');
    if (!b || !topo || !('IntersectionObserver' in window)) return;
    new IntersectionObserver(function (es) { b.classList.toggle('hv-on', !es[0].isIntersecting); }).observe(topo);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', barra); else barra();
})();
