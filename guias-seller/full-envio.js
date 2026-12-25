(function (root) {
  'use strict';
  function num(s) { s = String(s == null ? '' : s).replace(/[^\d,.]/g, ''); if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); return s ? parseFloat(s) : NaN; }
  // Regra da Central de Vendedores: nada enviado = R$ 5 por unidade; diferença até 5% não paga; acima disso, R$ 3 por unidade, ou R$ 9 se a diferença for de 100% ou mais.
  function custo(declarada, recebida, abono) {
    var d = Math.abs(recebida - declarada), p = d / declarada;
    if (recebida === 0) return { tipo: 'falta', dif: declarada, un: 5, total: abono ? 0 : declarada * 5, abono: !!abono };
    if (p <= 0.05 + 1e-9) return { tipo: 'folga', dif: d, un: 0, total: 0 };
    var un = p >= 1 ? 9 : 3; return { tipo: recebida > declarada ? 'mais' : 'menos', dif: d, un: un, total: d * un };
  }
  var API = { custo: custo, num: num };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }
  var f = document.getElementById('full-envio'); if (!f) return;
  var r = document.getElementById('full-envio-r'), E = f.elements;
  function R(n) { return 'R$\u00a0' + n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function p(t, tag) { var e = document.createElement(tag || 'p'); e.textContent = t; r.appendChild(e); return e; }
  function erro(c, t) { p(t); c.setAttribute('aria-invalid', 'true'); c.focus(); }
  function u(n) { return n + (n === 1 ? ' unidade' : ' unidades'); }
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.textContent = ''; r.hidden = false; [].forEach.call(E, function (c) { c.removeAttribute('aria-invalid'); });
    var d = num(E.declarada.value), c = num(E.recebida.value), q = E.cobrado.value.trim() ? num(E.cobrado.value) : null;
    if (!(d >= 1 && d % 1 === 0)) return erro(E.declarada, 'Escreva quantas unidades declarou no envio. Exemplo: 100');
    if (!(c >= 0 && c % 1 === 0)) return erro(E.recebida, 'Escreva quantas unidades foram entregues. Se não foi nenhuma, ponha 0.');
    if (q !== null && !(q >= 0)) return erro(E.cobrado, 'Escreva o valor cobrado na fatura, ou deixe vazio.');
    var x = custo(d, c, E.abono.value === 's');
    p(x.total ? 'O custo é de ' + R(x.total) : 'Não deveria ter cobrança', 'h3');
    if (x.tipo === 'folga') p(x.dif ? 'A diferença foi de ' + u(x.dif) + '. Até 5% do que você declarou, o Mercado Livre recebe sem custo.' : 'Você entregou o que declarou.');
    else if (x.tipo === 'falta') p(x.abono ? 'O envio não aconteceu, mas uma falha dessas é perdoada a cada trimestre.' : 'O envio não aconteceu: são R$ 5 por unidade declarada. Uma falha dessas é perdoada a cada trimestre, e você marcou que já usou.');
    else p('A diferença foi de ' + u(x.dif) + (x.tipo === 'mais' ? ' a mais' : ' a menos') + ', a ' + R(x.un) + ' cada. ' + (x.un === 9 ? 'O valor é o maior porque a diferença chegou a 100% do que foi declarado.' : 'Passou dos 5% de folga, então toda a diferença paga.'));
    if (q !== null) {
      var s = Math.round((q - x.total) * 100) / 100;
      if (s > 0.01) {
        p('Cobraram ' + R(s) + ' a mais. Junte a foto das caixas, a nota da remessa e o comprovante de entrega.');
        var a = document.createElement('textarea'), b = document.createElement('button'), w = document.createElement('p'); a.readOnly = true; a.rows = 7; a.setAttribute('aria-label', 'Texto para contestar');
        a.value = ('Olá. No envio ao Full [número], de [data], declarei ' + u(d) + ' e ' + (c ? 'entreguei ' + u(c) : 'o envio não aconteceu') + '. Pela regra de inconformidade, o custo seria ' + (x.total ? R(x.total) : 'zero') + (x.tipo === 'folga' ? ', porque a diferença está dentro dos 5%' : '') + '. A fatura trouxe ' + R(q) + '. Seguem as fotos das caixas e a nota da remessa. Peço a revisão da contagem e a devolução de ' + R(s) + '.').replace(/\u00a0/g, ' ');
        r.appendChild(a); b.type = 'button'; b.className = 'btn btn-primary'; b.textContent = 'Copiar o texto'; w.appendChild(b); r.appendChild(w);
        b.addEventListener('click', function () { function mao() { a.focus(); a.select(); b.textContent = 'Selecionado: agora copie'; } if (navigator.clipboard) navigator.clipboard.writeText(a.value).then(function () { b.textContent = 'Copiado'; }, mao); else mao(); });
      } else p(s < -0.01 ? 'A fatura veio menor que a conta. Não há o que contestar.' : 'O valor da fatura bate com a regra.');
    }
    r.scrollIntoView({ block: 'nearest' });
  });
})(typeof window !== 'undefined' ? window : globalThis);
