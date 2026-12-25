/* Quanto do sinal devolver quando alguém desiste do serviço. CDC art. 49 (7 dias) e Código Civil arts. 418 a 420. Nada sai do aparelho. */
(function (root) {
  'use strict';
  function cent(n) { return Math.round((n + 1e-9) * 100) / 100; }
  function num(s) { s = String(s == null ? '' : s).replace(/[^\d,.]/g, ''); if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); return s ? Number(s) : NaN; }
  function dia(iso) { var p = String(iso || '').split('-'); return p.length === 3 ? new Date(+p[0], p[1] - 1, +p[2]) : null; }
  function conta(o) {
    var d = Math.round((o.saiu - o.fechou) / 864e5);
    if (o.quem === 'eu') return { caso: 'eu', dias: d, devolve: o.sinal, dobro: cent(o.sinal * 2) };
    if (o.cliente === 'pessoa' && o.onde === 'fora' && d <= 7) return { caso: 'sete', dias: d, devolve: o.sinal, fica: 0 };
    var fica = Math.min(o.sinal, o.gasto);
    return { caso: o.gasto > o.sinal ? 'falta' : 'normal', dias: d, fica: cent(fica), devolve: cent(o.sinal - fica), falta: cent(Math.max(0, o.gasto - o.sinal)) };
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { conta: conta, num: num, dia: dia }; return; }
  var f = document.getElementById('sin-form'), r = document.getElementById('sin-res'); if (!f || !r) return; var E = f.elements;
  function R(n) { return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
  function br(d) { return d.toLocaleDateString('pt-BR'); }
  function el(tag, t) { var e = document.createElement(tag); e.textContent = t; r.appendChild(e); return e; }
  function erro(c, t) { el('p', t); c.setAttribute('aria-invalid', 'true'); c.focus(); }
  function troca() { document.getElementById('sin-gasto').hidden = E.quem.value === 'eu'; } E.quem.addEventListener('change', troca); troca();
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.textContent = ''; r.hidden = false; [].forEach.call(E, function (c) { c.removeAttribute('aria-invalid'); });
    var o = { quem: E.quem.value, cliente: E.cliente.value, onde: E.onde.value, fechou: dia(E.fechou.value), saiu: dia(E.saiu.value), sinal: num(E.sinal.value), gasto: E.gasto.value.trim() ? num(E.gasto.value) : 0 }, n = E.nome.value.trim(), s = E.servico.value.trim();
    if (!o.fechou || isNaN(o.fechou)) return erro(E.fechou, 'Escolha o dia em que o orçamento foi aprovado.');
    if (!o.saiu || isNaN(o.saiu) || o.saiu < o.fechou) return erro(E.saiu, 'Escolha o dia da desistência. Ele vem depois da aprovação.');
    if (!(o.sinal > 0)) return erro(E.sinal, 'Escreva quanto recebeu de sinal. Exemplo: 1.500,00');
    if (!(o.gasto >= 0)) return erro(E.gasto, 'Escreva só o valor. Exemplo: 900,00');
    var x = conta(o), msg;
    if (x.caso === 'eu') {
      el('h2', 'Devolva pelo menos ' + R(x.devolve));
      el('p', 'Se o combinado foi sinal, o cliente pode exigir ' + R(x.dobro) + ', que é o sinal mais o mesmo valor, com correção. Tente um acordo por escrito.');
      msg = 'não vou conseguir fazer o serviço' + (s ? ' (' + s + ')' : '') + ' aprovado em ' + br(o.fechou) + '. Vou devolver o sinal de ' + R(o.sinal) + '. Me passe a sua chave Pix e me diga se fica resolvido assim.';
    } else if (x.caso === 'sete') {
      el('h2', 'Devolva o sinal inteiro: ' + R(x.devolve));
      el('p', 'Ele desistiu dentro dos 7 dias e o negócio foi fechado fora da sua empresa. Nesse caso a lei manda devolver tudo, na hora, mesmo com material comprado.');
      msg = 'recebi a sua desistência do serviço' + (s ? ' (' + s + ')' : '') + ' em ' + br(o.saiu) + '. O sinal de ' + R(o.sinal) + ' será devolvido inteiro. Me passe a sua chave Pix para eu fazer a devolução.';
    } else {
      el('h2', x.devolve ? 'Devolva ' + R(x.devolve) + (x.fica ? ' e fique com ' + R(x.fica) : '') : 'O sinal cobre o que você gastou');
      if (x.caso === 'falta') el('p', 'Você gastou ' + R(x.falta) + ' a mais que o sinal. Dá para pedir essa diferença, se tiver nota para mostrar.');
      else if (!x.fica) el('p', 'Sem gasto para mostrar, o mais seguro é devolver tudo. A lei permite ficar com o sinal, mas um juiz pode mandar devolver a parte que passa do prejuízo.');
      else if (x.devolve) el('p', 'É a conta mais segura: você fica só com o que consegue provar. A lei permite ficar com o sinal, mas um juiz pode mandar devolver a parte que passa do prejuízo.');
      else el('p', 'Guarde as notas do material para mostrar, se ele reclamar.');
      if (o.cliente === 'pessoa' && o.onde === 'fora') el('p', 'Já se passaram ' + x.dias + ' dias da aprovação. O cliente ainda pode alegar que os 7 dias contam da entrega. Por isso, prefira um acordo por escrito.');
      msg = 'recebi a sua desistência do serviço' + (s ? ' (' + s + ')' : '') + ' em ' + br(o.saiu) + '. Você pagou ' + R(o.sinal) + ' de sinal. ' + (o.gasto ? 'Já gastei ' + R(o.gasto) + ' com material e trabalho para o seu pedido, e envio as notas junto. ' : '') + (x.devolve ? 'A devolução fica em ' + R(x.devolve) + '. Me passe a sua chave Pix e confirme se está de acordo.' : 'Por isso, não sobra valor para devolver. Me confirme se está de acordo.');
    }
    el('h3', 'Mensagem para mandar');
    var ta = document.createElement('textarea'), b = document.createElement('button'), w = document.createElement('p'); ta.readOnly = true; ta.setAttribute('aria-label', 'Mensagem para mandar');
    ta.value = n ? 'Olá, ' + n + '. ' + msg.charAt(0).toUpperCase() + msg.slice(1) : 'Olá, ' + msg; r.appendChild(ta); ta.style.height = ta.scrollHeight + 4 + 'px';
    b.type = 'button'; b.className = 'btn btn-primary'; b.textContent = 'Copiar a mensagem';
    b.addEventListener('click', function () { function ok() { b.textContent = 'Copiado'; } function sel() { ta.focus(); ta.select(); b.textContent = 'Selecionado: agora copie'; } if (navigator.clipboard) navigator.clipboard.writeText(ta.value).then(ok, sel); else sel(); });
    w.appendChild(b); r.appendChild(w);
  });
})(typeof window !== 'undefined' ? window : globalThis);
