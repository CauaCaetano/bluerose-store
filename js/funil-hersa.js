/* Funil anônimo da página da Hersa: conta até qual seção a visita chegou e quais botões foram clicados.
 * Sem cookie, sem identificador, sem IP guardado: só soma +1 por dia em contagem_paginas (mesma função do contador de visitas).
 * Cada seção conta no máximo uma vez por carregamento da página. */
(function () {
  'use strict';
  try {
    if (navigator.webdriver || !window.fetch) return;
    var URL_RPC = 'https://yihnfzwtkqdfnwziutqa.supabase.co/rest/v1/rpc/contar_pagina';
    var CHAVE = 'sb_publishable_nrMgwLCtiojWE-yWMeZK7g_iinpfY_5';
    var q = new URLSearchParams(location.search);
    var fonte = (q.get('utm_source') || '').toLowerCase();
    var origem = fonte === 'facebook' || fonte === 'instagram' || fonte === 'meta' ? 'facebook.com'
      : fonte === 'google' ? 'google.com'
      : (document.referrer ? (function () { try { return new URL(document.referrer).hostname; } catch (e) { return ''; } })() : '');
    var ja = {};
    function conta(nome) {
      if (ja[nome]) return; ja[nome] = 1;
      fetch(URL_RPC, {
        method: 'POST', keepalive: true,
        headers: { apikey: CHAVE, Authorization: 'Bearer ' + CHAVE, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_pagina: '/hersa/funil/' + nome, p_origem: origem })
      }).catch(function () {});
    }
    conta('0-entrou');
    function observar() {
      var ordem = ['resolve', 'os', 'minuto', 'preco', 'saber', 'perguntas'];
      var els = ordem.map(function (id) { return document.getElementById(id); });
      var pendente = false;
      function checar() {
        pendente = false;
        var fim = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 40;
        els.forEach(function (el, i) {
          if (!el) return;
          // conta a seção quando o topo dela passou de 60% da tela (ou a pessoa chegou ao fim da página)
          if (el.getBoundingClientRect().top < window.innerHeight * 0.6 || fim) conta((i + 1) + '-' + ordem[i]);
        });
      }
      window.addEventListener('scroll', function () { if (!pendente) { pendente = true; setTimeout(checar, 250); } }, { passive: true });
      checar();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', observar); else observar();
    var t0 = Date.now();
    setTimeout(function () { conta('t-30s'); }, 30000);
    document.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-conv]') : null;
      if (b) conta('clique-' + b.getAttribute('data-conv'));
    }, true);
    window.addEventListener('pagehide', function () { if (Date.now() - t0 < 8000) conta('saiu-antes-8s'); });
  } catch (x) { /* medição nunca quebra a página */ }
})();
