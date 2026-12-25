(function () {
  'use strict';
  var f = document.getElementById('nota-shopee'), N = window.NotaMarketplace; if (!f || !N) return;
  var r = document.getElementById('nota-shopee-r'), E = f.elements, v = function (n) { return N.num(E[n].value); };
  function R(n) { return 'R$\u00a0' + n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function p(t, tag, pai) { var e = document.createElement(tag || 'p'); e.textContent = t; (pai || r).appendChild(e); return e; }
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.textContent = ''; r.hidden = false; E.preco.removeAttribute('aria-invalid');
    var preco = v('preco'), q = Math.max(1, Math.round(v('qtd') || 1)), prod = N.cent(preco * q);
    if (!(preco > 0)) { p('Escreva o preço cheio do produto. Exemplo: 50,00'); E.preco.setAttribute('aria-invalid', 'true'); E.preco.focus(); return; }
    var com = v('comissao') || N.comissaoShopee(preco, q), cup = v('cupons'), n = N.notaShopee({ produtos: prod, cupomLoja: v('loja'), cupons: cup, pix: v('pix'), comissao: com, frete: v('frete'), acrescimo: v('juros') });
    var pago = N.cent(prod - v('loja') - cup - v('pix') + v('frete') + v('juros'));
    if (n.vNF <= 0 || pago < 0) { p('Os descontos passaram do preço. Confira os valores.'); return; }
    p('A nota sai de ' + R(n.vNF), 'h3');
    var ul = document.createElement('ul'); r.appendChild(ul);
    [['Produtos', n.vProd], ['Descontos', n.vDesc], ['Frete', n.vFrete], ['Outras despesas (juros do parcelamento)', n.vOutro]].forEach(function (l, i) { if (!i || l[1]) p(l[0] + ': ' + R(l[1]), 'li', ul); });
    if (n.excedente > 0) p('Os descontos da Shopee passaram da comissão de ' + R(com) + ' em ' + R(n.excedente) + '. Essa parte fica por conta da Shopee e não abate a nota. O comprador pagou ' + R(pago) + ', e a nota sai maior mesmo.');
    else p('Bate com o que o comprador pagou: ' + R(pago) + '. Os descontos da Shopee couberam na comissão de ' + R(com) + '.');
    if (!v('comissao')) p('A comissão foi estimada pela tabela de outubro de 2026. Se o pedido mostrar outra, preencha o campo.');
    r.scrollIntoView({ block: 'nearest' });
  });
})();
