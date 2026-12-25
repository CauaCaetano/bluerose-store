/* Contas curtas dos guias do vendedor. Nada sai do aparelho. */
(function (root) {
  'use strict';
  function num(s) { s = String(s == null ? '' : s).replace(/[^\d,.]/g, ''); if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); var n = Number(s); return s && isFinite(n) ? n : NaN; }
  function cent(n) { return Math.round((n + (n < 0 ? -1e-9 : 1e-9)) * 100) / 100; }
  function sobra(preco, custos, pct) { return cent(preco - custos - preco * pct / 100); }
  // quantas vendas o Premium precisa fazer para empatar com 100 vendas do Clássico
  function premium(preco, custos, c, p) { var a = sobra(preco, custos, c), b = sobra(preco, custos, p); return { classico: a, premium: b, vendas: a > 0 && b > 0 ? Math.ceil(a * 100 / b - 1e-9) : null }; }
  function meta(alvo, s) { return s > 0 ? { mes: Math.ceil(alvo / s - 1e-9), dia: Math.ceil(alvo / s / 30 - 1e-9) } : null; }
  var API = { num: num, sobra: sobra, premium: premium, meta: meta };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }
  function brl(v) { return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
  function p(t, tag) { var e = document.createElement(tag || 'p'); e.textContent = t; return e; }
  function liga(id, campos, fn) {
    var f = document.getElementById(id); if (!f) return; var r = document.getElementById(id + '-r');
    f.addEventListener('submit', function (ev) {
      ev.preventDefault(); r.textContent = ''; r.hidden = false; var v = {}, ruim = null;
      campos.forEach(function (c) { var e = f.elements[c[0]]; e.removeAttribute('aria-invalid'); v[c[0]] = num(e.value); if (isNaN(v[c[0]]) && c[1] !== undefined && !e.value.trim()) v[c[0]] = c[1]; if (!ruim && (isNaN(v[c[0]]) || (c[1] === undefined && v[c[0]] <= 0))) ruim = e; });
      if (ruim) { ruim.setAttribute('aria-invalid', 'true'); r.appendChild(p('Preencha com um número: ' + ruim.closest('label').firstChild.textContent.trim() + '.')); ruim.focus(); return; }
      fn(v).forEach(function (l, i) { r.appendChild(p(l, i ? 'p' : 'h3')); }); r.scrollIntoView({ block: 'nearest' });
    });
  }
  liga('conta-premium', [['preco'], ['custos'], ['classico'], ['premium']], function (v) {
    var x = premium(v.preco, v.custos, v.classico, v.premium);
    if (x.classico <= 0) return ['No Clássico já dá prejuízo', 'Faltam ' + brl(-x.classico) + ' por venda. Mexa no preço antes de escolher o tipo.'];
    if (x.premium <= 0) return ['Fique no Clássico', 'Nele sobram ' + brl(x.classico) + '. No Premium, a sobra some.'];
    if (v.premium <= v.classico) return ['Confira as comissões', 'A do Premium costuma ser cerca de 5 pontos maior que a do Clássico.'];
    return ['O Premium precisa vender ' + x.vendas + ' para cada 100 do Clássico', 'Sobram ' + brl(x.classico) + ' por venda no Clássico e ' + brl(x.premium) + ' no Premium.', 'Abaixo desse número, o Clássico deixa mais dinheiro.'];
  });
  liga('conta-meta', [['meta'], ['sobra']], function (v) {
    var x = meta(v.meta, v.sobra), l = [x.mes.toLocaleString('pt-BR') + ' vendas por mês', 'São umas ' + x.dia.toLocaleString('pt-BR') + ' por dia, todos os dias.'];
    if (x.mes * 3 > 450) l.push('No CPF, isso passa de 450 pedidos em 90 dias. A Shopee soma R$ 3,00 por item, e a sobra cai para ' + brl(cent(v.sobra - 3)) + '.');
    return l;
  });
})(typeof window !== 'undefined' ? window : globalThis);
