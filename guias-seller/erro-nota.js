(function (root) {
  'use strict';
  var FRACAS = { nfe: 1, nf: 1, 'the': 1, of: 1, must: 1, be: 1, same: 1, as: 1, is: 1, a: 1, o: 1, e: 1, da: 1, 'do': 1, de: 1, to: 1, from: 1, with: 1, on: 1, nota: 1, fiscal: 1, invoice: 1, wrong: 1, parameters: 1, detail: 1, please: 1, erro: 1, error: 1, message: 1, status: 1, 400: 1, registration: 1, para: 1, que: 1, nao: 1, uma: 1, no: 1, na: 1, 'for': 1, not: 1, has: 1, been: 1, already: 1, sale: 1, mercado: 1, livre: 1, shopee: 1, xml: 1 };
  function limpa(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/nf-e/g, 'nfe').replace(/we.re/g, 'were').replace(/[^a-z0-9_]+/g, ' ').trim(); }
  function palavras(s) { var v = {}; limpa(s).split(' ').forEach(function (p) { if (p.length > 1 || /\d/.test(p)) v[p] = 1; }); return Object.keys(v); }
  function peso(p) { return FRACAS[p] ? 0.2 : 1; }
  // lista: [{codigos:[...], msgs:[...]}]. Devolve os índices que mais combinam, do melhor para o pior.
  function acha(texto, lista) {
    var t = limpa(texto), tp = palavras(texto); if (!t) return [];
    var tem = {}; tp.forEach(function (p) { tem[p] = 1; });
    var n = lista.map(function (e, i) {
      var cod = 0, msg = 0;
      e.codigos.forEach(function (c) { if ((' ' + t + ' ').indexOf(' ' + limpa(c) + ' ') >= 0) cod = 1; });
      e.msgs.forEach(function (m) {
        var lm = limpa(m), ps = palavras(m), tot = 0, ok = 0, forte = 0;
        if (lm.length > 8 && t.indexOf(lm) >= 0) { msg = Math.max(msg, 3 + lm.length / 20); return; }
        if (t.length > 8 && t.indexOf(' ') > 0 && palavras(t).some(function (p) { return !FRACAS[p]; }) && lm.indexOf(t.replace(/^wrong parameters detail /, '')) >= 0) { msg = Math.max(msg, 2.5); return; }
        ps.forEach(function (p) { tot += peso(p); if (tem[p]) { ok += peso(p); if (!FRACAS[p]) forte++; } });
        var nt = 0; tp.forEach(function (p) { nt += peso(p); });
        if (forte) msg = Math.max(msg, ok / Math.max(tot, Math.min(nt, tot)), forte >= 1 && nt ? 0.9 * ok / nt : 0);
      });
      return { i: i, n: msg >= 2 ? msg : cod + msg };
    }).filter(function (x) { return x.n >= 0.5; }).sort(function (a, b) { return b.n - a.n; });
    return n.filter(function (x) { return x.n >= n[0].n - 0.25; }).slice(0, 3).map(function (x) { return x.i; });
  }
  var API = { acha: acha, limpa: limpa };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }
  var f = document.getElementById('erro-nota'); if (!f) return;
  var r = document.getElementById('erro-nota-r'), blocos = [].slice.call(document.querySelectorAll('.er'));
  var lista = blocos.map(function (b) { return { loja: b.getAttribute('data-loja'), codigos: (b.getAttribute('data-codigos') || '').split(' ').filter(Boolean), msgs: [].map.call(b.querySelectorAll('code'), function (c) { return c.textContent; }).concat(b.querySelector('h3').textContent) }; });
  function p(t) { var e = document.createElement('p'); e.textContent = t; r.appendChild(e); }
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.textContent = ''; r.hidden = false; var v = f.elements.msg, loja = f.elements.loja.value;
    if (!v.value.trim()) { p('Cole a mensagem que apareceu, inteira ou só um pedaço.'); v.focus(); return; }
    var idx = lista.map(function (e, i) { return i; }).filter(function (i) { return lista[i].loja.indexOf(loja) >= 0; });
    var a = acha(v.value, idx.map(function (i) { return lista[i]; }));
    if (!a.length) { p(f.getAttribute('data-vazio') || 'Não achei essa mensagem na lista oficial. Confira se escolheu a loja certa. Se vier escrito Rejeição com um número, quem recusou foi a Sefaz: veja o número com o suporte do seu emissor.'); return; }
    if (a.length > 1) p('Achei ' + a.length + ' parecidas. A mais provável vem primeiro.');
    a.forEach(function (k) { [].forEach.call(blocos[idx[k]].children, function (c) { r.appendChild(c.cloneNode(true)); }); });
    r.scrollIntoView({ block: 'nearest' });
  });
})(typeof window !== 'undefined' ? window : globalThis);
