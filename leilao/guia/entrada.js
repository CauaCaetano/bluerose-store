/* Quanto dinheiro ter antes do lance num imóvel da Caixa. Nada do que a pessoa digita sai do aparelho. */
(function (root) {
  'use strict';
  function cent(n) { return Math.round((n + 1e-9) * 100) / 100; }
  function num(s) { s = String(s == null ? '' : s).replace(/[^\d,.]/g, ''); if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); return s ? Number(s) : NaN; }
  function conta(v, entrada, itbi, leiloeiro, cartorio, dividas) {
    var o = [['Entrada de ' + String(entrada).replace('.', ',') + '%', cent(v * entrada / 100)], ['ITBI de ' + String(itbi).replace('.', ',') + '%', cent(v * itbi / 100)]];
    if (leiloeiro) o.push(['Comissão de 5% do leiloeiro', cent(v * 0.05)]);
    if (cartorio) o.push(['Registro e certidões', cartorio]); if (dividas) o.push(['Condomínio e IPTU atrasados', dividas]);
    return { l: o, total: cent(o.reduce(function (s, x) { return s + x[1]; }, 0)) };
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { conta: conta, num: num }; return; }
  var f = document.getElementById('entrada-form'), r = document.getElementById('entrada-res'); if (!f || !r) return; var E = f.elements;
  function R(n) { return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
  function el(tag, t, pai) { var e = document.createElement(tag); e.textContent = t; (pai || r).appendChild(e); return e; }
  function op(c) { return c.value.trim() ? num(c.value) : 0; }
  function erro(c, t) { el('p', t); c.setAttribute('aria-invalid', 'true'); c.focus(); }
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.textContent = ''; r.hidden = false; [].forEach.call(E, function (c) { c.removeAttribute('aria-invalid'); });
    var v = num(E.valor.value), en = num(E.entrada.value), it = num(E.itbi.value), ca = op(E.cartorio), di = op(E.dividas);
    if (!(v >= 1000)) return erro(E.valor, 'Escreva o valor do lance. Exemplo: 150.000');
    if (!(en >= 5 && en <= 100)) return erro(E.entrada, 'Escreva a entrada, de 5 a 100. À vista, use 100.');
    if (!(it >= 0 && it <= 10)) return erro(E.itbi, 'Escreva o ITBI da cidade, de 0 a 10. Em São Paulo capital é 3.');
    if (!(ca >= 0)) return erro(E.cartorio, 'Escreva o valor do cartório ou deixe vazio.');
    if (!(di >= 0)) return erro(E.dividas, 'Escreva o valor das dívidas ou deixe vazio.');
    var x = conta(v, en, it, E.modo.value === 'leilao', ca, di), u = document.createElement('ul');
    el('h3', 'Tenha ' + R(x.total) + ' antes do lance'); x.l.forEach(function (i) { el('li', i[0] + ': ' + R(i[1]), u); }); r.appendChild(u);
    if (!ca) el('p', 'Falta o cartório. Peça o valor do registro no cartório da cidade do imóvel.');
    if (!di) el('p', 'Falta conferir as dívidas de condomínio e IPTU. Conforme a modalidade, elas ficam com quem compra.');
    el('p', 'Reforma e desocupação não entram nesta conta.');
    r.scrollIntoView({ block: 'nearest' });
  });
})(typeof window !== 'undefined' ? window : globalThis);
