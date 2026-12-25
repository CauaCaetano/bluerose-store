/* Efeito do diesel no piso: sensibilidade tirada das duas tabelas oficiais (julho, diesel 6,97; setembro, 7,33). Nada sai do aparelho. */
(function (root) {
  'use strict';
  var REF = 7.33;
  function r2(n) { return Math.round((n + (n < 0 ? -1e-9 : 1e-9)) * 100) / 100; }
  function numero(s) { s = String(s).replace(/[^\d,.]/g, ''); if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}\.\d{3}$/.test(s)) s = s.replace('.', ''); return s ? Number(s) : NaN; }
  /* c = [ccd vigente, cc, litros por km implícitos] */
  function conta(c, diesel, km) { var hoje = r2(c[0] * km + c[1]), novo = r2((c[0] + (diesel - REF) * c[2]) * km + c[1]); return { hoje: hoje, novo: novo, dif: r2(novo - hoje), gatilho: Math.abs(diesel - REF) / REF >= 0.05 - 1e-9 }; }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { conta: conta, numero: numero }; return; }
  var f = document.getElementById('form-reajuste'), r = document.getElementById('res-reajuste'); if (!f || !r) return;
  var D = JSON.parse(f.getAttribute('data-coef')), e = f.elements;
  function brl(n) { return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
  function el(t, x) { var n = document.createElement(t); n.textContent = x; return n; }
  function eixos() { var v = e.eixos.value; e.eixos.textContent = ''; Object.keys(D[e.carga.value]).forEach(function (k) { var o = el('option', k); if (k === v) o.selected = true; e.eixos.appendChild(o); }); if (!D[e.carga.value][v]) e.eixos.value = '6'; }
  e.carga.addEventListener('change', eixos);
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.hidden = false; r.textContent = '';
    var km = numero(e.km.value), d = numero(e.diesel.value), c, x;
    e.km.removeAttribute('aria-invalid'); e.diesel.removeAttribute('aria-invalid');
    if (!(d >= 3 && d <= 15)) { e.diesel.setAttribute('aria-invalid', 'true'); r.appendChild(el('p', 'Escreva o preço do litro, como 7,05.')); e.diesel.focus(); return; }
    if (!(km > 0 && km < 10000)) { e.km.setAttribute('aria-invalid', 'true'); r.appendChild(el('p', 'Escreva a distância em km.')); e.km.focus(); return; }
    c = D[e.carga.value][e.eixos.value]; x = conta(c, d, km);
    r.appendChild(el('h2', x.dif === 0 ? 'O piso não muda com esse diesel' : 'O piso ' + (x.dif > 0 ? 'sobe ' : 'cai ') + brl(Math.abs(x.dif))));
    r.appendChild(el('p', 'Hoje: ' + brl(x.hoje) + '. Com o diesel a ' + brl(d) + ': ' + brl(x.novo) + '.'));
    r.appendChild(el('p', x.gatilho ? 'Se essa for a média nacional da ANP, a variação passa de 5% e a ANTT tem 3 dias úteis para publicar tabela nova.' : 'Essa variação não chega a 5%. O valor só entra na tabela em janeiro.'));
    r.appendChild(el('p', 'É só o efeito do diesel. A inflação dos outros custos também entra em janeiro.'));
  });
})(typeof window !== 'undefined' ? window : this);
