(function (root) {
  'use strict';
  function cent(n) { return Math.round(n * 100) / 100 || 0; }
  function num(s) { s = String(s == null ? '' : s).replace(/[^\d,.-]/g, ''); if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); return parseFloat(s) || 0; }
  // Quanto falta na nota e em qual campo vai. Só soma: nota acima do pago não se resolve com complementar.
  function complementar(o) {
    var falta = cent(o.pago - o.nota); if (falta <= 0) return { caso: falta < 0 ? 'passou' : 'certa', falta: falta };
    var frete = cent(Math.max(0, (o.frete || 0) - (o.freteNota || 0))), juros = cent(Math.max(0, (o.juros || 0) - (o.jurosNota || 0))), produto = cent(falta - frete - juros);
    return { caso: produto < 0 ? 'nao-fecha' : 'falta', falta: falta, frete: frete, juros: juros, produto: produto };
  }
  var API = { complementar: complementar, num: num };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }
  var f = document.getElementById('compl'); if (!f) return;
  var r = document.getElementById('compl-r'), E = f.elements;
  function R(n) { return 'R$\u00a0' + n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function p(t, tag, pai) { var e = document.createElement(tag || 'p'); e.textContent = t; (pai || r).appendChild(e); return e; }
  // Vindo do conferidor, os valores chegam depois do # e nunca saem do aparelho.
  location.hash.slice(1).split('&').forEach(function (q) { var i = q.indexOf('='), k = q.slice(0, i); if (i > 0 && ['pago', 'nota', 'frete', 'juros', 'freteNota', 'jurosNota', 'numero', 'serie'].indexOf(k) >= 0) try { E[k].value = decodeURIComponent(q.slice(i + 1)).replace(/[^\d,.]/g, '').slice(0, 12); } catch (e) { void e; } });
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); r.textContent = ''; r.hidden = false; [E.pago, E.nota].forEach(function (c) { c.removeAttribute('aria-invalid'); });
    var o = {}; ['pago', 'nota', 'frete', 'freteNota', 'juros', 'jurosNota'].forEach(function (k) { o[k] = num(E[k].value); });
    var ruim = !(o.pago > 0) ? E.pago : !(o.nota > 0) ? E.nota : null;
    if (ruim) { p('Escreva o que o comprador pagou e o total da nota.'); ruim.setAttribute('aria-invalid', 'true'); ruim.focus(); return; }
    var c = complementar(o);
    if (c.caso === 'certa') { p('A nota bate. Não precisa de complementar.', 'h3'); return; }
    if (c.caso === 'passou') { p('A nota passou ' + R(-c.falta) + ' do que foi pago', 'h3'); p('A complementar só soma, então ela não resolve. Se a mercadoria ainda não saiu e o prazo da Sefaz está aberto, cancele e emita outra com o valor certo. Fora disso, fale com o contador.'); return; }
    if (c.caso === 'nao-fecha') { p('O frete e os juros que faltam passam da diferença', 'h3'); p('Faltam ' + R(c.falta) + ' na nota, mas só de frete e juros seriam ' + R(cent(c.frete + c.juros)) + '. O produto saiu mais alto ou um desconto ficou de fora. Confira os campos da nota. Se for isso mesmo, veja com o contador se dá para cancelar e emitir outra.'); return; }
    p('Faltam ' + R(c.falta) + ' na nota', 'h3');
    if (c.produto && !o.frete && !o.juros) p('Se faltou frete ou juros do parcelamento, preencha esses campos acima. Assim a diferença não vai toda para o produto.');
    var ul = document.createElement('ul'); r.appendChild(ul);
    [['Valor do produto', c.produto], ['Valor do frete', c.frete], ['Outras despesas', c.juros]].forEach(function (l) { p(l[0] + ': ' + R(l[1]), 'li', ul); });
    p('Quantidade: 0, para o estoque não baixar duas vezes', 'li', ul);
    p(E.regime.value === 'n' ? 'O total da complementar tem de dar ' + R(c.falta) + '. Até 28 de fevereiro de 2027, IBS e CBS aparecem na nota e não somam. A partir de 1º de março eles somam, então o emissor precisa tirar os dois de dentro desse valor.' : 'No Simples e no MEI, vai a diferença direta, sem separar imposto. O total tem de dar ' + R(c.falta) + ', sem arredondar.');
    var mot = [c.produto && 'preço do produto', c.frete && 'frete', c.juros && 'acréscimo do parcelamento'].filter(Boolean), v = function (n, vazio) { return E[n].value.trim() || vazio; };
    p('Texto para as informações complementares:');
    var t = document.createElement('textarea'); t.rows = 6; t.readOnly = true; t.setAttribute('aria-label', 'Texto para as informações complementares'); r.appendChild(t);
    t.value = 'Nota fiscal complementar de valor (' + mot.join(', ').replace(/, ([^,]*)$/, ' e $1') + '), no total de ' + R(c.falta).replace('\u00a0', ' ') + ', referente à NF-e nº ' + v('numero', '____') + ', série ' + v('serie', '__') + ', do pedido ' + v('pedido', '____') + '. Chave da nota original: ' + v('chave', '[44 números]') + '.';
    var b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-primary'; b.textContent = 'Copiar o texto'; r.appendChild(b);
    b.addEventListener('click', function () { t.select(); (navigator.clipboard ? navigator.clipboard.writeText(t.value) : Promise.reject()).catch(function () { document.execCommand('copy'); }).then(function () { b.textContent = 'Copiado'; }); });
    r.scrollIntoView({ block: 'nearest' });
  });
})(typeof window !== 'undefined' ? window : globalThis);
