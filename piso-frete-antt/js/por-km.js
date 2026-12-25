/* Quanto dá por km e se está acima do piso. Piso = distância x CCD + CC, tabela A (composição do mesmo dono).
   Coeficientes de dados/coeficientes.json. Nada do que a pessoa digita sai do aparelho. */
(function (root) {
  'use strict';
  function r2(n) { return Math.round((n + 1e-9) * 100) / 100; }
  function numero(s) { s = String(s == null ? '' : s).replace(/[^\d,.]/g, ''); if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); return s ? Number(s) : NaN; }
  /* o texto "R$ 7,50" por km e "R$ 4.500" pela viagem usam o mesmo campo: quem escolhe a unidade é a pessoa */
  function conta(dados, carga, eixos, km, valor, porKm) {
    var c = dados.tabelas.A.coeficientes[carga]; if (!c || !c.ccd[eixos]) return null;
    var piso = r2(km * c.ccd[eixos] + c.cc[eixos]), o = { piso: piso, pisoKm: r2(piso / km), ccd: c.ccd[eixos], cc: c.cc[eixos] };
    if (valor > 0) { o.total = r2(porKm ? valor * km : valor); o.valorKm = r2(o.total / km); o.dif = r2(o.total - piso); }
    return o;
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { conta: conta, numero: numero }; return; }
  var f = document.getElementById('km-form'), r = document.getElementById('km-res'); if (!f || !r) return;
  var D, E = f.elements;
  function brl(n) { return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
  function p(t, tag) { var e = document.createElement(tag || 'p'); e.textContent = t; r.appendChild(e); return e; }
  function bt(t, h) { var a = document.createElement('a'); a.className = 'btn btn-primary'; a.href = h; a.textContent = t; r.appendChild(a); }
  function mostra() {
    var km = numero(E.km.value), v = E.valor.value.trim() ? numero(E.valor.value) : 0;
    [E.km, E.valor].forEach(function (c) { c.removeAttribute('aria-invalid'); });
    r.textContent = ''; r.hidden = false;
    if (!(km > 0 && km <= 10000)) { E.km.setAttribute('aria-invalid', 'true'); E.km.focus(); return p('Escreva a distância em km, até 10.000. Exemplo: 600'); }
    if (E.valor.value.trim() && !(v > 0)) { E.valor.setAttribute('aria-invalid', 'true'); E.valor.focus(); return p('Escreva o valor oferecido em reais, ou deixe vazio.'); }
    var x = conta(D, E.carga.value, E.eixos.value, km, v, E.modo.value === 'km');
    if (!x) return p('A ANTT não tem valor para essa carga com esse número de eixos.');
    if (!x.total) p('Cobre a partir de ' + brl(x.pisoKm) + ' por km', 'h2');
    else p(x.dif > 0 ? 'Acima do piso: ' + brl(x.valorKm) + ' por km' : x.dif === 0 ? 'Está no piso: ' + brl(x.valorKm) + ' por km' : 'Faltam ' + brl(-x.dif) + ' para o piso', 'h2');
    if (x.total) p('Ofereceram ' + brl(x.total) + ' pela viagem, ou ' + brl(x.valorKm) + ' por km.' + (x.dif > 0 ? ' São ' + brl(x.dif) + ' acima do mínimo.' : ''));
    p('O piso é ' + brl(x.piso) + ', ou ' + brl(x.pisoKm) + ' por km: ' + km.toLocaleString('pt-BR') + ' km × ' + x.ccd.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 4 }) + ', mais ' + brl(x.cc) + ' de carga e descarga.');
    p('Vale para carga lotação, com caminhão e carreta do mesmo dono. Pedágio e volta vazia ficam fora.');
    if (x.total && x.dif < 0) bt('Ver quanto posso cobrar', 'multa-pagar-abaixo-piso-frete-antt#piso=' + x.piso.toFixed(2) + '&pago=' + x.total.toFixed(2));
    else bt('Fazer o contrato do frete', 'contrato-frete-caminhoneiro-autonomo-o-que-precisa-constar');
    r.scrollIntoView({ block: 'nearest' });
  }
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); if (D) return mostra();
    fetch('../dados/coeficientes.json?v=1', { cache: 'no-cache' }).then(function (q) { if (!q.ok) throw new Error(q.status); return q.json(); })
      .then(function (j) { D = j; mostra(); })
      .catch(function () { r.textContent = ''; r.hidden = false; p('Não consegui carregar a tabela da ANTT. Confira a internet e toque de novo.'); });
  });
})(typeof window !== 'undefined' ? window : globalThis);
