(function () {
  'use strict';
  var F = window.FRETE_ML, $ = function (id) { return document.getElementById(id); };
  var fmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  function brl(v) { return fmt.format(v).replace(/\s/g, ' '); }
  function kg(v) { return String(Math.round(v * 100) / 100).replace('.', ',') + ' kg'; }
  function num(id) {
    var s = ($(id).value || '').trim();
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    else if (id !== 'peso' && /^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    s = s.replace(/[^\d.]/g, ''); var v = parseFloat(s); return isFinite(v) ? v : 0;
  }
  function linhaRes(rot, val) { var tr = document.createElement('tr'), th = document.createElement('th'), td = document.createElement('td'); th.scope = 'row'; th.textContent = rot; td.textContent = val; tr.appendChild(th); tr.appendChild(td); return tr; }
  function caixa(txt, cls) { var p = document.createElement('p'); p.className = 'nf-aviso' + (cls ? ' ' + cls : ''); p.textContent = txt; return p; }

  function calcular() {
    var preco = num('preco'), peso = num('peso'), c = num('comp'), l = num('larg'), a = num('alt'), rep = $('rep').value;
    var cobrado = num('cobrado'), vendas = Math.floor(num('vendas')), com = num('comissao') / 100;
    var campos = $('r-campos'), dicas = $('r-dicas'); campos.textContent = ''; dicas.textContent = ''; $('texto-caixa').hidden = true;
    if (!(preco > 0) || !(peso > 0)) { $('r-valor').textContent = '–'; dicas.appendChild(caixa('Escreva o preço do produto e o peso do pacote fechado.')); return; }
    var vol = F.volumetrico(c, l, a), vale = Math.max(peso, vol), li = F.linha(vale), certo = F.custo(preco, vale, rep);
    $('r-valor').textContent = brl(certo);
    campos.appendChild(linhaRes('Peso que vale', kg(vale) + (vol > peso ? ' (tamanho da caixa)' : ' (balança)')));
    campos.appendChild(linhaRes('Faixa da tabela', F.rotulo(li)));
    if (vendas > 0) campos.appendChild(linhaRes(vendas + (vendas === 1 ? ' venda por mês' : ' vendas por mês'), brl(certo * vendas)));

    if (cobrado > 0) {
      var achou = F.pesosDe(preco, cobrado, rep), dif = Math.round((cobrado - certo) * 100) / 100;
      if (Math.abs(dif) < 0.015) dicas.appendChild(caixa('O valor cobrado bate com a tabela para o peso que você informou.', 'ok'));
      else if (achou.length) {
        var f = F.rotuloFaixas(achou);
        if (dif > 0) {
          dicas.appendChild(caixa('Estão cobrando como se o pacote tivesse ' + f + '. São ' + brl(dif) + ' a mais por venda' + (vendas > 0 ? ', ' + brl(dif * vendas) + ' por mês.' : '.'), 'ruim'));
          $('texto').value = 'Olá. O frete desta venda foi cobrado em ' + brl(cobrado) + ', valor da faixa ' + f + ' para um produto de ' + brl(preco) + '. ' +
            'O pacote fechado pesa ' + kg(peso) + (vol > 0 ? ' e mede ' + [c, l, a].map(function (n) { return String(n).replace('.', ','); }).join(' x ') + ' cm (' + kg(vol) + ' de peso volumétrico, dividindo por 6.000)' : '') +
            '. A faixa correta é ' + F.rotulo(li) + ', que custa ' + brl(certo) + '. Peço uma nova medição do pacote, a correção das medidas do anúncio e o estorno de ' + brl(dif) + ' por venda. Número da venda: ';
          $('texto-caixa').hidden = false; $('copiado').textContent = '';
        } else dicas.appendChild(caixa('Cobraram menos do que a tabela prevê: a faixa usada foi ' + f + '. Confira as medidas do anúncio, porque o pacote pode ser medido de novo e o custo ajustado.'));
      } else {
        var outra = ['verde', 'amarela', 'vermelha'].filter(function (r) { return r !== rep && F.pesosDe(preco, cobrado, r).length; })[0];
        dicas.appendChild(caixa(outra ? 'Esse valor não existe na tabela da reputação que você marcou, mas existe na ' + (outra === 'vermelha' ? 'laranja ou vermelha' : outra) + ' (faixa ' + F.rotuloFaixas(F.pesosDe(preco, cobrado, outra)) + '). Veja qual era a sua cor no dia da venda.'
          : 'Esse valor não aparece na tabela para este preço. Isso acontece quando a venda teve cupom, mais de uma unidade, produto usado, Flex ou envio próprio.'));
      }
    }
    if (vol > peso) {
      var alvo = F.PESOS[F.linha(peso)], aMax = Math.floor(alvo * 6000 / (c * l) * 10) / 10, novo = F.custo(preco, peso, rep);
      if (novo < certo && aMax >= 1) dicas.appendChild(caixa('A caixa está pesando mais do que o produto. Com até ' + String(aMax).replace('.', ',') + ' cm de altura, no mesmo comprimento e largura, o frete cai para ' + brl(novo) + ': ' + brl(certo - novo) + ' a menos por venda.'));
    }
    var m = F.precoMelhor(preco, vale, rep, com);
    if (m) dicas.appendChild(caixa('Neste preço você passou de um degrau da tabela. A ' + brl(m.preco) + ' sobram ' + brl(m.ganho) + ' a mais por venda, com comissão de ' + String(Math.round(com * 1000) / 10).replace('.', ',') + '%.'));
  }

  $('form-frete').addEventListener('input', calcular);
  $('form-frete').addEventListener('submit', function (e) { e.preventDefault(); });
  $('copiar').addEventListener('click', function () {
    var t = $('texto'), ok = function () { $('copiado').textContent = 'Copiado. Cole no atendimento da venda e complete o número.'; };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t.value).then(ok, function () { t.select(); });
    else { t.select(); document.execCommand('copy'); ok(); }
  });
  calcular();
})();
