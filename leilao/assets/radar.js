/* Radar de imoveis da Caixa: filtros da pagina de cidade e busca de cidade. Sem dependencias, sem rastreamento. */
(function () {
  function norm(s) {
    return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  }

  // Busca de cidade (pagina do Radar)
  var box = document.getElementById('busca-cidade');
  var list = document.getElementById('sugestoes');
  var dados = document.getElementById('dados-cidades');
  if (box && list && dados) {
    var cidades = JSON.parse(dados.textContent);
    box.addEventListener('input', function () {
      var q = norm(box.value.trim());
      list.textContent = '';
      if (q.length < 2) return;
      var n = 0;
      for (var i = 0; i < cidades.length && n < 8; i++) {
        var c = cidades[i];
        if (norm(c.n).indexOf(q) !== -1) {
          var li = document.createElement('li');
          var a = document.createElement('a');
          a.href = c.u;
          a.textContent = c.n + ' - ' + c.uf + ' (' + c.q + (c.q === 1 ? ' imóvel)' : ' imóveis)');
          li.appendChild(a);
          list.appendChild(li);
          n++;
        }
      }
      if (!n) {
        var e = document.createElement('li');
        e.textContent = 'Nenhuma cidade encontrada na lista atual.';
        e.className = 'small muted';
        list.appendChild(e);
      }
    });
  }

  // Filtros da pagina de cidade
  var grid = document.getElementById('lista-imoveis');
  if (!grid) return;
  var cards = Array.prototype.slice.call(grid.children);
  var fm = document.getElementById('f-mod');
  var ft = document.getElementById('f-tipo');
  var ff = document.getElementById('f-fin');
  var fd = document.getElementById('f-desc');
  var fo = document.getElementById('f-ord');
  var out = document.getElementById('contagem');

  function aplicar() {
    var vis = [];
    cards.forEach(function (c) {
      var ok = true;
      if (fm.value && c.dataset.mod !== fm.value) ok = false;
      if (ft.value && c.dataset.tipo !== ft.value) ok = false;
      if (ff.value && c.dataset.fin !== ff.value) ok = false;
      if (fd.value && parseFloat(c.dataset.desc) < parseFloat(fd.value)) ok = false;
      c.hidden = !ok;
      if (ok) vis.push(c);
    });
    var o = fo.value;
    vis.sort(function (a, b) {
      if (o === 'desc') return parseFloat(b.dataset.desc) - parseFloat(a.dataset.desc);
      if (o === 'preco') return parseFloat(a.dataset.preco) - parseFloat(b.dataset.preco);
      if (o === 'm2') return (parseFloat(a.dataset.m2) || 1e12) - (parseFloat(b.dataset.m2) || 1e12);
      return parseInt(a.dataset.i, 10) - parseInt(b.dataset.i, 10);
    });
    vis.forEach(function (c) { grid.appendChild(c); });
    out.textContent = vis.length + ' de ' + cards.length + ' nesta página';
  }
  [fm, ft, ff, fd, fo].forEach(function (el) { el.addEventListener('change', aplicar); });
  aplicar();
})();
