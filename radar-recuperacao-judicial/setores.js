(function () {
  'use strict';
  var BASE = 'https://yihnfzwtkqdfnwziutqa.supabase.co/rest/v1/';
  var CHAVE = 'sb_publishable_nrMgwLCtiojWE-yWMeZK7g_iinpfY_5'; // chave publica (anon), a mesma de lista-2026.js
  function set(k, t) { var e = document.getElementById('n-' + k); if (e) e.textContent = t; }
  var aoVivo = fetch(BASE + 'rpc/radar_rj_publico', {
    method: 'POST',
    headers: { apikey: CHAVE, Authorization: 'Bearer ' + CHAVE, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_limite: 500 })
  }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  var arquivo = fetch('/radar-recuperacao-judicial/confirmadas.json').then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; });
  Promise.all([aoVivo, arquivo])
    .then(function (p) { return p[0].concat(p[1]); })
    .then(function (j) {
      var c = {}, k;
      for (k in window.RADAR_SETOR.SETORES) c[k] = 0;
      window.RADAR_FILTRO.confirmadas(j).forEach(function (r) { window.RADAR_SETOR.classify(r).forEach(function (s) { c[s]++; }); });
      for (k in c) set(k, String(c[k]));
    })
    .catch(function () {
      for (var k in window.RADAR_SETOR.SETORES) set(k, 'indisponível agora');
    });
})();
