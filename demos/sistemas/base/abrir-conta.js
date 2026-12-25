// 25/12/2026: ícone instalado pela tela da demonstração abria sempre a demonstração, onde pagar é simulação (o cliente
// tocava em "Pagar com Pix" e nada era cobrado). Aberto pelo ícone, sem conta no endereço, vai para a porta do sistema:
// quem já entrou cai direto na conta, quem não entrou vê o login. Quem chega por um link continua vendo a demonstração.
(function () {
  var app = document.currentScript && document.currentScript.dataset.app;
  if (!app || /[?&]conta=/.test(location.search) || window.top !== window.self || document.referrer || !navigator.onLine) return;
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) location.replace(new URL('../../../app/' + app + '/', location.href).href);
})();
