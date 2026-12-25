/* "O que eu faço agora?": processo do cliente + quando vendeu + reserva da mercadoria.
   Lei 11.101/2005, arts. 7, 49, 67, 83, 84, 85, 161, 163 e 164. Nada do que a pessoa marca sai do aparelho. */
(function (root) {
  'use strict';
  var G = '/radar-recuperacao-judicial/guias/', ADV = 'Confirme o seu caso com um advogado antes de perder o prazo.';
  function caso(proc, quando, reserva) {
    if (proc === 'extra') return {
      t: 'Você tem 30 dias do edital para contestar o acordo',
      i: ['Veja no edital se o seu tipo de crédito está no plano. Se não estiver, a cobrança segue normal.',
        'Se estiver, o acordo vale para você quando credores com mais da metade desse tipo de dívida assinam (art. 163).',
        'Para contestar, junte a prova do crédito dentro dos 30 dias (art. 164, § 2º).'].concat(reserva ? ['Venda com reserva de domínio ou alienação fiduciária não entra na extrajudicial (art. 161, § 1º).'] : []),
      l: [G + 'recuperacao-extrajudicial-o-que-o-credor-precisa-fazer-adesao-impugnacao-arts-161-a-167', 'Ver como contestar'] };
    if (proc === 'falencia') {
      if (quando === '15') return { t: 'Você pode pedir a mercadoria de volta',
        i: ['Entregou a prazo nos 15 dias antes do pedido de falência? A lei permite pedir a devolução, se ela ainda não foi vendida (art. 85).', 'Junte a nota, o comprovante de entrega com data e o pedido.', 'Se já foi vendida, habilite o crédito em até 15 dias do edital.'],
        l: [G + 'falencia-de-cliente-restituicao-mercadoria-contestacao-prazos', 'Ver como pedir de volta'] };
      if (quando === 'depois') return { t: 'Esse crédito pode passar na frente da fila',
        i: ['Venda feita durante a recuperação, antes de ela virar falência, é paga antes dos credores comuns (arts. 67 e 84).', 'Venda feita à massa falida, com o administrador judicial, também vem antes.', 'Guarde pedido, nota e entrega com data. É a data que prova o direito.'],
        l: [G + 'ordem-pagamento-falencia-art-83-art-84-fornecedor', 'Ver a ordem de pagamento'] };
      if (reserva) return { t: 'Peça a mercadoria que ainda é sua',
        i: ['Com reserva de domínio ou alienação fiduciária, o bem continua seu até o pagamento e pode ser pedido de volta (art. 85).', 'Avise o administrador judicial com o contrato e o registro em mãos.', 'O que faltar entra na fila: habilite em até 15 dias do edital.'],
        l: [G + 'alienacao-fiduciaria-reserva-de-dominio-fora-da-recuperacao-judicial-art-49', 'Ver o que juntar'] };
      return { t: 'Habilite o crédito em até 15 dias do edital',
        i: ['Confira se o seu nome e o valor estão na lista de credores.', 'Se faltar ou estiver errado, mande os documentos ao administrador judicial em até 15 dias do edital (art. 7º, § 1º).', 'Fornecedor sem garantia recebe depois dos trabalhadores, das garantias e dos impostos. Pode não sobrar.'],
        l: [G + 'habilitar-credito-recuperacao-judicial-prazo-documentos', 'Ver os documentos'] };
    }
    if (quando === 'depois') return { t: 'Essa venda fica fora do plano: cobre normalmente',
      i: ['Só entra na recuperação a dívida que já existia no dia do pedido (art. 49).', 'Se a empresa falir depois, essa venda é paga antes dos credores comuns (art. 67).', 'Para as próximas, prefira receber à vista.'],
      l: [G + 'vender-para-empresa-em-recuperacao-judicial-credito-extraconcursal', 'Ver como vender com segurança'] };
    if (reserva) return { t: 'O seu crédito fica fora da recuperação',
      i: ['Reserva de domínio e alienação fiduciária não entram no plano (art. 49, § 3º).', 'Durante os 180 dias de suspensão, a empresa pode ficar com o bem se ele for essencial para ela trabalhar.', 'Se o seu nome apareceu na lista de credores, peça a correção em até 15 dias do edital.'],
      l: [G + 'alienacao-fiduciaria-reserva-de-dominio-fora-da-recuperacao-judicial-art-49', 'Ver o que juntar'] };
    return { t: 'Confira a lista em até 15 dias do edital',
      i: ['A sua dívida entra no plano, em geral com prazo e desconto.', 'Se o seu nome faltar ou o valor estiver errado, mande os documentos ao administrador judicial em até 15 dias do edital (art. 7º, § 1º).', 'Avalista e fiador, em regra, continuam podendo ser cobrados (art. 49, § 1º).'],
      l: ['/radar-recuperacao-judicial/calculadora-prazos/', 'Calcular o meu prazo'] };
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { caso: caso }; return; }
  var f = document.getElementById('caso-form'), r = document.getElementById('caso-res'); if (!f || !r) return;
  var E = f.elements, q15 = E.quando.querySelector('[value="15"]');
  function ajusta() { q15.disabled = q15.hidden = E.processo.value !== 'falencia'; if (q15.disabled && E.quando.value === '15') E.quando.value = 'antes'; }
  E.processo.addEventListener('change', ajusta); ajusta();
  function el(tag, t) { var e = document.createElement(tag); e.textContent = t; return e; }
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.textContent = ''; r.hidden = false;
    var c = caso(E.processo.value, E.quando.value, E.reserva.value === 's'), u = document.createElement('ul'), a = el('a', c.l[1]), d = document.createElement('p');
    r.appendChild(el('h2', c.t)); c.i.forEach(function (t) { u.appendChild(el('li', t)); }); r.appendChild(u);
    a.className = 'btn btn-primary'; a.href = c.l[0]; d.appendChild(a); r.appendChild(d); r.appendChild(el('p', ADV));
    r.scrollIntoView({ block: 'nearest' });
  });
})(typeof window !== 'undefined' ? window : globalThis);
