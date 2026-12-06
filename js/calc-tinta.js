// calculadora de tinta e orçamento de pintura (página /calculadora-de-tinta-e-orcamento-de-pintura); tudo no navegador, nada é enviado
(function () {
  var f = document.getElementById('calc-tinta'); if (!f) return;
  var brl = function (v) { return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }); };
  var n1 = function (v) { return v.toLocaleString('pt-BR', { maximumFractionDigits: 1 }); };
  var num = function (id) { var v = parseFloat(String(document.getElementById(id).value).replace(',', '.')); return isFinite(v) && v > 0 ? v : 0; };
  var el = function (id) { return document.getElementById(id); };
  function calc() {
    var comp = num('ct-comp'), alt = num('ct-alt'), vaos = num('ct-vaos'), demaos = Math.max(1, Math.round(num('ct-demaos') || 1)),
      rend = num('ct-rend') || 10, perda = Math.min(num('ct-perda'), 50), mo = num('ct-mo'), lata = num('ct-lata');
    var area = Math.max(0, comp * alt - vaos);
    var litros = area * demaos / rend * (1 + perda / 100);
    var latas = Math.floor(litros / 18), resto = litros - latas * 18, galoes = resto > 0.05 ? Math.ceil(resto / 3.6) : 0;
    if (galoes >= 5) { latas += 1; galoes = 0; }
    el('ct-area').textContent = n1(area) + ' m²';
    el('ct-litros').textContent = n1(litros) + ' L';
    var emb = []; if (latas) emb.push(latas + (latas > 1 ? ' latas' : ' lata') + ' de 18 L'); if (galoes) emb.push(galoes + (galoes > 1 ? ' galões' : ' galão') + ' de 3,6 L');
    el('ct-emb').textContent = emb.length ? emb.join(' + ') : '—';
    var tMo = area * mo, tTinta = lata ? (latas + galoes * 3.6 / 18) * lata : 0;
    el('ct-total').textContent = mo || lata ? brl(tMo + tTinta) : '—';
    el('ct-b-litros').textContent = n1(litros) + ' L';
    el('ct-b-emb').textContent = emb.length ? emb.join(' + ').replace(/ de 18 L| de 3,6 L/g, '') : '—';
    el('ct-b-total').textContent = mo || lata ? brl(tMo + tTinta) : '';
    el('ct-nota').textContent = mo || lata ? 'Mão de obra ' + brl(tMo) + (lata ? ' + tinta cerca de ' + brl(tTinta) + ' (galão contado pela proporção da lata)' : '') + '. Massa, selador, lixa e fita ficam fora desta conta.' : 'Coloque o seu preço por m² para ver o valor do orçamento.';
  }
  var imp = el('ct-imprimir'); if (imp) imp.addEventListener('click', function () { window.print(); });
  f.addEventListener('input', calc);
  f.addEventListener('submit', function (e) { e.preventDefault(); calc(); });
  calc();
})();
