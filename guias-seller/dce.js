(function (root) {
  'use strict';
  var DIA = 86400000, VIRA = Date.UTC(2027, 0, 27);
  function data(s) { var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s || ''); if (!m) return null; var t = Date.UTC(+m[1], m[2] - 1, +m[3]), d = new Date(t); return d.getUTCDate() === +m[3] && d.getUTCMonth() === m[2] - 1 ? t : null; }
  // quem: cpf | mei | cnpj; ie: tem inscrição estadual; comprador: pf | pj; dia: data do envio
  function documento(quem, ie, comprador, dia) {
    if (quem === 'cpf' || !ie) return 'dce';
    if (quem === 'mei' && comprador === 'pf' && dia >= VIRA) return 'mei';
    return 'nfe';
  }
  function limiteML(dia) { return dia + 3 * DIA; }
  var API = { data: data, documento: documento, limiteML: limiteML, VIRA: VIRA };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }
  var f = document.getElementById('dce'); if (!f) return;
  var r = document.getElementById('dce-r'), E = f.elements, ie = document.getElementById('dce-ie');
  function p(t, tag) { var e = document.createElement(tag || 'p'); e.textContent = t; r.appendChild(e); }
  function dia(t) { return new Date(t).toLocaleDateString('pt-BR', { timeZone: 'UTC', weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' }); }
  function botao(h, t) { var a = document.createElement('a'), q = document.createElement('p'); a.className = 'btn btn-primary'; a.href = h; a.textContent = t; q.appendChild(a); r.appendChild(q); }
  function troca() { ie.hidden = E.quem.value === 'cpf'; }
  E.quem.addEventListener('change', troca); troca();
  var h = new Date(); if (!E.dia.value) E.dia.value = h.getFullYear() + '-' + ('0' + (h.getMonth() + 1)).slice(-2) + '-' + ('0' + h.getDate()).slice(-2);
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.textContent = ''; r.hidden = false; E.dia.removeAttribute('aria-invalid');
    var t = data(E.dia.value), q = E.quem.value, o = E.onde.value, c = E.comprador.value;
    if (t === null) { p('Escolha o dia da venda.'); E.dia.setAttribute('aria-invalid', 'true'); E.dia.focus(); return; }
    var x = documento(q, E.ie.value === 's', c, t);
    if (x === 'nfe') {
      p('Esta venda precisa de nota fiscal', 'h3');
      p('O seu CNPJ tem inscrição estadual. Desde 2 de novembro de 2026 a declaração é recusada nesse caso, com a rejeição 812.');
      if (q === 'mei') p(c === 'pj' ? 'A exceção do MEI vale só quando o comprador é pessoa física.' : 'A partir de 27 de janeiro de 2027, o MEI volta a poder usar a declaração quando vende para pessoa física.');
      if (o === 'ml') botao('/conferir-nota-fiscal/', 'Conferir o valor da nota');
      else botao('/preciso-emitir-nota/', 'Ver como fica a nota em 2027');
    } else {
      p(x === 'mei' ? 'A declaração volta a ser aceita para você' : 'Use a declaração de conteúdo eletrônica', 'h3');
      if (x === 'mei') p('Desde 27 de janeiro de 2027, o MEI com inscrição estadual pode usar a DC-e quando o comprador é pessoa física. O marketplace ou o seu estado ainda podem pedir a nota: confira na tela da venda.');
      if (o === 'ml') { p('Emita na própria venda, no botão "Emitir DC-e". O prazo é de 3 dias corridos: até ' + dia(limiteML(t)) + '. Depois disso o Mercado Livre cancela a venda sozinho.'); p('Sem ela, a etiqueta não sai. Se errou algum dado, cancele a declaração em até 15 dias e faça outra.'); }
      else if (o === 'shopee') { p(q === 'cpf' ? 'Na Shopee ela já vem dentro da etiqueta. Imprima a etiqueta inteira e cole no pacote.' : 'A Shopee publica a declaração dentro da etiqueta para a loja no CPF. Com CNPJ, veja no pedido qual documento ela pede.'); }
      else if (o === 'correios') p('Leve os dados do comprador, a lista do que vai dentro e os valores. A agência emite na hora da postagem. Errou? O cancelamento é em até 15 dias.');
      else p(q === 'cpf' ? 'Faça antes de entregar o pacote, no aplicativo DC-e, grátis, com a sua conta gov.br. Errou? O cancelamento é em até 24 horas, e só se o pacote ainda não saiu.' : 'Peça para a transportadora ou os Correios emitirem. O aplicativo grátis do governo ainda não aceitava CNPJ na última página que conferimos.');
      if (q === 'cpf') { p('Se você compra para revender toda semana, o estado pode bloquear a sua declaração. É a mesma rejeição 812, e o caminho aí é o CNPJ.'); botao('/guias-seller/imposto-vendedor-marketplace-cpf-o-que-receita-diz', 'Ver se já preciso de CNPJ'); }
    }
    r.scrollIntoView({ block: 'nearest' });
  });
})(typeof window !== 'undefined' ? window : globalThis);
