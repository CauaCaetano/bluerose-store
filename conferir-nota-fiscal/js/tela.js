/* Tela do conferidor de nota. Os XML são lidos aqui e somem ao fechar a aba. Só a consulta "tem assinatura do Auditor?" sai daqui, e só quando a pessoa pede. */
(function () {
  'use strict';
  var N = window.NotaMarketplace, $ = function (i) { return document.getElementById(i); }; if (!N) return;
  var LIMITE = 20, pro = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && /[?&]pro=1/.test(location.search);
  function brl(v) { return (v < 0 ? '-' : '') + 'R$\u00a0' + Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function el(t, a, f) { var e = document.createElement(t); Object.keys(a || {}).forEach(function (k) { if (k === 'text') e.textContent = a[k]; else if (k === 'class') e.className = a[k]; else e.setAttribute(k, a[k]); }); [].concat(f || []).forEach(function (x) { if (x != null) e.appendChild(typeof x === 'string' ? document.createTextNode(x) : x); }); return e; }
  function v(id) { return N.num($(id).value); }

  // ---------- 1. uma venda
  var canal = 'ml', mexeuComissao = false;
  function trocar(c) {
    canal = c;
    ['ml', 'shopee'].forEach(function (x) { $('aba-' + x).setAttribute('aria-pressed', String(x === c)); });
    document.querySelectorAll('[data-canal]').forEach(function (e) { e.hidden = e.getAttribute('data-canal') !== c; });
    calcular();
  }
  var ENVIO = {
    trava: 'Nesse envio, uma diferença pequena passa e o Mercado Livre pede uma nota complementar até o fim do mês. Diferença maior trava a etiqueta até você corrigir. O Mercado Livre não publica qual é o limite.',
    segue: 'Nesse envio o pacote sai, e o Mercado Livre pede a nota complementar até o fim do mês.'
  };
  function calcular() {
    var qtd = Math.max(1, Math.round(v('qtd')) || 1), preco = v('preco'), prod = N.cent(preco * qtd), r;
    if (canal === 'shopee' && !mexeuComissao) $('comissao').value = N.comissaoShopee(preco, qtd).toFixed(2).replace('.', ',');
    r = canal === 'ml' ? N.notaML({ produtos: prod, descontos: v('desc'), frete: v('frete'), acrescimo: v('acresc') })
      : N.notaShopee({ produtos: prod, cupomLoja: v('cupom-loja'), cupons: v('cupons'), pix: v('pix'), incentivos: v('incentivos'), comissao: v('comissao'), frete: v('frete'), acrescimo: v('acresc') });
    var bom = prod > 0 && r.vNF >= 0;
    $('r-valor').textContent = bom ? brl(r.vNF) : 'R$\u00a00,00';
    var tb = $('r-campos'); tb.textContent = '';
    [['Produtos', 'vProd', r.vProd, ''], ['Descontos', 'vDesc', r.vDesc, '− '], ['Frete pago pelo comprador', 'vFrete', r.vFrete, '+ '], ['Acréscimo do parcelamento', 'vOutro', r.vOutro, '+ ']].forEach(function (l) {
      tb.appendChild(el('tr', {}, [el('th', { scope: 'row' }, [l[0], el('small', { text: l[1] })]), el('td', { text: l[3] + brl(l[2]) })]));
    });
    var ex = $('r-excedente'); ex.hidden = !(canal === 'shopee' && r.excedente > 0);
    if (!ex.hidden) ex.textContent = 'Os cupons e descontos da plataforma passaram da comissão em ' + brl(r.excedente) + '. Essa parte é paga pela Shopee e não entra como desconto na nota.';
    var saiu = v('saiu'), av = $('r-aviso'); av.className = 'nf-aviso'; av.textContent = '';
    if (!bom) { av.textContent = prod > 0 ? 'Os descontos ficaram maiores que o valor da venda. Confira os números.' : 'Coloque o preço do produto para ver a conta.'; return; }
    if (!saiu) { av.textContent = 'Já emitiu essa nota? Coloque o valor dela no campo ao lado para ver se bate.'; return; }
    var c = N.comparar(saiu, r.vNF), env = canal === 'ml' ? ' ' + ENVIO[$('envio').value] : '';
    if (c.estado === 'igual') { av.classList.add('ok'); av.textContent = 'Bateu. A nota está com o valor certo.'; }
    else if (c.estado === 'menor') { av.classList.add('ruim'); av.textContent = 'Faltam ' + brl(c.falta) + ' na nota. Esse é o valor da nota complementar.' + env; }
    else { av.classList.add('ruim'); av.textContent = 'A nota passou ' + brl(c.dif) + ' do valor certo. Nota complementar só aumenta valor, então veja com o seu contador o cancelamento e a emissão de outra.' + (canal === 'ml' && $('envio').value === 'trava' ? ' Diferença acima do limite do Mercado Livre trava a etiqueta.' : ''); }
  }
  $('aba-ml').addEventListener('click', function () { trocar('ml'); }); $('aba-shopee').addEventListener('click', function () { trocar('shopee'); });
  $('form-uma').addEventListener('input', function (e) { if (e.target.id === 'comissao') mexeuComissao = e.target.value.trim() !== ''; calcular(); });
  $('form-uma').addEventListener('submit', function (e) { e.preventDefault(); });

  // ---------- 2. várias notas
  var notas = [], digitado = {}, ruins = 0;
  function st(t, erro) { var s = $('x-status'); s.textContent = t; s.classList.toggle('erro', !!erro); }
  async function abrir(arqs) {
    st('Lendo no seu aparelho…'); ruins = 0;
    for (var i = 0; i < arqs.length; i++) {
      try {
        if (arqs[i].size > 3e6) throw 0;
        var d = new DOMParser().parseFromString(await arqs[i].text(), 'application/xml'), n = d.getElementsByTagName('parsererror').length ? null : N.lerNota(d);
        if (!n) throw 0;
        if (!notas.some(function (o) { return o.chave === n.chave && n.chave; })) notas.push(n);
      } catch (e) { ruins++; }
    }
    desenhar();
  }
  function desenhar() {
    var r = N.conferir(notas, N.lerColadas($('coladas').value), digitado), corpo = $('x-corpo'), it = r.itens, max = pro ? 2000 : LIMITE; corpo.textContent = '';
    $('x-res').hidden = !notas.length;
    var cont = { igual: 0, menor: 0, maior: 0, sem: 0 }; it.slice(0, max).forEach(function (x) { cont[x.estado]++; });
    st((notas.length ? notas.length + (notas.length === 1 ? ' nota lida.' : ' notas lidas.') : 'Nenhuma nota lida.') + (ruins ? ' ' + ruins + (ruins === 1 ? ' arquivo não é' : ' arquivos não são') + ' XML de nota fiscal.' : ''), !notas.length);
    it.sort(function (a, b) { var o = { menor: 0, maior: 0, sem: 1, igual: 2 }; return o[a.estado] - o[b.estado] || Math.abs(b.dif || 0) - Math.abs(a.dif || 0); });
    it.slice(0, max).forEach(function (x) {
      var k = x.nota.chave || x.nota.numero, inp = el('input', { type: 'text', inputmode: 'decimal', value: x.pago ? x.pago.toFixed(2).replace('.', ',') : '', placeholder: '0,00', 'aria-label': 'Valor pago pelo comprador na nota ' + x.nota.numero });
      inp.addEventListener('change', function () { digitado[k] = N.num(inp.value); desenhar(); });
      var q = { igual: 'Bateu', menor: 'Faltam ' + brl(x.falta), maior: 'Passou ' + brl(x.dif || 0), sem: 'Falta o valor pago' }[x.estado];
      corpo.appendChild(el('tr', {}, [el('th', { scope: 'row' }, ['Nota ' + (x.nota.numero || '?'), el('small', { text: x.nota.data.split('-').reverse().join('/') })]),
        el('td', { 'data-r': 'Valor da nota' }, [brl(x.total), x.nota.complemento ? el('small', { text: 'já com a complementar' }) : null, x.comImposto ? el('small', { text: 'com IBS e CBS' }) : null, x.cedo ? el('small', { text: 'O total saiu com IBS e CBS. Até 28/02/2027 eles ficam fora do valor a pagar.' }) : null]), el('td', { 'data-r': 'Comprador pagou' }, inp), el('td', { 'data-r': 'Resultado', class: 'nf-' + x.estado, text: q })]));
    });
    $('x-resumo').textContent = cont.menor + cont.maior ? (cont.menor + cont.maior) + (cont.menor + cont.maior === 1 ? ' nota não bate' : ' notas não batem') + ' com o que o comprador pagou.' + (cont.sem ? ' ' + cont.sem + ' ainda sem o valor pago.' : '')
      : cont.sem ? 'Agora diga quanto o comprador pagou em cada venda: digite na lista ou cole as duas colunas do Excel acima.' : 'Todas batem com o que o comprador pagou.';
    $('x-orfa').hidden = !r.complementaresSemOriginal.length; $('x-orfa').textContent = r.complementaresSemOriginal.length + ' nota(s) complementar(es) sem a nota original na lista. Coloque o XML da original para somar as duas.';
    $('x-limite').hidden = it.length <= max; if (it.length > max) $('x-limite-t').textContent = 'De graça a lista mostra ' + LIMITE + ' notas por vez. Você colocou ' + it.length + '.';
    baixavel = it.slice(0, max);
  }
  var baixavel = [], t;
  $('xmls').addEventListener('change', function () { var a = [].slice.call(this.files); this.value = ''; if (a.length) abrir(a); });
  var drop = $('soltar');
  ['dragenter', 'dragover'].forEach(function (n) { drop.addEventListener(n, function (e) { e.preventDefault(); drop.classList.add('sobre'); }); });
  ['dragleave', 'drop'].forEach(function (n) { drop.addEventListener(n, function (e) { e.preventDefault(); drop.classList.remove('sobre'); }); });
  drop.addEventListener('drop', function (e) { var a = [].slice.call(e.dataTransfer.files); if (a.length) abrir(a); });
  window.addEventListener('dragover', function (e) { e.preventDefault(); }); window.addEventListener('drop', function (e) { e.preventDefault(); });
  $('coladas').addEventListener('input', function () { clearTimeout(t); t = setTimeout(desenhar, 350); });
  $('x-limpar').addEventListener('click', function () { notas = []; digitado = {}; ruins = 0; $('coladas').value = ''; desenhar(); st(''); });
  $('x-exemplo').addEventListener('click', function () {
    st('Abrindo o exemplo…');
    Promise.all(['1', '2', '3'].map(function (n) { return fetch('exemplos/nota-exemplo-' + n + '.xml').then(function (r) { if (!r.ok) throw 0; return r.text(); }); })).then(function (l) {
      $('coladas').value = '2000009876540001\t129,90\n2000009876540002\t84,40\n2000009876540003\t59,90';
      return abrir(l.map(function (x, i) { return new File([x], i + '.xml'); }));
    }).catch(function () { st('Não deu para abrir o exemplo agora.', true); });
  });
  function cel(x) { x = String(x == null ? '' : x); if (/^[=+@-]/.test(x) && !/^-?[\d.,]+$/.test(x)) x = "'" + x; return /[;"\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; }
  $('x-baixar').addEventListener('click', function () {
    var f = function (n) { return n == null ? '' : n.toFixed(2).replace('.', ','); };
    var l = [['Nota', 'Série', 'Data', 'Chave', 'Valor da nota', 'Comprador pagou', 'Diferença', 'Valor da complementar', 'Resultado']].concat(baixavel.map(function (x) { return [x.nota.numero, x.nota.serie, x.nota.data, x.nota.chave ? 'chave ' + x.nota.chave : '', f(x.total), f(x.pago), f(x.dif), x.falta ? f(x.falta) : '', { igual: 'Bateu', menor: 'Nota menor', maior: 'Nota maior', sem: 'Sem valor pago' }[x.estado]]; }));
    var u = URL.createObjectURL(new Blob(['\ufeff' + l.map(function (r) { return r.map(cel).join(';'); }).join('\r\n')], { type: 'text/csv;charset=utf-8' })), a = el('a', { href: u, download: 'notas-conferidas.csv' });
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(u); a.remove(); }, 500);
  });
  // sem limite: quem assina o Auditor de Margem
  $('x-assinante').addEventListener('click', function () {
    var b = this, m = $('x-assinante-m'), C = window.BR_CONTA; if (!C) { m.textContent = 'Recarregue a página e tente de novo.'; return; }
    b.disabled = true; m.textContent = 'Conferindo a sua assinatura…';
    C.exigirLogin('Entre com a conta que assina o Auditor de Margem. As suas notas não são enviadas.').then(function () { return C.sb(); }).then(function (c) { return c.rpc('auditor_margem_acesso'); }).then(function (r) {
      if (r.error) throw r.error;
      if (r.data && r.data.ativo === true) { pro = true; m.textContent = ''; desenhar(); } else m.textContent = 'Essa conta ainda não assina o Auditor de Margem.';
    }).catch(function (e) { m.textContent = (e && e.message) || 'Não consegui conferir agora. Tente de novo em instantes.'; }).then(function () { b.disabled = false; });
  });
  trocar('ml');
})();
