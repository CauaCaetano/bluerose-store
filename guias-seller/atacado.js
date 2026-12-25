(function (root) {
  'use strict';
  function num(s) { s = String(s == null ? '' : s).replace(/[^\d,.]/g, ''); if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); return s ? parseFloat(s) : NaN; }
  function cent(n) { return Math.round((n + 1e-9) * 100) / 100; }
  // faixas: [{un, preco}] em reais. Devolve a porcentagem de cada uma e os erros que o Mercado Livre recusa.
  function converte(base, faixas, promo, custo, comissao) {
    var F = faixas.slice().sort(function (a, b) { return a.un - b.un; }), antes = 0, vistas = {};
    return F.map(function (f) {
      var pct = cent((1 - f.preco / base) * 100), erro = '';
      if (f.un < 2 || f.un > 100 || f.un % 1) erro = 'A quantidade vai de 2 a 100.';
      else if (vistas[f.un]) erro = 'Quantidade repetida.';
      else if (f.preco >= base) erro = 'Precisa ser menor que o preço normal.';
      else if (pct <= antes) erro = 'O desconto precisa ser maior que o da faixa anterior.';
      vistas[f.un] = 1; if (!erro) antes = pct;
      var fica = cent(base * (1 - pct / 100)), comPromo = promo ? cent(cent(base * (1 - promo / 100)) * (1 - pct / 100)) : fica;
      return { un: f.un, preco: f.preco, pct: pct, fica: fica, comPromo: comPromo, erro: erro, sobra: custo > 0 ? cent(comPromo - comPromo * comissao / 100 - custo) : null };
    });
  }
  var API = { num: num, converte: converte };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }
  var f = document.getElementById('atacado'); if (!f) return;
  var r = document.getElementById('atacado-r'), E = f.elements;
  function R(n) { return (n < 0 ? '-' : '') + 'R$\u00a0' + Math.abs(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function P(n) { return n.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%'; }
  function el(t, x, em) { var e = document.createElement(t); if (x != null) e.textContent = x; (em || r).appendChild(e); return e; }
  function erro(c, t) { el('p', t); c.setAttribute('aria-invalid', 'true'); c.focus(); }
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.textContent = ''; r.hidden = false;
    [].forEach.call(E, function (c) { c.removeAttribute('aria-invalid'); });
    var base = num(E.base.value), L = [], i, u, v, promo = E.promo.value.trim() ? num(E.promo.value) : 0, custo = E.custo.value.trim() ? num(E.custo.value) : 0, com = E.comissao.value.trim() ? num(E.comissao.value) : 14;
    if (!(base > 0)) return erro(E.base, 'Escreva o preço normal do anúncio. Exemplo: 100,00');
    for (i = 1; i <= 5; i++) {
      u = E['un' + i].value.trim(); v = E['pr' + i].value.trim(); if (!u && !v) continue;
      if (!(num(u) > 0)) return erro(E['un' + i], 'Escreva a quantidade da faixa ' + i + '.');
      if (!(num(v) > 0)) return erro(E['pr' + i], 'Escreva o preço por unidade da faixa ' + i + '.');
      L.push({ un: num(u), preco: num(v) });
    }
    if (!L.length) return erro(E.un1, 'Preencha pelo menos uma faixa. Exemplo: 5 unidades a 95,00');
    if (!(promo >= 0 && promo < 100)) return erro(E.promo, 'Escreva a promoção em %, ou deixe vazio.');
    if (!(custo >= 0)) return erro(E.custo, 'Escreva quanto o produto custa, ou deixe vazio.');
    if (!(com >= 0 && com <= 40)) return erro(E.comissao, 'Escreva a comissão, em %. Exemplo: 14');
    var X = converte(base, L, promo, custo, com), ruins = X.filter(function (x) { return x.erro; }), perde = X.filter(function (x) { return !x.erro && x.sobra !== null && x.sobra <= 0; });
    el('h3', ruins.length ? 'Ajuste ' + (ruins.length === 1 ? 'uma faixa' : ruins.length + ' faixas') + ' antes de cadastrar' : 'Porcentagens para cadastrar');
    var ul = el('ul');
    X.forEach(function (x) {
      var li = el('li', null, ul); el('b', x.un + ' unidades ou mais: ' + (x.erro ? R(x.preco) + ' não passa' : P(x.pct)), li);
      li.appendChild(document.createTextNode('. ' + (x.erro || (promo ? 'Com a promoção, sai a ' + R(x.comPromo) + ' em vez de ' + R(x.preco) + '.' : 'Sai a ' + R(x.fica) + ' por unidade.') + (x.sobra !== null ? (x.sobra > 0 ? ' Restam ' + R(x.sobra) + ' antes do envio e do imposto.' : ' Dá prejuízo de ' + R(-x.sobra) + ' antes do envio.') : ''))));
    });
    if (promo) el('p', 'O desconto da faixa vale sobre o preço da promoção. Para manter o preço da tabela antiga, tire o atacado da promoção na Central de promoções.');
    if (perde.length) el('p', 'Tem faixa que não cobre o produto e a comissão. Reveja antes de cadastrar.');
    if (!ruins.length) {
      var a = el('textarea'), q = el('p'), b = el('button', 'Copiar as porcentagens', q); a.readOnly = true; a.rows = X.length + 1; a.setAttribute('aria-label', 'Lista para copiar'); b.type = 'button'; b.className = 'btn btn-primary';
      a.value = 'Preço normal: ' + R(base).replace('\u00a0', ' ') + '\n' + X.map(function (x) { return 'A partir de ' + x.un + ' unidades: ' + P(x.pct) + ' de desconto'; }).join('\n');
      b.addEventListener('click', function () { function mao() { a.focus(); a.select(); b.textContent = 'Selecionado: agora copie'; } if (navigator.clipboard) navigator.clipboard.writeText(a.value).then(function () { b.textContent = 'Copiado'; }, mao); else mao(); });
    }
    r.scrollIntoView({ block: 'nearest' });
  });
})(typeof window !== 'undefined' ? window : globalThis);
