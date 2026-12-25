/* Quem contrata o seguro da carga e quanto cobrar se descontaram do frete. Lei 11.442/2007, arts. 13 e 13-B. Nada sai do aparelho. */
(function (root) {
  'use strict';
  function num(s) { s = String(s == null ? '' : s).replace(/[^\d,.]/g, ''); if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); return s ? Number(s) : NaN; }
  var QUEM = {
    direto: ['Você contrata os três seguros', 'Como o dono da carga contratou você direto, o RCTR-C, o RC-DC e o RC-V são seus. Tenha a apólice no celular durante a viagem.'],
    sub: ['A transportadora contrata', 'Você foi subcontratado. O RCTR-C e o RC-DC são da transportadora, e ela também paga o RC-V da viagem em seu nome. Peça a cópia da apólice antes de carregar.'],
    frota: ['A transportadora contrata os três', 'O caminhão é dela, então o RCTR-C, o RC-DC e o RC-V são dela.'],
    dono: ['Quem transporta contrata', 'A obrigação é da transportadora ou do autônomo que você contratou direto. Peça a apólice antes de carregar. O seguro que você já tem não substitui o dele.']
  };
  function caso(quem, frete, descontou) { var a = quem === 'direto' || quem === 'sub', d = a && descontou > 0; return { titulo: QUEM[quem][0], texto: QUEM[quem][1], multa: d ? Math.round(frete * 200) / 100 : 0, autonomo: a }; }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { caso: caso, num: num }; return; }
  var f = document.getElementById('seg-form'), r = document.getElementById('seg-res'); if (!f || !r) return; var E = f.elements, aut = true;
  function brl(n) { return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
  function p(t, tag) { var e = document.createElement(tag || 'p'); e.textContent = t; r.appendChild(e); return e; }
  function erro(c, t) { r.textContent = ''; p(t); c.setAttribute('aria-invalid', 'true'); c.focus(); }
  function troca() { aut = E.quem.value === 'direto' || E.quem.value === 'sub'; [E.desconto, E.frete].forEach(function (c) { c.parentNode.style.display = aut ? '' : 'none'; }); } E.quem.addEventListener('change', troca); troca();
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.textContent = ''; r.hidden = false; [E.desconto, E.frete].forEach(function (c) { c.removeAttribute('aria-invalid'); });
    var usa = aut && E.desconto.value.trim() !== '', d = usa ? num(E.desconto.value) : 0, v = usa ? num(E.frete.value) : 0;
    if (usa && !(d >= 0)) return erro(E.desconto, 'Escreva só o valor descontado. Exemplo: 120,00'); if (d > 0 && !(v > 0)) return erro(E.frete, 'Escreva o valor do frete combinado. Exemplo: 4.500,00');
    var x = caso(E.quem.value, v, d); p(x.titulo, 'h2'); p(x.texto);
    if (!x.multa) { if (x.autonomo) p('Se descontarem seguro ou taxa administrativa do seu frete, volte aqui. A lei proíbe.'); return; }
    p('Você pode cobrar ' + brl(x.multa), 'h3'); p('Descontar seguro do frete do autônomo é proibido. A indenização é de duas vezes o valor do frete: ' + brl(v) + ' vezes dois.'); p('Mensagem para mandar', 'h3');
    var ta = document.createElement('textarea'), b = document.createElement('button'); ta.readOnly = true; ta.setAttribute('aria-label', 'Mensagem para mandar');
    ta.value = 'Bom dia. No acerto do frete de ' + brl(v) + ' vieram descontados ' + brl(d) + ' de seguro ou taxa. A Lei 11.442/2007, art. 13-B, proíbe esse desconto no frete do autônomo e prevê indenização de duas vezes o valor do frete, que dá ' + brl(x.multa) + '. Peço a devolução do desconto e uma proposta de acerto por escrito até a próxima semana. Tenho o comprovante guardado.';
    r.appendChild(ta); ta.style.height = ta.scrollHeight + 4 + 'px'; b.type = 'button'; b.className = 'btn btn-primary'; b.textContent = 'Copiar a mensagem';
    b.addEventListener('click', function () { function ok() { b.textContent = 'Copiado'; } function sel() { ta.focus(); ta.select(); b.textContent = 'Selecionado: agora copie'; } if (navigator.clipboard) navigator.clipboard.writeText(ta.value).then(ok, sel); else sel(); });
    r.appendChild(b);
  });
})(typeof window !== 'undefined' ? window : globalThis);
