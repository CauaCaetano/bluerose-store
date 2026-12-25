/* Funil anônimo do Anshar: até onde a visita desceu, quais botões clicou e se a demonstração abriu.
 * Sem cookie, sem identificador, sem IP guardado: só soma +1 por dia em contagem_paginas (mesma função do contador de visitas).
 * Vale para /anshar (página de venda) e para a demonstração. Cada passo conta no máximo uma vez por carregamento. */
(function () {
  'use strict';
  try {
    if (navigator.webdriver || !window.fetch || !/(^|\.)bluerose-store\.com$/.test(location.hostname)) return;
    var URL_RPC = 'https://yihnfzwtkqdfnwziutqa.supabase.co/rest/v1/rpc/contar_pagina';
    var CHAVE = 'sb_publishable_nrMgwLCtiojWE-yWMeZK7g_iinpfY_5'; // chave pública
    var ext = /\/anshar-extrato/.test(location.pathname), cad = /\/anshar-caderno/.test(location.pathname), pla = /\/anshar-planilha/.test(location.pathname), cer = /\/anshar-certificado/.test(location.pathname), demo = /\/demos\/sistemas\/anshar\//.test(location.pathname), q = new URLSearchParams(location.search), fonte = (q.get('utm_source') || '').toLowerCase();
    // a origem do anúncio acompanha a visita até a demonstração, só nesta aba
    try { if (fonte) sessionStorage.setItem('br-anshar-fonte', fonte); else fonte = sessionStorage.getItem('br-anshar-fonte') || ''; } catch (e) { /* sem armazenamento */ }
    var ref = ''; try { ref = document.referrer ? new URL(document.referrer).hostname : ''; } catch (e) { /* referência inválida */ }
    var origem = /^(meta|facebook|instagram|fb|ig)$/.test(fonte) ? 'facebook.com' : fonte === 'google' ? 'google.com' : ref, ja = {};
    var conta = function (nome) {
      if (ja[nome]) return; ja[nome] = 1;
      fetch(URL_RPC, { method: 'POST', keepalive: true, headers: { apikey: CHAVE, Authorization: 'Bearer ' + CHAVE, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_pagina: '/anshar/' + (demo ? 'demo/' : cad ? 'caderno/' : ext ? 'extrato/' : pla ? 'planilha/' : cer ? 'certificado/' : 'funil/') + nome, p_origem: origem }) }).catch(function () {});
    };
    var t0 = Date.now(); conta('0-entrou');
    setTimeout(function () { conta('t-30s'); }, 30000);
    window.addEventListener('pagehide', function () { if (Date.now() - t0 < 8000) conta('saiu-antes-8s'); });
    if (demo) {
      document.addEventListener('click', function (e) { var b = e.target && e.target.closest ? e.target.closest('a,button') : null; if (!b) return; if (/anshar\.html#precos/.test(b.getAttribute('href') || '')) conta('clique-usar'); else if (b.dataset.qz === 'usa') conta('questionario-fim'); else if (b.dataset.qz === 'falta') conta('pedido-personalizado'); else if (b.dataset.qz === 'pular') conta('questionario-pulou'); else if (b.dataset.qzV) conta('questionario-comecou'); }, true);
      var telas = 0;
      window.addEventListener('hashchange', function () { telas++; if (telas === 1) conta('1-abriu-tela'); if (telas === 5) conta('2-abriu-5-telas'); });
      var olha = setInterval(function () { if (!document.querySelector('main.abre')) { clearInterval(olha); conta('0-carregou'); } }, 1000);
      setTimeout(function () { clearInterval(olha); }, 90000);
      return;
    }
    if (pla) return;
    if (cer) { window.addEventListener('certificado-fez', function () { conta('1-fez'); }); window.addEventListener('certificado-imprimiu', function () { conta('2-imprimiu'); }); document.addEventListener('click', function (e) { var b = e.target && e.target.closest ? e.target.closest('a[href="anshar#precos"]') : null; if (b) conta('3-testar'); }, true); return; }
    if (ext) { window.addEventListener('extrato-leu', function () { conta('1-leu'); }); document.addEventListener('click', function (e) { var b = e.target && e.target.closest ? e.target.closest('#ex-levar,#ex-ver') : null; if (b) conta(b.id === 'ex-ver' ? '0-exemplo' : '2-levar'); }, true); return; }
    if (cad) { window.addEventListener('caderno-anotou', function (e) { conta('1-anotou'); if (e.detail >= 5) conta('2-anotou-5'); }); document.addEventListener('click', function (e) { var b = e.target && e.target.closest ? e.target.closest('#cd-levar') : null; if (b) conta('3-levar'); }, true); return; }
    var ramo = document.getElementById('ab-ramo'); if (ramo) ramo.addEventListener('change', function () { if (ramo.value) conta('ramo-' + ramo.value); });
    var prova = document.getElementById('prova-t'); if (prova) prova.addEventListener('input', function () { conta('prova-usou'); });
    var ordem = ['telas', 'contas', 'reclamacoes', 'precos', 'dados'], pendente = false;
    var checar = function () {
      pendente = false;
      ordem.forEach(function (id, i) { var el = document.getElementById(id); if (el && el.getBoundingClientRect().top < window.innerHeight * 0.6) conta((i + 1) + '-' + id); });
    };
    window.addEventListener('scroll', function () { if (!pendente) { pendente = true; setTimeout(checar, 250); } }, { passive: true });
    document.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('a,button') : null; if (!b) return;
      var h = b.getAttribute('href') || '';
      if (b.dataset.dor) { conta('dor-' + b.dataset.dor); return; }
      if (b.id === 'ab-meu') conta('clique-meus-dados');
      if (b.hasAttribute('data-teste') || b.hasAttribute('data-assinar-app')) conta('clique-teste-' + (b.getAttribute('data-produto') || 'geral').replace(/^.*-/, ''));
      else if (/demos\/sistemas\/anshar/.test(h)) conta('clique-demo');
      else if (/anshar-caderno/.test(h)) conta('clique-caderno');
      else if (/anshar-extrato/.test(h)) conta('clique-extrato');
      else if (/anshar-certificado/.test(h)) conta('clique-certificado');
      else if (/anshar-planilha/.test(h)) conta('clique-planilha');
      else if (h === '#precos') conta('clique-ver-precos');
      else if (/wa\.me|whatsapp/.test(h)) conta('clique-whatsapp');
    }, true);
  } catch (x) { /* medição nunca quebra a página */ }
})();
