/* Conferidor da cobrança adicional de frete da Shopee. Regra (artigos 3305 e 4478 da Shopee): vale o maior entre o peso do pacote e C x L x A / 6000. Nada sai do aparelho. */
(function (root) {
  'use strict';
  function num(s) { s = String(s == null ? '' : s).replace(/[^\d,.]/g, ''); if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); var n = Number(s); return s && isFinite(n) ? n : NaN; }
  function medidas(s) { var p = String(s || '').replace(/cm/gi, ' ').split(/[x×*\/;]|\s+/i).filter(function (t) { return /\d/.test(t); }).map(num); return p.length === 3 && p.every(function (n) { return n > 0; }) ? p : null; }
  function peso(kg, m) { var cub = m ? m[0] * m[1] * m[2] / 6000 : 0; return { bruto: kg, cubado: cub, vale: Math.max(kg, cub), porVolume: cub > kg }; }
  function conferir(d) {
    var real = peso(d.kgReal, d.medReal), cad = peso(d.kgCad, d.medCad), dif = real.vale - cad.vale;
    return { real: real, cad: cad, caso: dif > 0.0005 ? 'cadastro-menor' : 'contestar', soma: d.medReal ? d.medReal[0] + d.medReal[1] + d.medReal[2] : 0 };
  }
  function kg(n) { return n.toLocaleString('pt-BR', { maximumFractionDigits: 3 }) + ' kg'; }
  function mensagem(d, r) {
    return 'Olá. Quero contestar uma cobrança adicional de frete.' + (d.pedido ? '\nPedido: ' + d.pedido : '\nPedido: (coloque o número)') + (d.valor > 0 ? '\nValor descontado: R$ ' + d.valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '') +
      '\nPacote fechado: ' + kg(d.kgReal) + (d.medReal ? ', ' + d.medReal.join(' x ').replace(/\./g, ',') + ' cm' : '') + '. Peso que vale para o frete: ' + kg(r.real.vale) + '.\nNo anúncio está cadastrado: ' + kg(r.cad.vale) + '.\nO pacote não passa do que foi cadastrado. Peço a revisão da medição e a devolução do valor. Seguem as fotos do pacote na balança e com a fita métrica.';
  }
  var API = { num: num, medidas: medidas, peso: peso, conferir: conferir, mensagem: mensagem };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }
  var f = document.getElementById('peso-shopee'); if (!f) return;
  var r = document.getElementById('peso-resposta'), E = f.elements;
  function p(t, tag) { var e = document.createElement(tag || 'p'); e.textContent = t; return e; }
  function erro(c, t) { r.appendChild(p(t)); c.setAttribute('aria-invalid', 'true'); c.focus(); }
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.textContent = ''; r.hidden = false;
    [].forEach.call(f.querySelectorAll('[aria-invalid]'), function (c) { c.removeAttribute('aria-invalid'); });
    var d = { kgReal: num(E.kgReal.value), kgCad: num(E.kgCad.value), medReal: medidas(E.medReal.value), medCad: medidas(E.medCad.value), pedido: E.pedido.value.trim(), valor: num(E.valor.value) };
    if (!(d.kgReal > 0)) return erro(E.kgReal, 'Escreva o peso do pacote fechado, em kg. Exemplo: 0,8');
    if (!d.medReal) return erro(E.medReal, 'Escreva as três medidas do pacote. Exemplo: 30 x 20 x 10');
    if (!(d.kgCad > 0)) return erro(E.kgCad, 'Escreva o peso que está no anúncio, em kg.');
    if (!d.medCad) return erro(E.medCad, 'Escreva as três medidas que estão no anúncio.');
    var c = conferir(d);
    if (c.caso === 'contestar') {
      r.appendChild(p('Vale contestar', 'h3'));
      r.appendChild(p('Para o frete, o seu pacote conta como ' + kg(c.real.vale) + ' e o anúncio diz ' + kg(c.cad.vale) + '. Ele não passa do cadastro. Copie o texto e anexe as fotos.'));
      var t = document.createElement('textarea'); t.readOnly = true; t.rows = 9; t.value = mensagem(d, c); t.setAttribute('aria-label', 'Texto para a Shopee'); r.appendChild(t);
      var b = p('Copiar o texto', 'button'); b.type = 'button'; b.className = 'btn btn-primary'; b.addEventListener('click', function () {
        function ok() { b.textContent = 'Copiado'; } function manual() { t.focus(); t.select(); try { if (document.execCommand('copy')) ok(); } catch (x) {} }
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t.value).then(ok, manual); else manual();
      }); r.appendChild(b);
    } else {
      r.appendChild(p('O cadastro está menor que o pacote', 'h3'));
      r.appendChild(p('Para o frete, o seu pacote conta como ' + kg(c.real.vale) + (c.real.porVolume ? ', pelo tamanho,' : '') + ' e o anúncio diz ' + kg(c.cad.vale) + '. Se isso muda a faixa de peso, a cobrança procede.'));
      r.appendChild(p('Corrija o anúncio hoje, com o pacote já embalado. As próximas vendas saem com o frete certo.'));
      if (c.real.porVolume) r.appendChild(p('Quem está pesando é a caixa. Uma embalagem menor baixa esse número.'));
    }
    if (c.soma > 200) r.appendChild(p('As três medidas somam ' + c.soma.toLocaleString('pt-BR') + ' cm. Nos Correios, o limite é 200 cm.'));
    r.scrollIntoView({ block: 'nearest' });
  });
})(typeof window !== 'undefined' ? window : globalThis);
