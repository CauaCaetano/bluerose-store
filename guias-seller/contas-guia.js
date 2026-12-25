/* Contas dos guias do vendedor: folga na reputação do Mercado Livre e sobra com cupom na Shopee.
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
  function taxa(p) { return p < 80 ? cent(p * 0.2 + 4.5) : cent(p * 0.14 + (p < 100 ? 16 : p < 200 ? 20 : 26)); }
  function cupom(preco, custo, pct) {
    var c = cent(preco * pct / 100), sem = cent(preco - taxa(preco) - custo), com = cent(sem - c);
    return { cupom: c, taxa: taxa(preco), sem: sem, com: com, vezes: sem > 0 && com > 0 ? Math.ceil(10 * sem / com - 1e-9) : null };
  }
  var API = { num: num, reputacao: reputacao, taxa: taxa, cupom: cupom };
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
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.textContent = ''; r.hidden = false;
    [].forEach.call(E, function (c) { c.removeAttribute('aria-invalid'); });
    if (tipo === 'reputacao') reput(); else cup();
    r.scrollIntoView({ block: 'nearest' });
  });
})(typeof window !== 'undefined' ? window : globalThis);
