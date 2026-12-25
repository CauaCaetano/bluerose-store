/* Carro pronto (ou com orçamento recusado) que o cliente não busca: dias parados, diária devida e o aviso por escrito. Nada sai do aparelho. */
(function (root) {
  'use strict';
  function cent(n) { return Math.round((n + 1e-9) * 100) / 100; }
  function num(s) { s = String(s == null ? '' : s).replace(/[^\d,.]/g, ''); if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); return s ? Number(s) : NaN; }
  function dia(iso) { var p = String(iso || '').split('-'); return p.length === 3 ? new Date(+p[0], p[1] - 1, +p[2]) : null; }
  function mais(d, n) { var x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }
  function entre(a, b) { return Math.round((b - a) / 864e5); }
  // como: 'os' (diária na ordem de serviço), 'aviso' (valor avisado por escrito depois, no dia ciencia) ou 'nao'
  function conta(pronto, hoje, prazo, como, diaria, servico, ciencia) {
    var fim = mais(pronto, prazo), inicio = como === 'aviso' && ciencia > fim ? ciencia : fim;
    var cobra = como === 'nao' ? 0 : Math.max(0, entre(inicio, hoje)), total = cent(cobra * diaria);
    return { parado: entre(pronto, hoje), passou: Math.max(0, entre(fim, hoje)), fim: fim, dias: cobra, diarias: total, total: cent(servico + total) };
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { conta: conta, num: num, dia: dia }; return; }
  var f = document.getElementById('car-form'), r = document.getElementById('car-res'); if (!f || !r) return; var E = f.elements;
  function R(n) { return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
  function br(d) { return d.toLocaleDateString('pt-BR'); }
  function pl(n) { return n + (n === 1 ? ' dia' : ' dias'); }
  function el(tag, t) { var e = document.createElement(tag); e.textContent = t; r.appendChild(e); return e; }
  function erro(c, t) { el('p', t); c.setAttribute('aria-invalid', 'true'); c.focus(); }
  function troca() { document.getElementById('car-ciencia').hidden = E.como.value !== 'aviso'; } E.como.addEventListener('change', troca); troca();
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.textContent = ''; r.hidden = false; [].forEach.call(E, function (c) { c.removeAttribute('aria-invalid'); });
    var h = new Date(); h.setHours(0, 0, 0, 0);
    var a = dia(E.pronto.value), p = num(E.prazo.value), s = E.servico.value.trim() ? num(E.servico.value) : 0, d = num(E.diaria.value), como = E.como.value, q = como === 'aviso' ? dia(E.ciencia.value) : null, c = E.carro.value.trim(), n = E.cliente.value.trim(), feito = E.caso.value === 'pronto';
    if (!a || isNaN(a) || a > h) return erro(E.pronto, 'Escolha o dia em que você avisou que o carro podia ser retirado.');
    if (!(p >= 1 && p <= 90)) return erro(E.prazo, 'Escreva o prazo para retirar, de 1 a 90 dias.');
    if (!(s >= 0)) return erro(E.servico, 'Escreva só o valor. Exemplo: 1.250,00');
    if (!(d > 0)) return erro(E.diaria, 'Escreva a diária do pátio. Exemplo: 30,00');
    if (como === 'aviso' && (!q || isNaN(q) || q > h)) return erro(E.ciencia, 'Escolha o dia em que você avisou o valor da diária por escrito.');
    var x = conta(a, h, p, como, d, s, q), nova = mais(h, 5), qual = c ? ' (' + c + ')' : '';
    el('h2', x.passou ? 'Prazo vencido há ' + pl(x.passou) : 'Ainda está no prazo, até ' + br(x.fim));
    if (x.dias) el('p', 'São ' + pl(x.dias) + ' de diária, ' + R(x.diarias) + (s ? '. Com o serviço, ' + R(x.total) + '.' : '.'));
    else if (como === 'nao' && x.passou) el('p', 'Ainda não cobre diária. O cliente precisa saber o valor antes, e a mensagem abaixo faz esse aviso.');
    else el('p', 'Ainda não há diária para cobrar.');
    if (como === 'aviso' && x.dias) el('p', 'Guarde a prova de que ele recebeu o aviso com o valor.');
    if (s) el('p', 'Se ele vier buscar sem pagar, entregue o carro e cobre a dívida depois.');
    el('h3', 'Mensagem para mandar');
    var ta = document.createElement('textarea'), b = document.createElement('button'), w = document.createElement('p'); ta.readOnly = true; ta.setAttribute('aria-label', 'Mensagem para mandar');
    ta.value = (n ? 'Olá, ' + n + '. ' : 'Olá. ') + 'Seu veículo' + qual + (feito ? ' está pronto' : ' está liberado para retirada, sem o conserto,') + ' desde ' + br(a) + (s ? '. O valor em aberto é ' + R(s) : '') + '. ' + (x.passou ? 'O prazo para retirar terminou em ' + br(x.fim) + '. ' : 'O prazo para retirar vai até ' + br(x.fim) + '. ')
      + (x.dias ? 'Conforme ' + (como === 'os' ? 'a ordem de serviço' : 'o aviso enviado em ' + br(q)) + ', a diária do pátio é ' + R(d) + '. Até hoje são ' + pl(x.dias) + ', ' + R(x.diarias) + (s ? ', e o total é ' + R(x.total) : '') + '. A diária segue contando até a retirada. '
        : como === 'nao' ? 'Depois de ' + br(x.passou ? nova : x.fim) + ', será cobrada a diária de ' + R(d) + ' pela vaga ocupada no pátio. ' : 'Depois dessa data, vale a diária de ' + R(d) + '. ')
      + 'Por favor, responda confirmando que recebeu e o dia em que vem buscar.';
    r.appendChild(ta); ta.style.height = ta.scrollHeight + 4 + 'px';
    b.type = 'button'; b.className = 'btn btn-primary'; b.textContent = 'Copiar a mensagem';
    b.addEventListener('click', function () { function ok() { b.textContent = 'Copiado'; } function sel() { ta.focus(); ta.select(); b.textContent = 'Selecionado: agora copie'; } if (navigator.clipboard) navigator.clipboard.writeText(ta.value).then(ok, sel); else sel(); });
    w.appendChild(b); r.appendChild(w);
  });
})(typeof window !== 'undefined' ? window : globalThis);
