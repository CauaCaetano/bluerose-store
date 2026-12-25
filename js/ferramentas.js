/* Busca e filtro da lista de ferramentas. Sem JavaScript a lista inteira continua na página. */
(function () {
  'use strict';
  var q = document.getElementById('fe-q'), n = document.getElementById('fe-n'), S = [].slice.call(document.querySelectorAll('.fe-grupo')); if (!q || !S.length) return;
  function norm(s) { return String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  var I = []; S.forEach(function (g) { [].forEach.call(g.querySelectorAll('li'), function (li) { I.push({ li: li, g: g, t: norm(li.textContent + ' ' + g.querySelector('h2').textContent) }); }); });
  document.querySelector('.fe-busca').hidden = false;
  q.addEventListener('input', function () {
    var p = norm(q.value).split(/\s+/).filter(Boolean), c = 0;
    I.forEach(function (i) { var ok = p.every(function (w) { return i.t.indexOf(w) >= 0; }); i.li.hidden = !ok; if (ok) c++; });
    S.forEach(function (g) { g.hidden = !g.querySelector('li:not([hidden])'); });
    document.querySelector('.fe-ir').hidden = !!p.length;
    n.textContent = !p.length ? '' : c ? (c === 1 ? '1 ferramenta' : c + ' ferramentas') : 'Nenhuma com essa palavra. Tente "frete", "Shopee", "MEI" ou "prazo".';
  });
})();
