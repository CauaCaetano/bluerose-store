/* Datas e descontos dos guias do vendedor: quando o dinheiro cai e devolução, na Shopee e no Mercado Livre.
   Regras e fontes estão em cada guia. Nada do que a pessoa digita sai do aparelho. */
(function (root) {
  'use strict';
  var DIA = 86400000;
  function data(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '')); if (!m) return null; var d = new Date(Date.UTC(+m[1], m[2] - 1, +m[3])); return d.getUTCMonth() === m[2] - 1 ? d : null; }
  function iso(d) { return d.toISOString().slice(0, 10); }
  function mais(d, n) { return new Date(d.getTime() + n * DIA); }
  function pascoa(a) { var c = Math.floor(a / 100), g = a % 19, h = (c - Math.floor(c / 4) - Math.floor((8 * c + 13) / 25) + 19 * g + 15) % 30, i = h - Math.floor(h / 28) * (1 - Math.floor(29 / (h + 1)) * Math.floor((21 - g) / 11)), j = (a + Math.floor(a / 4) + i + 2 - c + Math.floor(c / 4)) % 7, l = i - j, mes = 3 + Math.floor((l + 40) / 44); return new Date(Date.UTC(a, mes - 1, l + 28 - 31 * Math.floor(mes / 4))); }
  var FIXOS = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'];
  function util(d) { var s = d.getUTCDay(); return s !== 0 && s !== 6 && FIXOS.indexOf(iso(d).slice(5)) < 0 && iso(d) !== iso(mais(pascoa(d.getUTCFullYear()), -2)); }
  function proxUtil(d) { while (!util(d)) d = mais(d, 1); return d; }
  function maisUteis(d, n) { while (n > 0) { d = mais(d, 1); if (util(d)) n--; } return d; }
  function num(s) { s = String(s == null ? '' : s).replace(/[^\d,.]/g, ''); if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); var n = Number(s); return s && isFinite(n) ? n : NaN; }
  function cent(n) { return Math.round(n * 100) / 100; }

  function dinheiroML(entrega, conta, estado) { var dias = conta === 'com' && estado === 'novo' ? 8 : 12; return { dias: dias, libera: mais(entrega, dias) }; }
  function dinheiroShopee(entrega) { var conf = mais(entrega, 7), carteira = proxUtil(conf); return { confirma: conf, carteira: carteira, banco: maisUteis(carteira, 2) }; }
  function devShopee(motivo, frete) { return motivo === 'arrependeu' ? 0 : cent(frete + (motivo === 'volta' ? 15 : 0)); }
  // Prazo de envio da Shopee. cedo = pago até o horário de corte (13h, ou 11h na Entrega Rápida).
  function envioShopee(d, cedo) {
    var s = d.getUTCDay();
    if (s === 0) return util(mais(d, 1)) ? maisUteis(d, 2) : maisUteis(d, 1);
    if (!util(d) || s === 1) return maisUteis(d, 1);
    return cedo ? d : maisUteis(d, 1);
  }
  function atrasosCabem(pedidos) { return Math.max(0, Math.ceil(pedidos * 0.05 - 1e-9) - 1); }
  var API = { envioShopee: envioShopee, maisUteis: maisUteis, atrasosCabem: atrasosCabem, data: data, iso: iso, util: util, num: num, dinheiroML: dinheiroML, dinheiroShopee: dinheiroShopee, devShopee: devShopee, pascoa: pascoa };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }

  var f = document.getElementById('datas-teste'); if (!f) return;
  var r = document.getElementById('datas-resposta'), E = f.elements, tipo = f.getAttribute('data-tipo');
  var SEM = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
  function D(d) { var p = iso(d).split('-'); return SEM[d.getUTCDay()] + ', ' + p[2] + '/' + p[1] + '/' + p[0]; }
  function R(n) { return 'R$\u00a0' + n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function p(t, tag) { var e = document.createElement(tag || 'p'); e.textContent = t; r.appendChild(e); return e; }
  function erro(campo, t) { p(t); campo.setAttribute('aria-invalid', 'true'); campo.focus(); }
  function texto(t) {
    p('Texto pronto para enviar', 'h3'); var q = p(t, 'blockquote');
    var b = document.createElement('button'); b.type = 'button'; b.textContent = 'Copiar o texto';
    b.addEventListener('click', function () {
      function sel() { var g = document.createRange(); g.selectNodeContents(q); var s = getSelection(); s.removeAllRanges(); s.addRange(g); b.textContent = 'Texto selecionado: copie'; }
      if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { b.textContent = 'Copiado'; }, sel); else sel();
    });
    r.appendChild(b);
  }
  function auditor(t) {
    p(t); var a = document.createElement('a'); a.className = 'btn btn-primary'; a.href = '/auditor-margem/'; a.textContent = 'Conferir a minha planilha'; r.appendChild(a);
  }
  var hoje = new Date(); E.dia.value = iso(new Date(Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())));
  if (tipo === 'envio-shopee') {
    var troca = function () { var c = E.tipo.value === 'encomenda'; E.dias.parentNode.hidden = !c; E.hora.parentNode.hidden = c; E.hora.options[0].text = E.tipo.value === 'rapida' ? 'Até as 11h' : 'Até as 13h'; E.hora.options[1].text = E.tipo.value === 'rapida' ? 'Depois das 11h' : 'Depois das 13h'; };
    E.tipo.addEventListener('change', troca); troca();
  }
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.textContent = ''; r.hidden = false;
    [].forEach.call(E, function (c) { c.removeAttribute('aria-invalid'); });
    var d = data(E.dia.value); if (!d) return erro(E.dia, 'Escolha o dia.');
    if (tipo === 'envio-shopee') {
      var tp = E.tipo.value, n = E.pedidos.value.trim() ? num(E.pedidos.value) : 0, du = E.dias.value.trim() ? num(E.dias.value) : NaN, z;
      if (tp === 'encomenda' && !(du >= 2 && du <= 15 && du % 1 === 0)) return erro(E.dias, 'Escreva o prazo que está no anúncio, de 2 a 15 dias úteis.');
      if (!(n >= 0 && n % 1 === 0)) return erro(E.pedidos, 'Escreva quantos pedidos envia por semana, ou deixe vazio.');
      z = tp === 'encomenda' ? maisUteis(d, du) : envioShopee(d, E.hora.value === 'cedo');
      p('Poste até ' + D(z), 'h3');
      if (iso(z) === iso(d)) p('É no mesmo dia. De terça a sexta, o pedido pago antes do corte sai no dia.');
      if (tp === 'encomenda') p('São ' + du + ' dias úteis contados do pagamento. Imprimiu a etiqueta? A partir daí são só 5 dias para enviar.');
      p('Feriado da sua cidade ou do estado não entra nesta conta. Confira a data em Meus Pedidos, A Enviar.');
      if (n) { var k = atrasosCabem(n); p(k ? 'Com ' + n + ' pedidos na semana, ' + (k === 1 ? 'cabe 1 atraso' : 'cabem ' + k + ' atrasos') + '. No seguinte, a loja chega a 5% e leva um ponto de penalidade.' : 'Com ' + n + (n === 1 ? ' pedido' : ' pedidos') + ' na semana, um atraso já passa de 5% e pode dar ponto de penalidade.'); }
      var l = document.createElement('a'), lp = document.createElement('p'); l.className = 'btn btn-primary'; l.href = '/guias-seller/pontos-de-penalidade-shopee-quanto-custa'; l.textContent = 'Ver quanto custa cada ponto'; lp.appendChild(l); r.appendChild(lp);
      r.scrollIntoView({ block: 'nearest' }); return;
    }
    if (tipo === 'dinheiro-ml') {
      var m = dinheiroML(d, E.conta.value, E.estado.value);
      p('Previsão: ' + D(m.libera), 'h3');
      p('São ' + m.dias + ' dias depois da entrega, com Mercado Envios. Reclamação aberta segura o valor até a decisão. A data que vale é a do detalhe da venda, no Mercado Pago.');
    } else if (tipo === 'dinheiro-shopee') {
      var s = dinheiroShopee(d);
      p('Na carteira até ' + D(s.carteira), 'h3');
      p('Se o comprador não confirmar antes, a Shopee confirma sozinha em ' + D(s.confirma) + '. O valor entra em dia útil, das 9h às 18h.');
      p('Sacando no mesmo dia, o dinheiro chega ao banco até ' + D(s.banco) + '. Feriado da sua cidade ou Carnaval pode empurrar um pouco.');
    } else {
      var mo = E.motivo.value, sh = tipo === 'dev-shopee';
      if (sh) {
        var fr = num(E.frete.value); if (mo !== 'arrependeu' && !(fr >= 0)) return erro(E.frete, 'Escreva quanto custou o frete de envio. Ele aparece no detalhe do pedido.');
        var v = devShopee(mo, fr || 0);
        p(v ? 'Saem ' + R(v) + ' da sua carteira' : 'Não deve sair frete nem taxa', 'h3');
        p(v ? (mo === 'volta' ? 'São ' + R(fr) + ' do frete de envio e ' + R(15) + ' de taxa de devolução.' : 'É o frete de envio. Sem o produto voltar, a taxa de R$\u00a015 não entra.') + ' O valor da venda também volta para o comprador.' : 'Em arrependimento a devolução é grátis para o vendedor. Só o valor da venda volta para o comprador. Se aparecer desconto de frete ou de R$\u00a015, conteste.');
      } else {
        p(mo === 'arrependeu' ? 'O frete de volta é grátis para você' : 'O frete de volta é seu', 'h3');
        p(mo === 'arrependeu' ? 'Arrependimento não conta na reputação. A tarifa de venda e o custo de envio deveriam ser estornados.' : 'A reclamação pode contar na reputação. O valor aparece no detalhe da venda e na fatura.');
      }
      p('Se o pacote chegou em ' + D(d) + ' e voltou errado, abra ' + (sh ? 'a disputa pela Central até ' + D(mais(d, 3)) + '. Pelo chat, a Shopee aceita até ' + D(mais(d, 7)) + '.' : 'a reclamação em Pós-venda até ' + D(mais(d, 3)) + '.') + ' Não deixe para o último dia.');
      texto('Recebi a devolução do pedido [número] em ' + D(d).split(', ')[1] + ' e o produto não voltou como foi enviado. Problema encontrado: [produto trocado, danificado, incompleto ou caixa vazia]. Envio o vídeo da abertura do pacote com a etiqueta de rastreio aparecendo, as fotos do que chegou e as fotos de antes do envio. Peço a revisão da devolução e o pagamento do valor da venda.');
    }
    auditor(tipo.indexOf('dev') === 0 ? 'A plataforma descontou certo nas outras devoluções do mês? O Auditor lê a planilha de vendas e mostra pedido por pedido.' : 'Caiu menos do que você esperava? O Auditor lê a planilha de vendas e mostra o que foi cobrado em cada pedido.');
    r.scrollIntoView({ block: 'nearest' });
  });
})(typeof window !== 'undefined' ? window : globalThis);
