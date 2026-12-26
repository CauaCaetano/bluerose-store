/* Página inicial: o caixa de exemplo da abertura (fica só nesta tela) e as três telas do dia */
(function () {
  var cx = document.getElementById('in-caixa');
  if (cx) {
    var v = { entrou: 1240, saiu: 380, falta: 215 }, usou = false;
    var form = document.getElementById('in-form'), campo = document.getElementById('in-txt'), lista = document.getElementById('in-lista'), aviso = document.getElementById('in-aviso');
    var brl = function (n) { return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); };
    var valor = function (t) { // 80 · 1.250,90 · 12.50
      var m = t.match(/\d[\d.,]*/); if (!m) return 0;
      var s = m[0].replace(/[.,]+$/, '');
      s = /,\d{1,2}$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : /\.\d{1,2}$/.test(s) ? s.replace(/,/g, '') : s.replace(/[.,]/g, '');
      var n = parseFloat(s); return n > 0 && n < 1e7 ? n : 0;
    };
    var pinta = function () {
      cx.querySelector('[data-v="entrou"]').textContent = brl(v.entrou); cx.querySelector('[data-v="saiu"]').textContent = brl(v.saiu); cx.querySelector('[data-v="falta"]').textContent = brl(v.falta);
      var f = cx.querySelector('[data-v="ficou"]'); f.textContent = brl(v.entrou - v.saiu); f.classList.toggle('neg', v.entrou < v.saiu);
    };
    var lanca = function (t) {
      t = t.trim(); var n = valor(t), b = t.toLowerCase();
      if (!n) { aviso.textContent = 'Faltou o valor. Exemplo: vendi 80 no pix'; campo.focus(); return; }
      if (/fiado|fiou|\bdeve|levou/.test(b)) { v.falta += n; aviso.textContent = 'Entrou na lista de quem deve.'; }
      else if (/gast|pagu|compr|sa[ií]u/.test(b)) { v.saiu += n; aviso.textContent = 'Gasto lançado.'; }
      else { v.entrou += n; aviso.textContent = 'Venda lançada.'; }
      pinta();
      var li = document.createElement('li'), s = document.createElement('span'), p = document.createElement('b');
      s.textContent = t.charAt(0).toUpperCase() + t.slice(1); p.textContent = brl(n); li.className = 'novo'; li.append(s, p); lista.prepend(li);
      while (lista.children.length > 3) lista.lastElementChild.remove();
      campo.value = '';
      if (!usou) { usou = true; if (window.brPasso) window.brPasso('lancou-exemplo'); }
    };
    form.addEventListener('submit', function (e) { e.preventDefault(); lanca(campo.value); });
    cx.querySelectorAll('.in-dicas button').forEach(function (b) { b.addEventListener('click', function () { lanca(b.textContent); }); });
  }
  // no computador os três momentos viram abas com uma tela grande; no celular ficam em sequência
  var dia = document.getElementById('in-dia'), largo = window.matchMedia('(min-width: 1001px)');
  if (!dia) return;
  var ps = [].slice.call(dia.querySelectorAll('.in-passo')), fs = [].slice.call(dia.querySelectorAll('figure')), qual = 0;
  var mostra = function () {
    var l = largo.matches; dia.classList.toggle('abas', l);
    if (l) { dia.setAttribute('role', 'tablist'); dia.setAttribute('aria-orientation', 'vertical'); dia.setAttribute('aria-labelledby', 't-dia'); } else ['role', 'aria-orientation', 'aria-labelledby'].forEach(function (a) { dia.removeAttribute(a); });
    ps.forEach(function (p, i) { if (l) { p.setAttribute('role', 'tab'); p.setAttribute('aria-selected', String(i === qual)); p.tabIndex = i === qual ? 0 : -1; } else { ['role', 'aria-selected', 'tabindex'].forEach(function (a) { p.removeAttribute(a); }); } });
    fs.forEach(function (f, i) { f.hidden = l && i !== qual; });
  };
  ps.forEach(function (p, i) {
    p.addEventListener('click', function () { if (largo.matches) { qual = i; mostra(); } });
    p.addEventListener('keydown', function (e) {
      if (!largo.matches) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); qual = (i + (e.key === 'ArrowDown' ? 1 : 2)) % 3; mostra(); ps[qual].focus(); }
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); qual = i; mostra(); }
    });
  });
  largo.addEventListener('change', mostra); mostra();
})();
