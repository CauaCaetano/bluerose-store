/* Aparelho consertado que o cliente não buscou: dias parados, guarda (só se combinada por escrito, com teto no valor do serviço) e mensagem. Nada sai do aparelho. */
(function (root) {
  'use strict';
  function cent(n) { return Math.round((n + 1e-9) * 100) / 100; }
  function num(s) { s = String(s == null ? '' : s).replace(/[^\d,.]/g, ''); if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); return s ? Number(s) : NaN; }
  function dia(iso) { var p = String(iso || '').split('-'); return p.length === 3 ? new Date(+p[0], p[1] - 1, +p[2]) : null; }
  function conta(avisou, hoje, prazo, combinado, taxa, servico) {
    var d = Math.round((hoje - avisou) / 864e5), passou = Math.max(0, d - prazo), fim = new Date(avisou.getTime()); fim.setDate(fim.getDate() + prazo);
    var bruto = combinado ? cent(passou * taxa) : 0, guarda = Math.min(bruto, servico);
    return { dias: d, passou: passou, fim: fim, guarda: guarda, teto: bruto > servico, total: cent(servico + guarda) };
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { conta: conta, num: num, dia: dia }; return; }
  var f = document.getElementById('ret-form'), r = document.getElementById('ret-res'); if (!f || !r) return; var E = f.elements;
  function R(n) { return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
  function br(d) { return d.toLocaleDateString('pt-BR'); }
  function el(tag, t) { var e = document.createElement(tag); e.textContent = t; r.appendChild(e); return e; }
  function erro(c, t) { el('p', t); c.setAttribute('aria-invalid', 'true'); c.focus(); }
  function troca() { document.getElementById('ret-taxa').hidden = E.combinado.value !== 'sim'; } E.combinado.addEventListener('change', troca); troca();
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.textContent = ''; r.hidden = false; [].forEach.call(E, function (c) { c.removeAttribute('aria-invalid'); });
    var a = dia(E.aviso.value), h = new Date(), p = num(E.prazo.value), s = num(E.servico.value), c = E.combinado.value === 'sim', t = c ? num(E.taxa.value) : 0, o = E.aparelho.value.trim(), n = E.cliente.value.trim();
    h.setHours(0, 0, 0, 0);
    if (!a || isNaN(a) || a > h) return erro(E.aviso, 'Escolha o dia em que você avisou que ficou pronto.');
    if (!(p >= 1 && p <= 365)) return erro(E.prazo, 'Escreva o prazo para retirar, em dias. O mais usado é 30.');
    if (!(s >= 0)) return erro(E.servico, 'Escreva o valor do serviço. Exemplo: 180,00');
    if (c && !(t > 0)) return erro(E.taxa, 'Escreva quanto combinou por dia. Exemplo: 1,00');
    var x = conta(a, h, p, c, t, s), novo = new Date(h.getTime()); novo.setDate(novo.getDate() + 10);
    el('h2', x.passou ? 'O prazo venceu há ' + x.passou + (x.passou === 1 ? ' dia' : ' dias') : 'Ainda está no prazo, até ' + br(x.fim));
    el('p', 'Você avisou há ' + x.dias + (x.dias === 1 ? ' dia. ' : ' dias. ') + (x.guarda ? 'O cliente deve ' + R(x.total) + ': ' + R(s) + ' do serviço e ' + R(x.guarda) + ' de guarda.' : 'O cliente deve ' + R(s) + ' do serviço.'));
    if (x.teto) el('p', 'Parei a guarda no valor do serviço. Cobrar mais que isso costuma ser visto como abusivo.');
    if (!c && x.passou) el('p', 'Sem a guarda escrita na ordem de serviço, não cobre por ela. A frase para pôr nas próximas está logo abaixo.');
    el('p', 'Não venda nem fique com o aparelho, mesmo que ele demore.'); el('h3', 'Mensagem para mandar');
    var ta = document.createElement('textarea'), b = document.createElement('button'), q = document.createElement('p'); ta.readOnly = true; ta.setAttribute('aria-label', 'Mensagem para mandar');
    ta.value = (n ? 'Olá, ' + n + '. ' : 'Olá. ') + 'O conserto ' + (o ? '(' + o + ') ' : '') + 'está pronto desde ' + br(a) + (s ? ', no valor de ' + R(s) : '') + '. ' + (x.passou ? 'O prazo para retirar terminou em ' + br(x.fim) + '. ' : 'O prazo para retirar vai até ' + br(x.fim) + '. ') + (x.guarda ? 'Conforme a ordem de serviço que você assinou, a guarda está em ' + R(x.guarda) + ', e o total é ' + R(x.total) + '. ' : '') + (x.passou ? 'Peço que retire até ' + br(novo) + '. Se precisar de mais prazo ou quiser que outra pessoa busque, me responda por aqui.' : 'Qual dia fica bom para você?');
    r.appendChild(ta); ta.style.height = ta.scrollHeight + 4 + 'px';
    b.type = 'button'; b.className = 'btn btn-primary'; b.textContent = 'Copiar a mensagem';
    b.addEventListener('click', function () { function ok() { b.textContent = 'Copiado'; } function sel() { ta.focus(); ta.select(); b.textContent = 'Selecionado: agora copie'; } if (navigator.clipboard) navigator.clipboard.writeText(ta.value).then(ok, sel); else sel(); });
    q.appendChild(b); r.appendChild(q);
  });
})(typeof window !== 'undefined' ? window : globalThis);
