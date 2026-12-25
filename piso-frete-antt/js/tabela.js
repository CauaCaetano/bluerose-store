/* Conta rápida das páginas de tabela por carga: distância x CCD + CC, com os coeficientes que estão na própria página. Nada sai do aparelho. */
(function (root) {
  'use strict';
  function r2(n) { return Math.round((n + 1e-9) * 100) / 100; }
  function numero(s) { s = String(s).replace(/[^\d,.]/g, ''); if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); else if (/\.\d{3}(\.|$)/.test(s)) s = s.replace(/\./g, ''); return s ? Number(s) : NaN; }
  function piso(coef, tab, eixos, km) { var t = coef[tab] && coef[tab][eixos]; return t ? r2(km * t[0] + t[1]) : null; }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { piso: piso, numero: numero }; return; }
  var f = document.getElementById('form-tabela'), r = document.getElementById('res-tabela'); if (!f || !r) return;
  var coef = JSON.parse(f.getAttribute('data-coef')), e = f.elements;
  function brl(n) { return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
  function el(t, x, c) { var n = document.createElement(t); if (x) n.textContent = x; if (c) n.className = c; return n; }
  function faz(ev) {
    if (ev) ev.preventDefault();
    var tb, km = numero(e.km.value), pago = numero(e.pago.value), v, c, a; r.hidden = false; r.textContent = ''; e.km.removeAttribute('aria-invalid');
    if (!(km > 0 && km < 10000)) { e.km.setAttribute('aria-invalid', 'true'); r.appendChild(el('p', 'Escreva a distância em km.')); if (ev) e.km.focus(); return; }
    v = piso(coef, e.dono.value, e.eixos.value, km);
    if (v === null) { r.appendChild(el('p', 'A portaria não traz valor para ' + e.eixos.value + ' eixos quando a carreta é de quem contrata. Escolha outra quantidade de eixos.')); return; }
    c = coef[e.dono.value][e.eixos.value];
    r.appendChild(el('h2', 'Piso: ' + brl(v)));
    r.appendChild(el('p', brl(r2(v / km)) + ' por km. A conta: ' + km.toLocaleString('pt-BR') + ' km × ' + c[0].toLocaleString('pt-BR', { minimumFractionDigits: 4 }) + ' + ' + brl(c[1]) + ' de carga e descarga. Pedágio à parte.'));
    if (pago > 0) {
      if (pago < v) { r.appendChild(el('p', 'Faltam ' + brl(r2(v - pago)) + ' para chegar no piso.')); a = el('a', 'Ver o que posso cobrar', 'btn btn-primary'); a.href = '../guias/multa-pagar-abaixo-piso-frete-antt#piso=' + v.toFixed(2) + '&pago=' + pago.toFixed(2); tb = el('p', '', 'pf-copiar-bloco'); tb.appendChild(a); r.appendChild(tb); }
      else r.appendChild(el('p', 'O frete oferecido está ' + brl(r2(pago - v)) + ' acima do piso.'));
    }
  }
  f.addEventListener('submit', faz);
})(typeof window !== 'undefined' ? window : this);
