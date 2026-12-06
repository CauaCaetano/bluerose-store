// calculadora de estoque parado (página /calculadora-estoque-parado-loja-roupas); tudo no navegador, nada é enviado
(function () {
  var f = document.getElementById('calc-parado'); if (!f) return;
  var brl = function (v) { return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }); };
  var num = function (id) { var v = parseFloat(String(document.getElementById(id).value).replace(',', '.')); return isFinite(v) && v > 0 ? v : 0; };
  function calc() {
    var pecas = num('cp-pecas'), custo = num('cp-custo'), pct = Math.min(num('cp-pct'), 100), desc = Math.min(num('cp-desc'), 100), preco = num('cp-preco');
    var parado = pecas * custo, vendidas = Math.round(pecas * pct / 100), entra = vendidas * preco * (1 - desc / 100);
    document.getElementById('cp-total').textContent = brl(parado);
    document.getElementById('cp-entra').textContent = brl(entra);
    var nota = document.getElementById('cp-nota');
    nota.textContent = vendidas > 0 ? 'Vendendo ' + vendidas + ' de ' + pecas + ' peças com ' + desc + '% de desconto.' + (entra < vendidas * custo ? ' Com esse desconto, cada peça sai abaixo do custo: compare com o que custa deixar o dinheiro parado.' : '') : '';
  }
  f.addEventListener('input', calc);
  f.addEventListener('submit', function (e) { e.preventDefault(); calc(); });
  calc();
})();
