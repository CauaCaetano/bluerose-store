/* A soma protestada passa de 40 salários mínimos na data do pedido (Lei 11.101, art. 94, I)? Nada sai do aparelho. */
(function (root) {
  'use strict';
  var SM = { 2026: 1621, 2027: 1743 };
  function num(s) { s = String(s == null ? '' : s).replace(/[^\d,.]/g, ''); if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); return s ? Number(s) : NaN; }
  function ve(v, ano) { var min = 40 * SM[ano]; return { min: min, passa: v > min, falta: Math.max(0, Math.round((min - v) * 100) / 100) }; }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { ve: ve, num: num }; return; }
  var f = document.getElementById('pedido-form'), r = document.getElementById('pedido-res'); if (!f || !r) return;
  var E = f.elements, hoje = new Date().getFullYear(); if (SM[hoje]) E.ano.value = String(hoje);
  function R(n) { return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
  function el(tag, t) { var e = document.createElement(tag); e.textContent = t; r.appendChild(e); return e; }
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.textContent = ''; r.hidden = false; E.valor.removeAttribute('aria-invalid');
    var v = num(E.valor.value), p = E.protesto.value === 'sim', x;
    if (!(v > 0)) { el('p', 'Escreva quanto o cliente deve. Exemplo: 45.000'); E.valor.setAttribute('aria-invalid', 'true'); return E.valor.focus(); }
    x = ve(v, E.ano.value);
    el('h2', !x.passa ? 'O valor ainda não chega' : p ? 'O valor passa do mínimo' : 'O valor passa, mas falta o protesto');
    el('p', 'Em ' + E.ano.value + ', a soma protestada precisa passar de ' + R(x.min) + ', que são 40 salários mínimos.');
    if (!x.passa) el('p', (x.falta ? 'Faltam ' + R(x.falta) + '. ' : '') + 'Você pode se juntar a outros credores do mesmo cliente para completar, ou cobrar por execução, que não tem valor mínimo.');
    else if (!p) el('p', 'Leve as duplicatas ou os cheques ao cartório e peça o protesto para fim falimentar. Só os títulos protestados entram na soma.');
    else el('p', 'Separe os títulos e os instrumentos de protesto e fale com o seu advogado. O cliente pode depositar o valor em 10 dias e evitar a falência.');
    el('p', 'Antes, veja se ele já não está em recuperação ou falência: isso muda o que você pode cobrar.');
    var a = document.createElement('a'), q = document.createElement('p'); a.className = 'btn btn-primary'; a.textContent = 'Procurar a empresa'; a.href = '/radar-recuperacao-judicial/guias/como-saber-se-empresa-esta-em-recuperacao-judicial-ou-falencia#busca-form'; q.appendChild(a); r.appendChild(q);
  });
})(typeof window !== 'undefined' ? window : globalThis);
