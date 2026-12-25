/* Monta o pedido de habilitação de crédito com o conteúdo do art. 9º da Lei 11.101/2005 e o prazo do art. 7º, § 1º. Nada sai do aparelho. */
(function (root) {
  'use strict';
  function num(s) { s = String(s == null ? '' : s).replace(/[^\d,.]/g, ''); if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); return s ? Number(s) : NaN; }
  function limite(iso) { var p = String(iso).split('-'), d = new Date(+p[0], p[1] - 1, +p[2]); if (p.length < 3 || isNaN(d)) return null; d.setDate(d.getDate() + 15); return d; }
  function brl(n) { return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
  function carta(o) {
    return 'Ao administrador judicial\nProcesso nº ' + (o.processo || '[número do processo]') + '\n' + (o.tipo === 'falencia' ? 'Falência' : 'Recuperação judicial') + ' de ' + o.devedor + '\n\nHABILITAÇÃO DE CRÉDITO (Lei 11.101/2005, arts. 7º, § 1º, e 9º)\n\n' +
      o.credor + ', CNPJ ' + (o.cnpj || '[CNPJ]') + ', com endereço em [endereço completo] e e-mail [e-mail para comunicações], pede a inclusão do seu crédito na relação de credores.\n\n' +
      '1. Valor: ' + brl(o.valor) + ', atualizado até a data ' + (o.tipo === 'falencia' ? 'da decretação da falência' : 'do pedido de recuperação judicial') + ', conforme a planilha anexa.\n' +
      '2. Origem: ' + (o.origem || 'venda de mercadorias a prazo') + ', conforme as notas fiscais nº [números].\n' +
      '3. Classificação: ' + (o.garantia ? 'crédito com garantia real, conforme o instrumento anexo' : 'crédito quirografário, sem garantia') + '.\n' +
      '4. Documentos anexos: [notas fiscais, duplicatas ou boletos, comprovantes de entrega, planilha de cálculo' + (o.garantia ? ', instrumento da garantia' : '') + '].\n' +
      '5. Garantia: ' + (o.garantia ? '[descreva o bem e o documento]' : 'não há') + '.\n\nPeço a confirmação do recebimento.\n\n[Cidade], [data]\n[Nome e cargo de quem assina]';
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { limite: limite, carta: carta, num: num }; return; }
  var f = document.getElementById('hab-form'), r = document.getElementById('hab-res'); if (!f || !r) return; var E = f.elements;
  function el(tag, t) { var e = document.createElement(tag); e.textContent = t; r.appendChild(e); return e; }
  function erro(c, t) { el('p', t); c.setAttribute('aria-invalid', 'true'); c.focus(); }
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.textContent = ''; r.hidden = false; [].forEach.call(E, function (c) { c.removeAttribute('aria-invalid'); });
    var v = num(E.valor.value), d = E.edital.value ? limite(E.edital.value) : null, h = new Date();
    if (!E.devedor.value.trim()) return erro(E.devedor, 'Escreva o nome da empresa que deve.');
    if (!E.credor.value.trim()) return erro(E.credor, 'Escreva o nome da sua empresa.');
    if (!(v > 0)) return erro(E.valor, 'Escreva o valor da dívida. Exemplo: 18.500,00');
    h.setHours(0, 0, 0, 0);
    if (d) {
      var falta = Math.round((d - h) / 864e5); el('h2', falta < 0 ? 'O prazo de 15 dias já passou' : falta === 0 ? 'O prazo termina hoje' : 'Mande até ' + d.toLocaleDateString('pt-BR'));
      el('p', falta < 0 ? 'Terminou em ' + d.toLocaleDateString('pt-BR') + '. Ainda dá para pedir como habilitação retardatária, em regra sem voto na assembleia. Fale com o seu advogado.' : 'São 15 dias corridos do edital. Confira a data na publicação e com o administrador, que pode ter mudado o prazo.');
    } else el('h2', 'O seu pedido está pronto para completar');
    el('p', 'Troque o que está entre colchetes, anexe os documentos e mande pelo canal que o edital indica.');
    var ta = document.createElement('textarea'), b = document.createElement('button'), q = document.createElement('p'); ta.setAttribute('aria-label', 'Pedido de habilitação de crédito'); ta.rows = 12;
    ta.value = carta({ devedor: E.devedor.value.trim(), credor: E.credor.value.trim(), valor: v, processo: E.processo.value.trim(), tipo: E.tipo.value, garantia: E.garantia.value === 'sim' });
    r.appendChild(ta); ta.style.height = ta.scrollHeight + 4 + 'px';
    b.type = 'button'; b.className = 'btn btn-primary'; b.textContent = 'Copiar o pedido';
    b.addEventListener('click', function () { function ok() { b.textContent = 'Copiado'; } function sel() { ta.focus(); ta.select(); b.textContent = 'Selecionado: agora copie'; } if (navigator.clipboard) navigator.clipboard.writeText(ta.value).then(ok, sel); else sel(); });
    q.appendChild(b); r.appendChild(q);
  });
})(typeof window !== 'undefined' ? window : globalThis);
