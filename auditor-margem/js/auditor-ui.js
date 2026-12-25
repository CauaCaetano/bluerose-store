/*
 * Interface do Auditor de Margem. Só lê o arquivo escolhido, mostra o resultado e gera downloads locais.
 * A planilha nunca sai do navegador. A lista de reclamações e os custos ficam no localStorage, só quando a pessoa marca.
 * A única conexão externa (permitida pela CSP, só para supabase.co) é o login e a
 * consulta "esta conta tem assinatura ativa?" (RPC auditor_margem_acesso), feita só quando a pessoa pede a versão completa.
 */
(function () {
  'use strict';
  var A = window.AuditorMargem, AC = window.AuditorAcompanhar, $ = function (id) { return document.getElementById(id); };
  if (!A || !AC) return;

  // Versão paga. A planilha é processada aqui no navegador, então esta trava é de produto (login + assinatura da conta,
  // checada no banco por RPC que só enxerga o próprio usuário), não uma proteção criptográfica. Nenhum segredo fica no front-end.
  // Para ver a versão completa durante o desenvolvimento: abrir em localhost com ?pro=1.
  var APP = 'auditor-margem', PRODUTO = 'a-sis-auditor-margem', PRECO = 39.9, PRODUTO_ANUAL = 'a-sis-auditor-margem-anual', PRECO_ANUAL = 399;
  var acesso = { ativo: false };
  function assinaturaAtiva() {
    return acesso.ativo || (/^(localhost|127.0.0.1)$/.test(location.hostname) && /[?&]pro=1(&|$)/.test(location.search));
  }
  function msg(t, erro) { var m = $('pago-msg'); if (!m) return; m.textContent = t; m.classList.toggle('erro', !!erro); }
  // pergunta ao banco se a conta logada tem assinatura (ou teste) valendo; falha de rede nunca libera
  function consultarAcesso() {
    return window.BR_CONTA.sb().then(ouvirConta).then(function (c) { return c.rpc('auditor_margem_acesso'); }).then(function (r) {
      if (r.error) throw r.error;
      acesso = r.data && r.data.ativo === true ? { ativo: true, status: r.data.status, ate: r.data.ate } : { ativo: false };
      return acesso;
    });
  }
  function trocarDono() {
    var s = window.BR_CONTA && window.BR_CONTA.sessao(), d = s && s.user && s.user.id;
    if (!d && assinaturaAtiva() && !acesso.ativo) d = 'teste-local';
    d = d || null; if (d === dono) return false;
    // havia uma conta aberta e ela mudou: some com tudo da tela e recarrega zerado, sem nada da pessoa anterior na memória
    if (dono) { dono = null; lista = []; estado.res = null; estado.custos = {}; ultimos = []; acesso = { ativo: false }; campo.value = ''; $('resultado').hidden = true; $('sec-acompanha').hidden = true; location.reload(); return true; }
    dono = d; AC.usar(d); lista = AC.lerLista(); estado.custos = {}; return false;
  }
  var ouvindo = false;
  // entrar ou sair nesta mesma aba também troca o dono (fora do retorno do Supabase, que não aceita chamada dentro dele)
  function ouvirConta(c) { if (!ouvindo) { ouvindo = true; c.auth.onAuthStateChange(function () { setTimeout(function () { if (!trocarDono()) desenharLista(); }, 0); }); } return c; }
  function liberarSePago() { if (trocarDono()) return; if (estado.res) { carregarCustos(); desenharMargem(); desenharPago(); conferirLista(); } desenharLista(); }
  // botão "ver versão completa": exige login, confere a assinatura; sem assinatura abre o teste grátis de 7 dias
  var ocupado = false;
  function verCompleto() {
    if (ocupado) return;
    passo('assinar');
    if (!window.BR_CONTA) { msg('Não consegui carregar a sua conta agora. Recarregue a página e tente de novo.', true); return; }
    ocupado = true; $('assinar').disabled = true; msg('Abrindo a sua conta…');
    window.BR_CONTA.exigirLogin('Para ver a versão completa do Auditor de Margem, entre ou crie a sua conta. A sua planilha não é enviada.')
      .then(function () { trocarDono(); msg('Conferindo a sua assinatura…'); return consultarAcesso(); })
      .then(function (a) {
        if (a.ativo) { msg(''); liberarSePago(); return; }
        msg('Sem assinatura ativa nesta conta. Escolha abaixo como começar: 7 dias grátis ou assinar agora.');
        return window.BR_CONTA.teste(APP, 'Auditor de Margem', PRECO, false, PRODUTO);
      })
      .catch(function (e) { msg((e && e.message) || 'Não consegui conferir a assinatura agora. Tente de novo em instantes.', true); })
      .then(function () { ocupado = false; var b = $('assinar'); if (b) b.disabled = false; });
  }
  // plano anual (R$ 399/ano): sem teste grátis, a assinatura começa no pagamento. Quem já tem o mensal também pode trocar.
  function verAnual() {
    if (ocupado) return;
    passo('assinar-anual');
    if (!window.BR_CONTA) { msg('Não consegui carregar a sua conta agora. Recarregue a página e tente de novo.', true); return; }
    ocupado = true; $('assinar-anual').disabled = true; msg('Abrindo a sua conta…');
    window.BR_CONTA.exigirLogin('Para assinar o plano anual do Auditor de Margem, entre ou crie a sua conta. A sua planilha não é enviada.')
      .then(function () { trocarDono(); msg(''); return window.BR_CONTA.teste(APP, 'Auditor de Margem (anual)', PRECO_ANUAL, true, PRODUTO_ANUAL); })
      .catch(function (e) { msg((e && e.message) || 'Não consegui abrir a assinatura agora. Tente de novo em instantes.', true); })
      .then(function () { ocupado = false; var b = $('assinar-anual'); if (b) b.disabled = false; });
  }
  // quem já entrou neste navegador tem a assinatura conferida sozinha (só se houver sessão guardada)
  function conferirSessaoGuardada() {
    if (!window.BR_CONTA || !window.BR_CONTA.sessao()) return;
    consultarAcesso().then(liberarSePago).catch(function () { /* sem rede: segue na versão grátis */ });
  }

  // a lista e os custos são da conta logada: sem conta, nada é lido nem mostrado
  var dono = null, lista = [], hoje = function () { return new Date().toLocaleDateString('sv-SE'); };
  var dataBR = function (d) { return String(d || '').split('-').reverse().join('/'); };
  var estado = { res: null, custos: {}, alvo: A.PADRAO.margemAlvo };

  function el(tag, attrs, filhos) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'class') e.className = attrs[k]; else if (k === 'text') e.textContent = attrs[k]; else e.setAttribute(k, attrs[k]);
    });
    [].concat(filhos || []).forEach(function (f) { if (f != null) e.appendChild(typeof f === 'string' ? document.createTextNode(f) : f); });
    return e;
  }
  function baixar(nome, conteudo, tipo) {
    var url = URL.createObjectURL(new Blob([conteudo], { type: tipo || 'text/plain;charset=utf-8' }));
    var a = el('a', { href: url, download: nome }); document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 500);
  }
  function parametros() {
    return { tetoML: Number($('teto-ml').value) || A.PADRAO.tetoML, extraShopee: Number($('teto-sp').value) || 0 };
  }

  // ---------------------------------------------------------------- entrada
  // conta o passo, uma vez por visita: só o nome do passo sai daqui, nada da planilha nem de quem usa
  var contados = {};
  function passo(n) {
    if (contados[n] || navigator.webdriver) return; contados[n] = 1;
    try { fetch('https://yihnfzwtkqdfnwziutqa.supabase.co/rest/v1/rpc/contar_pagina', { method: 'POST', keepalive: true,
      headers: { apikey: 'sb_publishable_nrMgwLCtiojWE-yWMeZK7g_iinpfY_5', Authorization: 'Bearer sb_publishable_nrMgwLCtiojWE-yWMeZK7g_iinpfY_5', 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_pagina: '/auditor-margem/passo-' + n, p_origem: '' }) }).catch(function () {}); } catch (e) { /* sem rede: segue */ }
  }
  var ultimos = [];
  async function processar(arquivos) {
    var status = $('status'); status.className = 'am-status'; status.textContent = 'Lendo no seu navegador…';
    var res = A.novoResultado(), par = parametros();
    for (var i = 0; i < arquivos.length; i++) {
      try {
        var lido = await A.lerArquivo(arquivos[i]);
        if (!A.analisarPlanilhas(lido.planilhas, arquivos[i].name, par, res)) res.erros.push(arquivos[i].name + ': não reconheci as colunas. Confira se é o relatório de vendas, de faturamento, de conciliação por vendas, de pedidos ou da carteira, do Mercado Livre ou da Shopee, sem edição.');
      } catch (e) { res.erros.push(arquivos[i].name + ': ' + (e && e.message ? e.message : 'não consegui abrir o arquivo.')); }
    }
    if (!res.arquivos.length) {
      status.className = 'am-status erro'; status.textContent = res.erros.join(' ') || 'Nenhum arquivo lido.';
      $('resultado').hidden = true; return;
    }
    A.finalizar(res); estado.res = res; estado.custos = {}; passo(/^exemplo-/.test(arquivos[0].name) ? 'exemplo' : 'planilha');
    var linhas = res.arquivos.reduce(function (s, a) { return s + a.linhas; }, 0);
    status.textContent = res.arquivos.length + ' arquivo(s) lido(s), ' + linhas.toLocaleString('pt-BR') + ' linhas.' + (res.erros.length ? ' Atenção: ' + res.erros.join(' ') : '');
    if (res.erros.length) status.className = 'am-status aviso';
    desenhar();
  }

  // ---------------------------------------------------------------- desenho
  function desenhar() {
    var res = estado.res; $('resultado').hidden = false; $('sec-prints').hidden = true;
    $('r-total').textContent = A.brl(res.totalAlta); $('r-conferir').textContent = A.brl(res.totalConferir);
    // sem nada comprovado, o zero não aparece em destaque
    var soConferir = !res.totalAlta && res.totalConferir > 0; $('r-total').hidden = $('r-total').previousElementSibling.hidden = soConferir; $('r-conferir').className = soConferir ? 'am-grande' : 'am-medio';
    $('r-sub').textContent = res.achados.length
      ? res.achados.length + (res.achados.length === 1 ? ' cobrança apontada.' : ' cobranças apontadas.') + (soConferir ? ' Confira o motivo de cada uma antes de reclamar.' : !res.totalConferir ? ' A própria planilha comprova.' : ' O primeiro valor a própria planilha comprova. O segundo depende de você conferir o motivo antes de reclamar.')
      : 'Nenhuma cobrança errada nas regras aplicadas a esta planilha. Se for o relatório de vendas, experimente também o de faturamento.';
    var ul = $('r-regras'); ul.textContent = '';
    Object.keys(res.porRegra).sort(function (a, b) { return res.porRegra[b].valor - res.porRegra[a].valor; }).forEach(function (k) {
      var r = res.porRegra[k];
      ul.appendChild(el('li', {}, [el('span', { text: r.rotulo }), el('b', { text: A.brl(r.valor) }), el('small', { text: r.n + (r.n === 1 ? ' caso' : ' casos') })]));
    });
    desenharMes(); desenharFora();
    if (trocarDono()) return;
    carregarCustos(); desenharMargem(); desenharPago(); conferirLista(); desenharLista();
    if (!estado.visto) { estado.visto = true; $('resultado').scrollIntoView({ block: 'start' }); }
  }

  function desenharMes() {
    var m = estado.res.mes, sec = $('sec-mes'), tb = $('mes-linhas'); sec.hidden = !m; tb.textContent = ''; if (!m) return;
    [['Você vendeu', m.vendas], ['Tarifas de venda', -m.tarifas], ['Frete', -m.frete], ['Custos fora das vendas', -m.fora], [m.outros > 0 ? 'Cancelamentos e outros descontos' : 'Outros créditos', -m.outros], ['Ficou para você', m.ficou]].forEach(function (l, i) {
      if (i && i < 5 && Math.abs(l[1]) < 0.05) return;
      tb.appendChild(el('tr', { class: i === 5 ? 'am-fecha' : '' }, [el('th', { scope: 'row', text: l[0] }), el('td', { class: 'n', text: A.brl(l[1]) }), el('td', { class: 'n', text: (Math.abs(l[1]) / m.vendas * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%' })]));
    });
  }
  var GUIA_FORA = { 'Estoque antigo no Full': ['full-mercado-livre-estoque-parado-custo-armazenagem-tempo', 'Ver quando ele começa a custar'], 'Envio ao Full fora do combinado': ['full-mercado-livre-cobranca-quantidade-diferente-envio', 'Conferir o valor'] };
  function desenharFora() {
    var res = estado.res, sec = $('sec-fora'), ul = $('fora-lista'), fat = res.vendas.reduce(function (s, v) { return s + (v.cancelada ? 0 : v.receita); }, 0);
    sec.hidden = !res.foraLista.length; ul.textContent = ''; if (sec.hidden) return;
    $('fora-total').textContent = A.brl(res.foraTotal);
    $('fora-sub').textContent = 'Está na fatura e não aparece no relatório de vendas.' + (fat > 0 ? ' Dá ' + (res.foraTotal / fat * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '% do que você vendeu nesta planilha.' : '') + ' São custos normais, que precisam entrar na conta do lucro.';
    res.foraLista.forEach(function (o) {
      var g = GUIA_FORA[o.nome];
      ul.appendChild(el('li', {}, [el('span', { text: o.nome }), el('b', { text: A.brl(o.valor) }), el('small', {}, [o.n + (o.n === 1 ? ' lançamento' : ' lançamentos')].concat(g ? ['. ', el('a', { href: '/guias-seller/' + g[0], target: '_blank', rel: 'noopener', text: g[1] })] : []))]));
    });
  }

  // ---------------------------------------------------------------- acompanhamento (só no navegador da pessoa)
  function salvarLista(nova) {
    if (trocarDono()) return;
    lista = nova;
    if (!AC.gravarLista(lista)) aviso('Este navegador não deixou guardar a lista. Baixe em CSV antes de fechar a aba.');
    desenharLista();
  }
  function aviso(t) { $('ac-aviso').textContent = t || ''; }
  function conferirLista() {
    if (!estado.res || !lista.length || !assinaturaAtiva()) return;
    var c = AC.conferir(lista, estado.res, hoje());
    if (c.novas) { salvarLista(c.lista); aviso((c.novas === 1 ? '1 cobrança voltou' : c.novas + ' cobranças voltaram') + ' nesta planilha: ' + A.brl(c.valor) + '.'); }
  }
  function desenharLista() {
    var sec = $('sec-acompanha'), tb = $('ac-tab').tBodies[0], s = AC.resumo(lista);
    sec.hidden = !lista.length; tb.textContent = '';
    if (!lista.length) return;
    $('ac-voltou').textContent = A.brl(s.voltou); $('ac-esperando').textContent = A.brl(s.esperando); $('ac-pedido').textContent = A.brl(s.pedido); $('ac-negado').textContent = A.brl(s.negado); $('ac-neg-cx').hidden = !s.negado;
    lista.slice(0, 300).forEach(function (r) {
      var sel = el('select', { 'aria-label': 'Situação da venda ' + r.venda }, [['esperando', 'Esperando'], ['voltou', 'Voltou'], ['negado', 'Negado']].map(function (o) { return el('option', { value: o[0], text: o[1] }); }));
      sel.value = r.estado;
      sel.addEventListener('change', function () { aviso(''); salvarLista(AC.mudar(lista, r.id, sel.value, hoje())); });
      tb.appendChild(el('tr', {}, [el('th', { scope: 'row' }, [(r.plat === 'ml' ? 'ML ' : 'Shopee ') + '#' + r.venda, el('small', { text: r.rotulo })]), el('td', { class: 'n', text: A.brl(r.valor) }),
        el('td', { text: dataBR(r.desde) }), el('td', {}, [sel, r.em ? el('small', { text: (r.auto ? 'Visto na planilha em ' : 'Marcado em ') + dataBR(r.em) }) : null])]));
    });
  }
  $('ac-csv').addEventListener('click', function () {
    if (trocarDono()) return;
    var v = function (n) { return Number(n || 0).toFixed(2).replace('.', ','); }, q = function (t) { t = String(t == null ? '' : t); if (/^[=+\-@]/.test(t)) t = "'" + t; return /[;"\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    baixar('reclamacoes.csv', '\ufeff' + ['Plataforma;Venda;Anúncio;Motivo;Valor (R$);Situação;Voltou (R$);Reclamado em;Resolvido em'].concat(lista.map(function (r) {
      return [r.plat === 'ml' ? 'Mercado Livre' : 'Shopee', r.venda, r.anuncio, r.rotulo, v(r.valor), { esperando: 'Esperando', voltou: 'Voltou', negado: 'Negado' }[r.estado], v(r.voltou), dataBR(r.desde), dataBR(r.em)].map(q).join(';');
    })).join('\r\n'), 'text/csv;charset=utf-8');
  });
  $('ac-apagar').addEventListener('click', function () {
    if (trocarDono()) return;
    if (!window.confirm('Apagar as ' + lista.length + ' reclamações guardadas neste navegador? Não dá para desfazer.')) return;
    AC.apagarLista(); lista = []; desenharLista(); if (estado.res) desenharPago();
  });
  function botaoMarcar(a) {
    var ja = AC.achar(lista, AC.id(a)), b = el('button', { type: 'button', class: 'am-copiar', text: ja ? 'Na sua lista' : 'Já reclamei' });
    b.disabled = !!ja;
    b.addEventListener('click', function () { aviso(''); salvarLista(AC.marcar(lista, a, hoje())); b.textContent = 'Na sua lista'; b.disabled = true; });
    return b;
  }
  // custos do produto: guardados só se a pessoa ligar a opção
  function carregarCustos() {
    var c = AC.lerCustos(); $('guardar-custos-rot').hidden = !assinaturaAtiva(); $('guardar-custos').checked = !!c;
    if (c && assinaturaAtiva()) Object.keys(c).forEach(function (k) { if (estado.custos[k] == null && c[k] > 0) estado.custos[k] = c[k]; });
  }
  function salvarCustos() {
    if (trocarDono()) return;
    if (!$('guardar-custos').checked) return;
    var c = AC.lerCustos() || {}; Object.keys(estado.custos).forEach(function (k) { if (estado.custos[k] > 0) c[k] = estado.custos[k]; else delete c[k]; });
    AC.gravarCustos(c);
  }
  $('guardar-custos').addEventListener('change', function () { if (trocarDono()) return; if (this.checked) { AC.gravarCustos({}); salvarCustos(); } else AC.apagarCustos(); });

  function chaveGrupo(g) { return g.plat + '|' + g.chave; }
  function nomeGrupo(g) {
    var t = g.titulo || g.sku || g.chave;
    return [el('span', { class: 'am-plat', text: g.plat === 'ml' ? 'ML' : 'Shopee' }), el('span', { text: ' ' + (t.length > 70 ? t.slice(0, 67) + '…' : t) }),
      g.anuncio || (g.sku && g.sku !== t) ? el('small', { text: g.anuncio || g.sku }) : null];
  }
  function celulaMargem(g) {
    var m = A.margem(g, estado.custos[chaveGrupo(g)]), v = m.real != null ? m.real : m.antes;
    return { txt: v == null ? '-' : A.pct(v), rot: m.real != null ? 'real' : 'antes do custo', neg: v != null && v < 0 };
  }
  function linhaMargem(g) {
    var cm = celulaMargem(g), td = el('td', { class: 'n am-marg' });
    var val = el('b', { text: cm.txt }), rot = el('small', { text: cm.rot }); td.appendChild(val); td.appendChild(rot);
    if (cm.neg) td.classList.add('neg');
    var inp = el('input', { type: 'number', inputmode: 'decimal', min: '0', step: '0.01', placeholder: '0,00', 'aria-label': 'Custo por unidade de ' + (g.titulo || g.chave) });
    if (estado.custos[chaveGrupo(g)] > 0) inp.value = estado.custos[chaveGrupo(g)];
    inp.addEventListener('input', function () {
      var v = Number(String(inp.value).replace(',', '.')); estado.custos[chaveGrupo(g)] = v > 0 ? v : undefined; salvarCustos();
      var c = celulaMargem(g); val.textContent = c.txt; rot.textContent = c.rot; td.classList.toggle('neg', c.neg);
    });
    return el('tr', {}, [el('th', { scope: 'row' }, nomeGrupo(g).concat(g.pesoCobrado ? el('small', { class: 'am-peso', text: 'Frete cobrado como pacote ' + g.pesoCobrado }) : null)), el('td', { class: 'n', text: Math.round(g.un).toLocaleString('pt-BR') }), el('td', { class: 'n', text: A.brl(g.receita) }),
      el('td', { class: 'n', text: A.brl(g.tarifas + g.frete) }), el('td', { class: 'n' }, inp), td]);
  }
  function desenharMargem() {
    var tb = $('tab-margem').tBodies[0], gs = estado.res.grupos, pro = assinaturaAtiva();
    tb.textContent = '';
    gs.slice(0, pro ? 300 : 5).forEach(function (g) { tb.appendChild(linhaMargem(g)); });
    $('m-leia').textContent = pro ? 'Todos os anúncios da planilha, do que mais faturou para o que menos faturou. Digite o custo do produto (por unidade) para ver a margem real e para gerar a planilha de preços novos.'
      : 'Os 5 anúncios que mais faturaram. Digite o custo do produto (o que você pagou por unidade) para ver a margem real; sem o custo, a coluna mostra o que sobra depois das tarifas e do frete.';
    if (!gs.length) tb.appendChild(el('tr', {}, el('td', { colspan: '6', text: 'Esta planilha não traz receita por anúncio. Suba também o relatório de vendas.' })));
  }

  // grátis: as 2 maiores cobranças por completo, com o texto pronto (o resto da lista fica na versão completa)
  function desenharGratis() {
    var alvo = $('gratis-casos'), sec = $('sec-casos'); if (!alvo) return;
    alvo.textContent = '';
    var top = estado.res.achados.slice(0, 2); // já vêm com prova primeiro, do maior para o menor
    sec.hidden = !top.length;
    top.forEach(function (a, i) {
      var pre = el('pre', { text: A.textoReclamacao(a) });
      var cp = el('button', { type: 'button', class: 'am-copiar', text: 'Copiar texto' });
      cp.addEventListener('click', function () {
        (navigator.clipboard ? navigator.clipboard.writeText(A.textoReclamacao(a)) : Promise.reject()).then(function () { cp.textContent = 'Copiado'; }, function () { cp.textContent = 'Selecione o texto'; });
      });
      alvo.appendChild(el('article', { class: 'am-caso' }, [
        el('h3', { text: 'Caso ' + (i + 1) + ': ' + a.rotulo + ', ' + A.brl(a.valor) }),
        el('p', { text: (a.plat === 'ml' ? 'Mercado Livre' : 'Shopee') + ', venda #' + a.venda + '. Confiança: ' + (a.conf === 'alta' ? 'comprovada na planilha' : 'conferir antes de reclamar') + '. ' + a.detalhe }),
        a.regra === 'shopee_peso' ? el('p', {}, ['Antes de mandar, ', el('a', { href: '/guias-seller/shopee-cobranca-adicional-de-frete-peso-como-contestar', text: 'compare o pacote com o anúncio' }), '. Se o cadastro estiver menor que o pacote, a cobrança procede.']) : null,
        el('p', { class: 'am-nota', text: 'Texto para o chamado:' }), pre, cp]));
    });
  }

  function desenharPago() {
    desenharGratis();
    var pro = assinaturaAtiva(), aberto = $('pago-aberto');
    $('pago-bloqueado').hidden = pro; aberto.hidden = !pro;
    if (!pro) {
      // quantas cobranças desta planilha ficaram fora da parte grátis, e quanto somam
      var falta = estado.res.achados.slice(2), soma = falta.reduce(function (s, x) { return s + x.valor; }, 0), f = $('pago-falta');
      f.hidden = !estado.res.achados.length;
      f.textContent = falta.length ? (falta.length === 1 ? 'Falta 1 cobrança desta planilha, de ' : 'Faltam ' + falta.length + ' cobranças desta planilha, somando ') + A.brl(soma) + '.' : 'Você já viu todas as cobranças desta planilha. A versão completa ajuda a acompanhar os próximos meses.';
      return;
    }
    aberto.textContent = '';
    var res = estado.res;

    // lista completa + textos
    var topo = el('div', { class: 'am-acoes' });
    var b1 = el('button', { type: 'button', class: 'btn btn-primary', text: 'Baixar lista (CSV)' });
    b1.addEventListener('click', function () { baixar('cobrancas-a-mais.csv', A.csvAchados(res.achados), 'text/csv;charset=utf-8'); });
    var b2 = el('button', { type: 'button', class: 'btn btn-outline', text: 'Baixar todos os textos (TXT)' });
    var b4 = el('button', { type: 'button', class: 'btn btn-outline', text: 'Marcar todas como reclamadas' });
    b4.addEventListener('click', function () { aviso(''); var l = lista; res.achados.slice(0, 500).forEach(function (a) { l = AC.marcar(l, a, hoje()); }); salvarLista(l); desenharPago(); });
    b2.addEventListener('click', function () {
      baixar('textos-de-reclamacao.txt', res.achados.map(function (a, i) { return '=== Caso ' + (i + 1) + ' | ' + a.rotulo + ' | ' + A.brl(a.valor) + ' ===\n' + A.textoReclamacao(a); }).join('\n\n'));
    });
    topo.appendChild(b1); topo.appendChild(b2); if (res.achados.length) topo.appendChild(b4);
    aberto.appendChild(el('h3', { text: 'Lista completa de cobranças' })); aberto.appendChild(topo);
    var tb = el('tbody');
    res.achados.slice(0, 500).forEach(function (a) {
      var det = el('details', { class: 'am-texto' }, [el('summary', { text: 'Texto para o chamado' }), el('pre', { text: A.textoReclamacao(a) })]);
      var cp = el('button', { type: 'button', class: 'am-copiar', text: 'Copiar' });
      cp.addEventListener('click', function () {
        var t = A.textoReclamacao(a);
        (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { cp.textContent = 'Copiado'; }, function () { det.open = true; cp.textContent = 'Selecione o texto'; });
      });
      det.appendChild(cp);
      det.appendChild(botaoMarcar(a));
      tb.appendChild(el('tr', {}, [el('td', { text: (a.plat === 'ml' ? 'ML ' : 'Shopee ') + '#' + a.venda }), el('td', {}, [el('span', { text: a.rotulo }), el('small', { text: a.detalhe }), det]),
        el('td', { class: 'n', text: A.brl(a.valor) }), el('td', { text: a.conf === 'alta' ? 'Comprovada' : 'Conferir' })]));
    });
    if (!res.achados.length) tb.appendChild(el('tr', {}, el('td', { colspan: '4', text: 'Nada para listar.' })));
    aberto.appendChild(el('div', { class: 'am-tab-rolagem' }, el('table', { class: 'am-tab' }, [
      el('thead', {}, el('tr', {}, ['Venda', 'Cobrança', 'Valor', 'Confiança'].map(function (h, i) { return el('th', { scope: 'col', class: i === 2 ? 'n' : '', text: h }); }))), tb])));
    if (res.achados.length > 500) aberto.appendChild(el('p', { class: 'am-nota', text: 'Mostrando as 500 maiores; o CSV traz todas.' }));

    // preços novos
    aberto.appendChild(el('h3', { text: 'Planilha de preços novos' }));
    aberto.appendChild(el('p', { text: 'Preencha o custo do produto na tabela de margem (acima) e escolha a margem que quer. O preço novo cobre custo, tarifa e frete médio observados nas suas vendas e termina em ,90. O arquivo sai em CSV com o número do anúncio; cole os preços novos no modelo de edição em massa do seu painel.' }));
    var alvo = el('input', { type: 'number', id: 'alvo', min: '1', max: '70', step: '1', value: String(estado.alvo) });
    alvo.addEventListener('input', function () { estado.alvo = Number(alvo.value) || A.PADRAO.margemAlvo; });
    var b3 = el('button', { type: 'button', class: 'btn btn-primary', text: 'Baixar preços novos (CSV)' }), msg = el('span', { class: 'am-nota', role: 'status' });
    b3.addEventListener('click', function () {
      var com = res.grupos.filter(function (g) { return A.precoNovo(g, estado.custos[chaveGrupo(g)], estado.alvo); }).length;
      if (!com) { msg.textContent = 'Preencha o custo de pelo menos um anúncio na tabela de margem.'; return; }
      msg.textContent = com + ' anúncio(s) na planilha.'; baixar('precos-novos.csv', A.csvPrecos(res.grupos, estado.custos, estado.alvo), 'text/csv;charset=utf-8');
    });
    aberto.appendChild(el('div', { class: 'am-acoes' }, [el('label', { for: 'alvo', text: 'Margem desejada (%) ' }), alvo, b3, msg]));

    // termômetro CPF
    aberto.appendChild(el('h3', { text: 'Termômetro do vendedor CPF' }));
    var c = res.cpf;
    if (!c) { aberto.appendChild(el('p', { text: 'A planilha não traz datas de venda, então não dá para medir os limites.' })); return; }
    var dt = function (ms) { return new Date(ms).toLocaleDateString('pt-BR', { timeZone: 'UTC' }); };
    aberto.appendChild(el('p', { text: 'Período da planilha: ' + dt(c.ini) + ' a ' + dt(c.fim) + ' (' + c.dias + ' dias).' }));
    function medidor(rot, valor, max, texto) {
      var m = el('meter', { min: '0', max: String(max), low: String(max * 0.6), high: String(max * 0.85), optimum: '0', value: String(Math.min(valor, max)) });
      return el('div', { class: 'am-medidor' }, [el('label', {}, [el('span', { text: rot }), m]), el('b', { text: texto })]);
    }
    aberto.appendChild(medidor('Pedidos nos últimos 90 dias', c.pedidos90, c.limitePedidos, c.pedidos90 + ' de ' + c.limitePedidos + ' (' + Math.round(c.pedidos90 / c.limitePedidos * 100) + '%)'));
    aberto.appendChild(medidor(c.cobreAno ? 'Faturamento do período' : 'Faturamento projetado para 12 meses', c.anual, c.limiteAno, A.brl(c.anual) + ' de ' + A.brl(c.limiteAno) + ' (' + Math.round(c.anual / c.limiteAno * 100) + '%)'));
    aberto.appendChild(el('p', { class: 'am-nota', text: (c.cobreAno ? '' : 'A projeção multiplica o ritmo do período da planilha por 365 dias; com poucos dias ela fica imprecisa. ') + 'Os limites (450 pedidos em 90 dias para a cobrança extra por item e R$ 81 mil por ano para a exigência de CNPJ) vêm de fontes do mercado e podem mudar. Confirme as regras vigentes no seu painel.' }));
  }

  // ---------------------------------------------------------------- eventos
  var campo = $('arquivo'), drop = $('drop');
  campo.addEventListener('change', function () { if (campo.files.length) { ultimos = [].slice.call(campo.files); processar(ultimos); } });
  ['dragenter', 'dragover'].forEach(function (n) { drop.addEventListener(n, function (e) { e.preventDefault(); drop.classList.add('sobre'); }); });
  ['dragleave', 'drop'].forEach(function (n) { drop.addEventListener(n, function (e) { e.preventDefault(); drop.classList.remove('sobre'); }); });
  drop.addEventListener('drop', function (e) { var f = [].slice.call(e.dataTransfer.files); if (f.length) { ultimos = f; processar(f); } });
  ['teto-ml', 'teto-sp'].forEach(function (id) { $(id).addEventListener('change', function () { if (ultimos.length) processar(ultimos); }); });
  $('ver-exemplo').addEventListener('click', function () {
    var status = $('status');
    status.className = 'am-status'; status.textContent = 'Carregando o exemplo…';
    fetch('exemplos/exemplo-ml-faturamento.csv').then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); }).then(function (b) {
      ultimos = [new File([b], 'exemplo-ml-faturamento.csv', { type: 'text/csv' })];
      return processar(ultimos);
    }).then(function () { var r = $('resultado'); if (!r.hidden) r.scrollIntoView({ behavior: 'smooth', block: 'start' }); })
      .catch(function () { status.className = 'am-status erro'; status.textContent = 'Não deu para abrir o exemplo agora. Baixe a planilha de exemplo logo abaixo e suba aqui.'; });
  });
  $('assinar').addEventListener('click', verCompleto);
  $('assinar-anual').addEventListener('click', verAnual);
  window.addEventListener('load', function () { trocarDono(); desenharLista(); conferirSessaoGuardada(); });
  // saiu da conta ou entrou com outra em outra aba: a tela acompanha
  window.addEventListener('storage', function (e) { if (e.key && e.key.indexOf('am-') === 0) return; var antes = dono; if (trocarDono()) return; if (dono !== antes) { desenharLista(); conferirSessaoGuardada(); } });
  window.addEventListener('focus', function () { trocarDono(); });
  window.addEventListener('dragover', function (e) { e.preventDefault(); });
  window.addEventListener('drop', function (e) { e.preventDefault(); });
})();
