(function (root) {
  'use strict';
  function num(s) { s = String(s == null ? '' : s).replace(/[^\d,.]/g, ''); if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); return s ? parseFloat(s) : NaN; }
  function cent(n) { return Math.round((n + 1e-9) * 100) / 100; }
  // Termos da campanha: mês do lançamento e o seguinte são livres; os três depois dependem de 3,5% em anúncio, apurados do dia 20 ao dia 19. Teto de R$ 60 mil.
  function conta(iso, venda, com) {
    var a = +iso.slice(0, 4), m = +iso.slice(5, 7) - 1, d = +iso.slice(8, 10), noMes = new Date(a, m + 1, 0).getDate();
    var parte = (noMes - d + 1) / noMes, saldo = 60000, o = { meses: [], livre: 0, renova: 0, ads: cent(venda * 0.035), parte: parte };
    for (var i = 0; i < 5; i++) {
      var ini = new Date(a, m + i, 1), c = Math.min(saldo, cent(venda * (i ? 1 : parte) * com / 100)); saldo = cent(saldo - c);
      o.meses.push({ ini: ini, isento: c, de: i > 1 ? new Date(a, m + i - 2, 20) : null, ate: i > 1 ? new Date(a, m + i - 1, 19) : null });
      if (i < 2) o.livre = cent(o.livre + c); else o.renova = cent(o.renova + c);
    }
    o.teto = saldo <= 0; o.liquidoRenova = cent(o.renova - 3 * o.ads); return o;
  }
  var API = { conta: conta, num: num };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }
  var f = document.getElementById('amazon-zero'); if (!f) return;
  var r = document.getElementById('amazon-zero-r'), E = f.elements;
  function R(n) { return (n < 0 ? '-' : '') + 'R$\u00a0' + Math.abs(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function p(t, tag, pai) { var e = document.createElement(tag || 'p'); e.textContent = t; (pai || r).appendChild(e); return e; }
  function erro(c, t) { p(t); c.setAttribute('aria-invalid', 'true'); c.focus(); }
  function dia(d) { return ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2); }
  function mes(d) { return d.toLocaleDateString('pt-BR', { month: 'long' }); }
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.textContent = ''; r.hidden = false; [].forEach.call(E, function (c) { c.removeAttribute('aria-invalid'); });
    var q = E.dia.value, v = num(E.venda.value), c = num(E.comissao.value);
    if (!q) return erro(E.dia, 'Escolha o dia em que o primeiro produto vai estar à venda.');
    if (E.uf.value !== 'sp') { p('A comissão zero não vale para você', 'h3'); p('Ela é só para quem tem CNPJ e endereço de coleta no estado de São Paulo. Fora de lá, a mensalidade do plano profissional continua grátis no primeiro ano para vendedor novo.'); return; }
    if (q < '2026-12-01' || q > '2027-01-31') { p('Essa data fica fora da campanha', 'h3'); p('O primeiro produto precisa estar publicado e à venda entre 1º de dezembro de 2026 e 31 de janeiro de 2027.'); return; }
    if (!(v > 0)) return erro(E.venda, 'Escreva quanto espera vender por mês, em reais. Exemplo: 10.000');
    if (!(c >= 10 && c <= 15)) return erro(E.comissao, 'Escreva a comissão da sua categoria, de 10 a 15.');
    var x = conta(q, v, c);
    p('Você deixaria de pagar ' + R(x.livre + x.renova) + ' de comissão', 'h3');
    p('Os dois primeiros meses são livres: ' + R(x.livre) + '. Os três seguintes, ' + R(x.renova) + ', só valem se você gastar com anúncio.');
    var ol = document.createElement('ol'); x.meses.forEach(function (o) { var nm = mes(o.ini); nm = nm.charAt(0).toUpperCase() + nm.slice(1); if (!o.isento) { p(nm + ': o limite de R$\u00a060.000 já acabou.', 'li', ol); return; } p(nm + ': ' + R(o.isento) + ' de isenção. ' + (o.de ? 'Exige ao menos ' + R(x.ads) + ' em anúncio entre ' + dia(o.de) + ' e ' + dia(o.ate) + '.' : 'Sem condição.'), 'li', ol); }); r.appendChild(ol);
    p(x.liquidoRenova > 0 ? 'Nos três meses com anúncio, a isenção menos o gasto mínimo deixa ' + R(x.liquidoRenova) + '. Vale renovar, e a venda que o anúncio trouxer é um ganho a mais.' : 'Nos três meses com anúncio, o gasto mínimo passa da isenção que falta. Pode parar depois do segundo mês.');
    if (x.teto) p('Neste ritmo você bate no limite de R$\u00a060.000 de isenção. Depois dele a comissão volta no pedido seguinte.');
    if (x.parte < 0.5) p('O mês do lançamento conta inteiro, mesmo faltando poucos dias. ' + (q < '2027-01-01' ? 'Se puder esperar até 1º de janeiro, ganha quase um mês de isenção.' : 'Publicar antes aproveita mais.'));
    r.scrollIntoView({ block: 'nearest' });
  });
})(typeof window !== 'undefined' ? window : globalThis);
