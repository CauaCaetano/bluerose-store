/* Quanto vale hoje a proposta do plano de recuperação: desconto, carência, parcelas, correção e a taxa de quem espera. Nada sai do aparelho. */
(function (root) {
  'use strict';
  function cent(n) { return Math.round((n + 1e-9) * 100) / 100; }
  function num(s) { s = String(s == null ? '' : s).replace(/[^\d,.]/g, ''); if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); return s ? Number(s) : NaN; }
  function plano(valor, desagio, carencia, parcelas, passo, correcao, taxa) {
    var base = valor * (1 - desagio / 100), p = base / parcelas, soma = 0, hoje = 0, k, t, v;
    for (k = 1; k <= parcelas; k++) { t = (carencia + k * passo) / 12; v = p * Math.pow(1 + correcao / 100, t); soma += v; hoje += v / Math.pow(1 + taxa / 100, t); }
    return { base: cent(base), parcela: cent(p), soma: cent(soma), hoje: cent(hoje), pct: Math.round(hoje / valor * 1000) / 10, primeira: carencia + passo, fim: carencia + parcelas * passo };
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { plano: plano, num: num }; return; }
  var f = document.getElementById('pla-form'), r = document.getElementById('pla-res'); if (!f || !r) return; var E = f.elements;
  function R(n) { return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
  function tempo(m) { if (m < 24) return m + (m === 1 ? ' mês' : ' meses'); var a = Math.floor(m / 12), x = m % 12; return a + ' anos' + (x ? ' e ' + x + (x === 1 ? ' mês' : ' meses') : ''); }
  function el(tag, t) { var e = document.createElement(tag); e.textContent = t; r.appendChild(e); return e; }
  function erro(c, t) { el('p', t); c.setAttribute('aria-invalid', 'true'); c.focus(); }
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.textContent = ''; r.hidden = false; [].forEach.call(E, function (c) { c.removeAttribute('aria-invalid'); });
    function v(n) { return E[n].value.trim() ? num(E[n].value) : 0; }
    var a = num(E.valor.value), d = v('desagio'), c = v('carencia'), n = num(E.parcelas.value), i = v('correcao'), t = num(E.taxa.value);
    if (!(a > 0)) return erro(E.valor, 'Escreva quanto a empresa deve para você. Exemplo: 50.000,00');
    if (!(d >= 0 && d < 100)) return erro(E.desagio, 'Escreva o desconto do plano, de 0 a 99.');
    if (!(c >= 0 && c <= 360 && c % 1 === 0)) return erro(E.carencia, 'Escreva a carência em meses. Dois anos são 24.');
    if (!(n >= 1 && n <= 480 && n % 1 === 0)) return erro(E.parcelas, 'Escreva o número de parcelas. Exemplo: 60');
    if (!(i >= 0 && i <= 40)) return erro(E.correcao, 'Escreva a correção por ano, em %, ou deixe vazio.');
    if (!E.taxa.value.trim() || !(t >= 0 && t <= 100)) return erro(E.taxa, 'Escreva quanto o dinheiro custa ou rende para você por ano. Exemplo: 15');
    var x = plano(a, d, c, n, Number(E.passo.value), i, t);
    el('h2', 'Vale ' + R(x.hoje) + ' hoje');
    el('p', 'De cada R$ 100 que a empresa deve, a proposta paga o equivalente a R$ ' + x.pct.toLocaleString('pt-BR', { minimumFractionDigits: 2 }) + ' em dinheiro de hoje.');
    el('p', (d ? 'O desconto tira ' + R(cent(a - x.base)) + '. Sobram ' : 'Sem desconto, são ') + R(x.base) + (n === 1 ? ', numa parcela só, daqui a ' + tempo(x.primeira) + '.' : ', em ' + n + ' parcelas de ' + R(x.parcela) + (i ? ' antes da correção' : '') + '. A primeira vem em ' + tempo(x.primeira) + ' e a última em ' + tempo(x.fim) + '.'));
    if (i) el('p', 'Com a correção, a soma das parcelas chega a ' + R(x.soma) + '.');
    el('p', 'Ofereceram comprar o seu crédito à vista? Compare com ' + R(x.hoje) + '. A conta supõe que a empresa pague tudo em dia, e esse risco ainda precisa ser descontado.');
  });
})(typeof window !== 'undefined' ? window : globalThis);
