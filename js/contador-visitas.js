/* Contagem anonima de visitas: so a pagina, o dia e o tipo de origem (google, bing, direto...).
 * Sem cookie, sem identificador, sem IP guardado. Chave publica (anon); a service_role nunca vai ao front. */
(function () {
  try {
    if (navigator.webdriver) return;
    var ref = '';
    try { ref = document.referrer ? new URL(document.referrer).hostname : ''; } catch (e) {}
    var body = JSON.stringify({ p_pagina: location.pathname, p_origem: ref });
    fetch('https://yihnfzwtkqdfnwziutqa.supabase.co/rest/v1/rpc/contar_pagina', {
      method: 'POST', keepalive: true,
      headers: { apikey: 'sb_publishable_nrMgwLCtiojWE-yWMeZK7g_iinpfY_5', Authorization: 'Bearer sb_publishable_nrMgwLCtiojWE-yWMeZK7g_iinpfY_5', 'Content-Type': 'application/json' },
      body: body
    }).catch(function () {});
  } catch (e) {}
})();
