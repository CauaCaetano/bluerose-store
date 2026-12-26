/* Contagem anonima de visitas: so a pagina, o dia e o tipo de origem (google, bing, direto...).
 * Sem cookie, sem identificador, sem IP guardado. Chave publica (anon); a service_role nunca vai ao front. */
(function () {
  try {
    if (navigator.webdriver) return;
    var ref = '';
    try { ref = document.referrer ? new URL(document.referrer).hostname : ''; } catch (e) {}
    var ja = {};
    var contar = function (pagina) {
      if (ja[pagina]) return; ja[pagina] = 1;
      fetch('https://yihnfzwtkqdfnwziutqa.supabase.co/rest/v1/rpc/contar_pagina', {
        method: 'POST', keepalive: true,
        headers: { apikey: 'sb_publishable_nrMgwLCtiojWE-yWMeZK7g_iinpfY_5', Authorization: 'Bearer sb_publishable_nrMgwLCtiojWE-yWMeZK7g_iinpfY_5', 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_pagina: pagina, p_origem: ref })
      }).catch(function () {});
    };
    window.brPasso = function (nome) { contar('/' + nome + location.pathname); }; // passo dentro da pagina, so o total do dia
    // conta depois de 2 s com a pagina na tela: robo que so abre e fecha fica fora da conta
    var viu = function () { if (document.visibilityState === 'visible') setTimeout(function () { if (document.visibilityState === 'visible') contar(location.pathname); }, 2000); };
    viu(); document.addEventListener('visibilitychange', viu);
    // a ferramenta foi mexida e a pagina levou alguem a um sistema? So o total do dia; o que foi digitado nunca sai daqui
    var usou = function (e) { if (e.isTrusted && e.target.closest && e.target.closest('main') && !e.target.closest('dialog')) contar('/uso' + location.pathname); };
    document.addEventListener('input', usou, true);
    document.addEventListener('change', usou, true);
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('main a[href]'), m = a && a.origin === location.origin && a.pathname.match(/^\/(anshar|hersa|jano|auditor-margem|sob-medida)(\.html|\/)?$/);
      if (m && m[1] !== location.pathname.split('/')[1].replace('.html', '')) contar('/leva-' + m[1] + location.pathname);
    }, true);
  } catch (e) {}
})();
