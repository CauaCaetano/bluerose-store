(function () {
  'use strict';
  var BASE = 'https://yihnfzwtkqdfnwziutqa.supabase.co/rest/v1/';
  var CHAVE = 'sb_publishable_nrMgwLCtiojWE-yWMeZK7g_iinpfY_5'; // chave publica (anon)
  var $ = function (id) { return document.getElementById(id); };
  function fmtData(d) { var p = String(d || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : ''; }
  function set(id, t) { var e = $(id); if (e) e.textContent = t; }
  var aoVivo = fetch(BASE + 'rpc/radar_rj_publico', {
    method: 'POST',
    headers: { apikey: CHAVE, Authorization: 'Bearer ' + CHAVE, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_limite: 500 })
  }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  var arquivo = fetch('/radar-recuperacao-judicial/confirmadas.json').then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; });
  var receita = fetch('/radar-recuperacao-judicial/receita.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  Promise.all([aoVivo.catch(function () { return []; }), arquivo, receita])
    .then(function (p) { var F = window.RADAR_FILTRO; return F.junta(F.confirmadas(p[0].concat(p[1])), F.daReceita(p[2])); })
    .then(function (j) {
      if (!j.length) return;
      var rj = 0, fal = 0, ufs = {}, ultima = '';
      j.forEach(function (r) {
        if (r.situacao_nome === 'falencia') fal++; else rj++;
        if (r.uf) ufs[r.uf] = 1;
        if (r.data && r.data > ultima) ultima = r.data;
      });
      set('res-rj', rj.toLocaleString('pt-BR'));
      set('res-fal', fal.toLocaleString('pt-BR'));
      set('res-uf', String(Object.keys(ufs).length));
      set('res-data', fmtData(ultima));
    })
    .catch(function () {}); // sem internet ficam os números gravados na página
})();
