/* Contas dos guias do vendedor: folga na reputação do Mercado Livre, sobra com cupom, margem e limite de CPF na Shopee.
   Limites e taxas com fonte e data em cada guia. Nada do que a pessoa digita sai do aparelho. */
(function (root) {
  'use strict';
  function num(s) { s = String(s == null ? '' : s).replace(/[^\d,.]/g, ''); if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); var n = Number(s); return s && isFinite(n) ? n : NaN; }
  function cent(n) { return Math.round((n + 1e-9) * 100) / 100; }
  var LIM = { 60: { rec: [2, 1], can: [1.5, 0.5], env: [10, 6] }, 365: { rec: [2, 1], can: [2.5, 0.5], env: [13, 6] } };
  function folga(vendas, teve, limite) { var cabe = Math.floor(vendas * limite / 100 + 1e-9); return { cabe: cabe, resta: cabe - teve, pct: vendas ? teve / vendas * 100 : 0 }; }
  function reputacao(vendas, dias, teve) {
    var o = {}, verde = true, lider = true;
    ['rec', 'can', 'env'].forEach(function (k) { var l = LIM[dias][k]; o[k] = folga(vendas, teve[k], l[0]); o[k].limite = l[0]; if (o[k].resta < 0) verde = false; if (folga(vendas, teve[k], l[1]).resta < 0) lider = false; });
    o.verde = verde; o.lider = lider; return o;
  }
  /* tabela da Shopee por faixa de preço; o adicional de CPF com mais de 450 pedidos fica de fora */
  /* abaixo de R$ 9 a taxa por item é metade do preço */
  function taxa(p) { return p < 80 ? cent(p * 0.2 + Math.min(4.5, p / 2)) : cent(p * 0.14 + (p < 100 ? 16 : p < 200 ? 20 : 26)); }
  function cupom(preco, custo, pct) {
    var c = cent(preco * pct / 100), sem = cent(preco - taxa(preco) - custo), com = cent(sem - c);
    return { cupom: c, taxa: taxa(preco), sem: sem, com: com, vezes: sem > 0 && com > 0 ? Math.ceil(10 * sem / com - 1e-9) : null };
  }
  var FAIXAS = [[0, 9, 0.7, 0], [9, 80, 0.2, 4.5], [80, 100, 0.14, 16], [100, 200, 0.14, 20], [200, Infinity, 0.14, 26]];
  function precoPara(custo, imposto, meta) {
    for (var i = 0; i < FAIXAS.length; i++) {
      var q = FAIXAS[i], d = 1 - q[2] - (imposto + meta) / 100; if (d <= 1e-9) continue;
      var v = Math.max(q[0], Math.ceil((custo + q[3]) / d * 100 - 1e-6) / 100);
      if (v > 0 && v < q[1]) return v;
    }
    return null;
  }
  function margem(preco, custo, imposto) {
    var t = taxa(preco), i = cent(preco * imposto / 100), s = cent(preco - t - i - custo);
    return { taxa: t, imposto: i, sobra: s, pct: s / preco * 100 };
  }
  var TETO = 81000, PEDIDOS = 450;
  function limite(vendido, mes, pedidos) {
    var falta = cent(TETO - vendido);
    return { falta: falta, media: cent(TETO / 12), passaNoRitmo: mes * 12 >= TETO, pedidos: PEDIDOS - pedidos };
  }
  var API = { num: num, reputacao: reputacao, taxa: taxa, cupom: cupom, margem: margem, precoPara: precoPara, limite: limite };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }

  var f = document.getElementById('conta-guia'); if (!f) return;
  var r = document.getElementById('conta-resposta'), E = f.elements, tipo = f.getAttribute('data-tipo');
  function R(n) { return (n < 0 ? '-' : '') + 'R$\u00a0' + Math.abs(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function P(n) { return n.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%'; }
  function p(t, tag) { var e = document.createElement(tag || 'p'); e.textContent = t; r.appendChild(e); }
  function erro(c, t) { p(t); c.setAttribute('aria-invalid', 'true'); c.focus(); }
  function auditor(t) {
    p(t); var a = document.createElement('a'); a.className = 'btn btn-primary'; a.href = '/auditor-margem/'; a.textContent = 'Conferir a minha planilha'; r.appendChild(a);
  }
  function reput() {
    var v = num(E.vendas.value), t = {}, ruim;
    if (!(v >= 1) || v % 1) return erro(E.vendas, 'Escreva quantas vendas o painel mostra no período. Exemplo: 200');
    ['rec', 'can', 'env'].forEach(function (k) { t[k] = E[k].value.trim() ? num(E[k].value) : 0; if (!ruim && (!(t[k] >= 0) || t[k] % 1 || t[k] > v)) ruim = E[k]; });
    if (ruim) return erro(ruim, 'Escreva um número inteiro, até o total de vendas.');
    var o = reputacao(v, Number(E.dias.value), t), N = { rec: ['Reclamações', 'reclamação', 'reclamações'], can: ['Canceladas por você', 'cancelamento', 'cancelamentos'], env: ['Envios incorretos', 'envio incorreto', 'envios incorretos'] };
    p(o.verde ? (o.lider ? 'Dentro do verde e dos limites de MercadoLíder' : 'Dentro do verde') : 'Fora do verde', 'h3');
    ['rec', 'can', 'env'].forEach(function (k) {
      var x = o[k], q = Math.abs(x.resta), nome = N[k][q === 1 ? 1 : 2];
      p(N[k][0] + ': ' + P(x.pct) + ', limite de ' + P(x.limite) + '. ' + (x.resta > 0 ? (q === 1 ? 'Ainda cabe 1 ' : 'Ainda cabem ' + q + ' ') + nome + '.' : x.resta === 0 ? 'Está no limite: a próxima já passa.' : (q === 1 ? 'Passou 1 ' : 'Passaram ' + q + ' ') + nome + '.'));
    });
    if (v <= 10) p('Com até 10 vendas concluídas o Mercado Livre ainda não mede a sua cor.');
    if (o.lider) p('MercadoLíder também exige volume de vendas e faturamento, que esta conta não olha.');
  }
  function cup() {
    var a = num(E.preco.value), c = num(E.custo.value), q = num(E.pct.value);
    if (!(a > 0)) return erro(E.preco, 'Escreva o preço do produto. Exemplo: 60,00');
    if (!(c >= 0)) return erro(E.custo, 'Escreva quanto o produto custa para você, com embalagem.');
    if (!(q > 0 && q < 100)) return erro(E.pct, 'Escreva o desconto do cupom, em %. Exemplo: 10');
    var x = cupom(a, c, q);
    p(x.com > 0 ? 'Sobram ' + R(x.com) + ' por venda com o cupom' : x.com === 0 ? 'Com o cupom, não sobra nada' : 'Com o cupom, você perde ' + R(-x.com) + ' por venda', 'h3');
    p('Sem cupom ' + (x.sem < 0 ? 'você já perde ' + R(-x.sem) : 'sobram ' + R(x.sem)) + '. A taxa da Shopee é de ' + R(x.taxa) + ' e o cupom tira mais ' + R(x.cupom) + '.');
    if (x.vezes) p('Para ganhar o mesmo dinheiro de 10 vendas sem cupom, você precisa de ' + x.vezes + ' vendas com cupom.');
    p('Conta antes do imposto, com a taxa sobre o preço cheio. O adicional de vendedor CPF com mais de 450 pedidos em 90 dias não está incluído.');
    auditor('Quer ver a sobra real de cada venda do mês? O Auditor lê a planilha da Shopee e mostra pedido por pedido.');
  }
  function marg() {
    var a = num(E.preco.value), c = num(E.custo.value), i = E.imposto.value.trim() ? num(E.imposto.value) : 0, m = E.meta.value.trim() ? num(E.meta.value) : 20;
    if (!(a > 0)) return erro(E.preco, 'Escreva o preço do anúncio. Exemplo: 79,99');
    if (!(c >= 0)) return erro(E.custo, 'Escreva quanto o produto custa para você, com embalagem.');
    if (!(i >= 0 && i < 50)) return erro(E.imposto, 'Escreva o imposto em %, de 0 a 49. Exemplo: 4');
    if (!(m >= 0 && m < 80)) return erro(E.meta, 'Escreva a margem que você quer, em %. Exemplo: 20');
    var x = margem(a, c, i), v = precoPara(c, i, m);
    p(x.sobra > 0 ? 'Sobram ' + R(x.sobra) + ' por venda, ou ' + P(x.pct) + ' do preço' : x.sobra === 0 ? 'Não sobra nada nesta venda' : 'Você perde ' + R(-x.sobra) + ' por venda', 'h3');
    p('A Shopee fica com ' + R(x.taxa) + (x.imposto ? ' e o imposto leva ' + R(x.imposto) : '') + '.');
    if (a >= 80 && a < 87.78 && margem(79.99, c, i).sobra > x.sobra) p('A R$\u00a079,99 sobrariam ' + R(margem(79.99, c, i).sobra) + ', mais do que neste preço.');
    p(v ? 'Para sobrar ' + P(m) + ', anuncie a partir de ' + R(v) + '.' : 'Com esse imposto e essa margem, nenhum preço fecha a conta. Diminua a margem.');
    p('O adicional de R$\u00a03 do vendedor CPF com mais de 450 pedidos em 90 dias e o gasto com anúncio não estão incluídos.');
    auditor('Quer ver a sobra real de cada venda do mês? O Auditor lê a planilha da Shopee e mostra pedido por pedido.');
  }
  function lim() {
    var a = num(E.vendido.value), m = num(E.mes.value), q = E.pedidos.value.trim() ? num(E.pedidos.value) : NaN;
    if (!(a >= 0)) return erro(E.vendido, 'Escreva quanto vendeu na Shopee nos últimos 12 meses. Exemplo: 45.000');
    if (!(m >= 0)) return erro(E.mes, 'Escreva quanto vende por mês hoje. Exemplo: 6.000');
    if (E.pedidos.value.trim() && (!(q >= 0) || q % 1)) return erro(E.pedidos, 'Escreva um número inteiro de pedidos. Exemplo: 300');
    var x = limite(a, m, q);
    p(x.falta > 0 ? 'Faltam ' + R(x.falta) + ' para o limite da Shopee' : 'Você já chegou ao limite da Shopee', 'h3');
    if (x.falta <= 0) p('Com R$\u00a081 mil em 12 meses, a conta precisa mudar para CNPJ. Quem não muda tem a loja congelada até regularizar.');
    else p(x.passaNoRitmo ? 'Vendendo ' + R(m) + ' por mês, a soma de 12 meses passa de R$\u00a081 mil. Prepare o CNPJ antes do aviso da Shopee.' : 'Vendendo ' + R(m) + ' por mês, 12 meses somam ' + R(m * 12) + ' e não chegam a R$\u00a081 mil. O limite dá uma média de ' + R(x.media) + ' por mês.');
    if (q >= 0) p(x.pedidos >= 0 ? (x.pedidos === 0 ? 'Você está nos 450 pedidos: o próximo já' : 'Nos últimos 90 dias ainda ' + (x.pedidos === 1 ? 'cabe 1 pedido' : 'cabem ' + x.pedidos + ' pedidos') + '. Acima de 450, a Shopee') + ' cobra R$\u00a03 a mais por item.' : 'Com mais de 450 pedidos em 90 dias, a Shopee cobra R$\u00a03 a mais por item, mesmo se as vendas caírem depois.');
    p('A soma vale para a Shopee. O Mercado Livre não publica um limite para CPF.');
    p('Quer saber se já precisa de CNPJ para a nota fiscal de 2027?');
    var l = document.createElement('a'); l.className = 'btn btn-primary'; l.href = '/conferir-nota-fiscal/'; l.textContent = 'Fazer o teste'; r.appendChild(l);
  }
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.textContent = ''; r.hidden = false;
    [].forEach.call(E, function (c) { c.removeAttribute('aria-invalid'); });
    ({ reputacao: reput, cupom: cup, margem: marg, limite: lim })[tipo]();
    r.scrollIntoView({ block: 'nearest' });
  });
})(typeof window !== 'undefined' ? window : globalThis);
