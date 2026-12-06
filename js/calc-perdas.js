// calculadora de perdas por vencimento (página /calculadora-perdas-produtos-vencidos); tudo no navegador, nada é enviado
(function () {
  var f = document.getElementById('calc-perdas'); if (!f) return;
  var brl = function (v) { return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }); };
  var num = function (id) { var v = parseFloat(String(document.getElementById(id).value).replace(',', '.')); return isFinite(v) && v > 0 ? v : 0; };
  var el = function (id) { return document.getElementById(id); };
  function calc() {
    var un = num('pv-un'), custo = num('pv-custo'), preco = num('pv-preco'), pct = Math.min(num('pv-pct'), 100), rec = Math.min(num('pv-rec'), 100), desc = Math.min(num('pv-desc'), 100);
    var risco = un * custo, vencem = un * pct / 100, perda = vencem * custo;
    var vendidas = vencem * rec / 100, entra = vendidas * preco * (1 - desc / 100), sobra = (vencem - vendidas) * custo;
    el('pv-risco').textContent = brl(risco);
    el('pv-perda').textContent = brl(perda);
    el('pv-entra').textContent = brl(entra);
    el('pv-sobra').textContent = brl(sobra);
    el('pv-nota').textContent = vendidas > 0 ? 'Vendendo ' + Math.round(vendidas) + ' de ' + Math.round(vencem) + ' unidades na oferta, com ' + desc + '% de desconto.' + (preco * (1 - desc / 100) < custo ? ' Com esse desconto a unidade sai abaixo do custo, mas ainda recupera mais do que jogar fora.' : '') : '';
  }
  f.addEventListener('input', calc);
  f.addEventListener('submit', function (e) { e.preventDefault(); calc(); });
  calc();
})();
