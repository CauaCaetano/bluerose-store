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
  // Abre a conta da nota complementar em outra aba. Vão só valores e o número da nota, depois do #, que não é enviado ao servidor.
  function linkComp(x) {
    var n = function (k) { return N.cent(Number(k) || 0).toFixed(2).replace('.', ','); }, c = N.causa(x.nota.partes, x.dif), P = x.nota.partes || {};
    var foi = function (k, na) { return c.indexOf(k) >= 0 ? [k + '=' + n((Number(na) || 0) + P[k])] : []; };
    return '/guias-seller/nota-complementar-de-valor-mercado-livre-2027#' + ['pago=' + n(x.pago), 'nota=' + n(x.total), 'freteNota=' + n(x.nota.vFrete), 'jurosNota=' + n(x.nota.vOutro)].concat(foi('frete', x.nota.vFrete), foi('juros', x.nota.vOutro), ['numero=' + encodeURIComponent(x.nota.numero), 'serie=' + encodeURIComponent(x.nota.serie || '')]).join('&');
  }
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
  var notas = [], digitado = {}, ruins = 0, doRel = [], relInfo = null, avisoRel = '';
  var ONDE = 'Baixe em Faturamento, Conciliação, Gerar relatório, Por vendas.';
  var leitor;
  function leitorPlanilha() { // o leitor de .xlsx e .csv é o mesmo do Auditor e só carrega quando precisa
    return leitor || (leitor = new Promise(function (ok, erro) { var s = el('script', { src: '/auditor-margem/js/auditor.js?v=9' }); s.onload = function () { ok(window.AuditorMargem); }; s.onerror = function () { leitor = null; erro(new Error('Não deu para abrir a planilha agora. Tente de novo.')); }; document.head.appendChild(s); }));
  }
  async function abrirPlanilha(arq) {
    var a = await leitorPlanilha(), r = N.lerConciliacao((await a.lerArquivo(arq)).planilhas);
    if (!r) { avisoRel = 'Esta planilha não é o relatório de conciliação do Mercado Livre. ' + ONDE; return; }
    if (r.semNota) { avisoRel = 'O relatório abriu, mas não tem as colunas da nota fiscal. ' + ONDE; return; }
    doRel = doRel.concat(r.linhas); relInfo = relInfo || { vendas: 0, sem: 0 }; relInfo.vendas += r.vendas; relInfo.sem += r.vendasSemNota;
    r.notas.forEach(function (n) { if (!notas.some(function (o) { return n.chave ? o.chave === n.chave : o.numero === n.numero; })) notas.push(n); });
    if (!r.notas.length && r.vendas) avisoRel = 'O relatório tem o valor pago, mas não o valor das notas. Coloque aqui também os XML para comparar.';
  }
  function st(t, erro) { var s = $('x-status'); s.textContent = t; s.classList.toggle('erro', !!erro); }
  async function abrir(arqs) {
    st('Lendo no seu aparelho…'); ruins = 0; avisoRel = '';
    for (var i = 0; i < arqs.length; i++) {
      if (/\.(xlsx|xls|csv)$/i.test(arqs[i].name)) { try { if (arqs[i].size > 3e7) throw new Error('A planilha é grande demais. Gere um período menor.'); await abrirPlanilha(arqs[i]); } catch (e) { avisoRel = e && e.message || 'Não deu para abrir a planilha.'; } continue; }
      try {
        if (arqs[i].size > 3e6) throw 0;
        var d = new DOMParser().parseFromString(await arqs[i].text(), 'application/xml'), n = d.getElementsByTagName('parsererror').length ? null : N.lerNota(d);
        if (!n) throw 0;
        notas = notas.filter(function (o) { return !(o.relatorio && n.finalidade !== '2' && (o.chave ? o.chave === n.chave : o.numero === n.numero)); }); // o XML vale mais que o relatório
        if (!notas.some(function (o) { return o.chave === n.chave && n.chave; })) notas.push(n);
      } catch (e) { ruins++; }
    }
    desenhar();
  }
  var FALTOU = { frete: 'o frete pago pelo comprador', juros: 'os juros do parcelamento', campanha: 'o desconto da campanha do Mercado Livre', desconto: 'o seu desconto' };
  function junta(l) { return l.length > 1 ? l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1] : l[0]; }
  function motivo(x) { var c = N.causa(x.nota.partes, x.dif); return c.length ? 'Esqueceu ' + junta(c.map(function (k) { return FALTOU[k]; })) + '.' : ''; }
  function desenhar() {
    var r = N.conferir(notas, N.lerColadas($('coladas').value).concat(doRel), digitado), corpo = $('x-corpo'), it = r.itens, max = pro ? 2000 : LIMITE; corpo.textContent = '';
    $('x-res').hidden = !notas.length;
    var cont = { igual: 0, menor: 0, maior: 0, sem: 0 }; it.forEach(function (x) { cont[x.estado]++; });
    var info = relInfo ? ' O relatório tem ' + relInfo.vendas + (relInfo.vendas === 1 ? ' venda' : ' vendas') + (relInfo.sem ? ', ' + relInfo.sem + ' sem nota informada.' : '.') : '';
    st(avisoRel ? avisoRel : (notas.length ? notas.length + (notas.length === 1 ? ' nota lida.' : ' notas lidas.') : 'Nenhuma nota lida.') + (ruins ? ' ' + ruins + (ruins === 1 ? ' arquivo não é' : ' arquivos não são') + ' XML de nota fiscal.' : '') + info, !!avisoRel || !notas.length);
    it.sort(function (a, b) { var o = { menor: 0, maior: 0, sem: 1, igual: 2 }; return o[a.estado] - o[b.estado] || Math.abs(b.dif || 0) - Math.abs(a.dif || 0); });
    it.slice(0, max).forEach(function (x) {
      var k = x.nota.chave || x.nota.numero, inp = el('input', { type: 'text', inputmode: 'decimal', value: x.pago ? x.pago.toFixed(2).replace('.', ',') : '', placeholder: '0,00', 'aria-label': 'Valor pago pelo comprador na nota ' + x.nota.numero });
      inp.addEventListener('change', function () { digitado[k] = N.num(inp.value); desenhar(); });
      var q = { igual: 'Bateu', menor: 'Faltam ' + brl(x.falta), maior: 'Passou ' + brl(x.dif || 0), sem: 'Falta o valor pago' }[x.estado];
      corpo.appendChild(el('tr', {}, [el('th', { scope: 'row' }, ['Nota ' + (x.nota.numero || '?'), el('small', { text: x.nota.data.split('-').reverse().join('/') })]),
        el('td', { 'data-r': 'Valor da nota' }, [brl(x.total), x.nota.complemento ? el('small', { text: 'já com a complementar' }) : null, x.comImposto ? el('small', { text: 'com IBS e CBS' }) : null, x.cedo ? el('small', { text: 'O total saiu com IBS e CBS. Até 28/02/2027 eles ficam fora do valor a pagar.' }) : null]), el('td', { 'data-r': 'Comprador pagou' }, inp), el('td', { 'data-r': 'Resultado', class: 'nf-' + x.estado }, el('span', {}, [q, motivo(x) ? el('small', { text: motivo(x) }) : null, x.estado === 'menor' && x.nota.numero ? el('a', { class: 'nf-comp', target: '_blank', rel: 'noopener', href: linkComp(x), text: 'O que preencher na complementar' }) : null]))]));
    });
    $('x-resumo').textContent = cont.menor + cont.maior ? (cont.menor + cont.maior) + (cont.menor + cont.maior === 1 ? ' nota não bate' : ' notas não batem') + ' com o que o comprador pagou.' + (cont.sem ? ' ' + cont.sem + ' ainda sem o valor pago.' : '')
      : cont.sem ? 'Agora diga quanto o comprador pagou em cada venda: digite na lista ou cole as duas colunas do Excel acima.' : 'Todas batem com o que o comprador pagou.';
    var vezes = {}; it.forEach(function (x) { N.causa(x.nota.partes, x.dif).forEach(function (k) { vezes[k] = (vezes[k] || 0) + 1; }); });
    var top = Object.keys(vezes).sort(function (a, b) { return vezes[b] - vezes[a]; }), pq = $('x-causa'); pq.hidden = !top.length;
    if (top.length) pq.textContent = 'O que o seu emissor está esquecendo: ' + junta(top.map(function (k) { return FALTOU[k].replace(/^os? /, '') + ' (' + vezes[k] + (vezes[k] === 1 ? ' nota)' : ' notas)'); })) + '. Peça para ajustarem isso antes de 1º de janeiro.';
    if (new Date() >= new Date(2027, 0, 1)) pq.textContent = pq.textContent.replace(' antes de 1º de janeiro', '');
    $('x-tarifas').hidden = !relInfo;
    $('x-orfa').hidden = !r.complementaresSemOriginal.length; $('x-orfa').textContent = r.complementaresSemOriginal.length + ' nota(s) complementar(es) sem a nota original na lista. Coloque o XML da original para somar as duas.';
    $('x-limite').hidden = it.length <= max; if (it.length > max) $('x-limite-t').textContent = 'De graça a lista mostra as ' + LIMITE + ' primeiras, começando pela maior diferença. Você colocou ' + it.length + ' notas.';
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
  $('x-limpar').addEventListener('click', function () { notas = []; digitado = {}; ruins = 0; doRel = []; relInfo = null; avisoRel = ''; $('coladas').value = ''; desenhar(); st(''); });
  $('x-exemplo').addEventListener('click', function () {
    notas = []; digitado = {}; doRel = []; relInfo = null;
    st('Abrindo o exemplo…');
    Promise.all(['1', '2', '3'].map(function (n) { return fetch('exemplos/nota-exemplo-' + n + '.xml').then(function (r) { if (!r.ok) throw 0; return r.text(); }); })).then(function (l) {
      $('coladas').value = '2000009876540001\t129,90\n2000009876540002\t84,40\n2000009876540003\t59,90';
      return abrir(l.map(function (x, i) { return new File([x], i + '.xml'); }));
    }).catch(function () { st('Não deu para abrir o exemplo agora.', true); });
  });
  $('x-exemplo-rel').addEventListener('click', function () {
    st('Abrindo o exemplo…'); notas = []; digitado = {}; doRel = []; relInfo = null; $('coladas').value = '';
    fetch('exemplos/conciliacao-exemplo.csv').then(function (r) { if (!r.ok) throw 0; return r.text(); }).then(function (x) { return abrir([new File([x], 'conciliacao-exemplo.csv')]); }).catch(function () { st('Não deu para abrir o exemplo agora.', true); });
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
