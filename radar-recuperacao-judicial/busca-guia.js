/* Busca por nome ou CNPJ dentro do guia, em confirmadas.json (tribunais) e receita.json (cadastro do CNPJ). A lista é baixada inteira: o nome digitado não sai do aparelho. */
(function (root) {
  'use strict';
  function norm(s) { return String(s || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9 ]+/g, ' ').replace(/\b(LTDA|EIRELI|EPP|ME|S A|SA)\b/g, ' ').replace(/\s+/g, ' ').trim(); }
  function acha(lista, q) {
    var d = String(q).replace(/\D/g, ''), n = norm(q), porCnpj = d.length >= 8 && !/[a-z]/i.test(q);
    if (!porCnpj && n.length < 3) return null;
    var visto = {};
    return lista.filter(function (r) {
      var ok = porCnpj ? String(r.cnpj || '').slice(0, 8) === d.slice(0, 8) : (' ' + norm(r.empresa)).indexOf(' ' + n) >= 0 || (' ' + norm(r.razao_social)).indexOf(' ' + n) >= 0;
      var k = r.cnpj || norm(r.empresa); if (!ok || visto[k]) return false; visto[k] = 1; return true;
    });
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { acha: acha, norm: norm }; return; }
  var f = document.getElementById('busca-form'), r = document.getElementById('busca-res'), L; if (!f || !r) return;
  function el(tag, t) { var e = document.createElement(tag); e.textContent = t; return e; }
  function bt(t, h) { var p = document.createElement('p'), a = el('a', t); a.className = 'btn btn-primary'; a.href = h; p.appendChild(a); r.appendChild(p); }
  function data(s) { return String(s).split('-').reverse().join('/'); }
  function mostra() {
    var a = acha(L, f.elements.q.value); r.textContent = '';
    if (!a) { r.appendChild(el('p', 'Escreva pelo menos 3 letras do nome ou o CNPJ.')); return f.elements.q.focus(); }
    r.appendChild(el('h2', a.length ? (a.length === 1 ? 'Encontramos 1 empresa' : 'Encontramos ' + a.length + ' empresas') : 'Não está na nossa lista'));
    if (!a.length) {
      r.appendChild(el('p', 'Ela não aparece no cadastro da Receita nem nas publicações recentes que lemos. Um pedido novo pode demorar a chegar. Confira também o DJEN e o tribunal, nos passos abaixo.'));
      return bt('Ser avisado se ela aparecer', '/radar-recuperacao-judicial/');
    }
    var u = document.createElement('ul');
    a.slice(0, 8).forEach(function (x) {
      var m = String(x.cnpj || '').replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
      u.appendChild(el('li', x.empresa + (m ? ', CNPJ ' + m : '') + '. ' + root.RADAR_FILTRO.rotulo(x) + (x.cidade ? ', em ' + x.cidade : '') + ' (' + x.uf + '). ' + (x.processo ? 'Processo ' + x.processo + ', publicação de ' : 'Registro na Receita de ') + data(x.data) + '.'));
    });
    r.appendChild(u); if (a.length > 8) r.appendChild(el('p', 'Mostramos 8. Escreva mais do nome para achar a sua.'));
    r.appendChild(el('p', 'Confirme o número do processo no tribunal antes de decidir.'));
    bt('Ver o que fazer agora', '/radar-recuperacao-judicial/guias/recuperacao-judicial-extrajudicial-falencia-diferencas-fornecedor');
  }
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.hidden = false; if (L) return mostra();
    function pega(n) { return fetch('/radar-recuperacao-judicial/' + n + '.json', { cache: 'no-cache' }).then(function (q) { if (!q.ok) throw new Error(q.status); return q.json(); }); }
    Promise.all([pega('confirmadas'), pega('receita')]).then(function (p) { var F = root.RADAR_FILTRO; L = F.junta(F.confirmadas(p[0]), F.daReceita(p[1])); mostra(); }).catch(function () { r.textContent = ''; r.appendChild(el('p', 'Não consegui abrir a lista. Confira a internet e toque de novo.')); });
  });
})(typeof window !== 'undefined' ? window : globalThis);
