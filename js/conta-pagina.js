/* Página "Minha conta": testes, assinaturas e compras do cliente, com cancelamento. */
(function () {
  var C = window.BR_CONTA, raiz = document.getElementById('conta-raiz');
  if (!C || !raiz) return;
  var esc = C.esc, reais = C.reais, resumo = document.getElementById('conta-resumo');
  function appUrl(app) { return app === 'anshur' ? 'anshur/' : app === 'auditor-margem' ? 'auditor-margem/' : app === 'piso-pro' ? 'piso-frete-antt/pro/' : app === 'radar-rj' ? 'radar-recuperacao-judicial/painel.html' : 'app/' + esc(app) + '/'; } // o Anshur fica em /anshur/, os outros em app/<sistema>/
  var params = new URLSearchParams(location.search), volta = params.get('volta');
  // endereço do app guardado por base/pagar.js antes de abrir o Mercado Pago: só a porta de um sistema deste site, por 6 horas
  function voltaDoApp(id) {
    try {
      var x = JSON.parse(localStorage.getItem('br-volta-pagamento') || 'null');
      if (!x || x.id !== id || Date.now() - Number(x.t || 0) > 6 * 3600e3) return null;
      var u = new URL(x.url, location.href);
      return u.origin === location.origin && /^\/app\/[a-z0-9-]+\/?$/.test(u.pathname) ? u.origin + u.pathname : null;
    } catch (e) { return null; }
  }
  if (volta && !/^[A-Za-z0-9_-]{1,64}$/.test(volta)) volta = null; /* id de assinatura: só caracteres seguros (UUID ou número) */
  var NOMES = { teste: 'Teste grátis', assinatura: 'Assinatura', compra: 'Compra' };
  var APPS = ['crm', 'agenda', 'financeiro', 'gestao', 'juridico', 'clinica', 'academia', 'restaurante', 'imobiliaria', 'oficina', 'farmacia', 'obras', 'cerimonial', 'pragas', 'ofixl'];
  // catálogo para a busca: o cliente digita o nome (ou o ramo) e o sistema aparece, mesmo os que ele ainda não tem
  // 24/11/2026: só os sistemas que o site vende hoje (o resto saiu da vitrine)
  var CAT = {
    agendaessencial: ['Jano', 'agenda agendamento horários salão barbearia estética manicure clientes whatsapp lembrete celular'],
    financeiroessencial: ['Arca', 'financeiro contas pagar receber caixa fluxo dre conciliação extrato banco cobrança boleto pix empresa'],
    peplo: ['Peplo', 'loja de roupas moda boutique estoque tamanho cor vendas crediário fiado maquininha nota fiscal nfc-e'],
    hersa: ['Hersa', 'drone pulverização aplicação agrícola talhão MAPA relatório produtor'],
    annona: ['Annona', 'mercadinho mercado mercearia estoque vendas caixa balança código de barras nota fiscal'],
    atria: ['Atria', 'construção obra reforma pedreiro marceneiro eletricista orçamento serviços celular'],
    popina: ['Popina', 'restaurante lanchonete pizzaria delivery mesas comandas cozinha cardápio qr code ifood'],
    quiron: ['Quíron', 'clínica veterinária pet shop banho e tosa veterinário vacina prontuário agenda pacote estoque'],
    anshar: ['Anshar', 'gestão empresa loja oficina assistência prestador de serviço distribuidora pedido orçamento agenda estoque caixa financeiro equipe']
  };
  function normal(t) { return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
  // saíram da vitrine em 22/10/2026: quem já usa continua vendo, mas não aparecem como sugestão
  var FORA_DE_VENDA = []; // 24/11/2026: o CAT acima já só tem o que está à venda
  var PAGINA = { agendaessencial: 'jano', financeiroessencial: 'arca', peplo: 'peplo', annona: 'annona', hersa: 'hersa', atria: 'atria', popina: 'popina', quiron: 'quiron', anshar: 'anshar' };
  // 24/11/2026: a lista mostra os sistemas à venda hoje; de um sistema que saiu do site só aparece o que o cliente paga (teste ou assinatura com valor).
  // Cortesias e registros encerrados de sistemas antigos ficam no banco, mas não aparecem. De um sistema que está valendo, os registros encerrados somem.
  var VIVOS = ['teste', 'ativa', 'paga', 'pendente'];
  function visiveis(l) {
    var ativo = {}; l.forEach(function (a) { if (a.app && VIVOS.indexOf(a.status) >= 0) ativo[a.app] = 1; });
    return l.filter(function (a) {
      var vivo = VIVOS.indexOf(a.status) >= 0, pago = Number(a.valor) > 0;
      if (a.tipo === 'compra') return a.status === 'paga' || a.status === 'pendente';
      if (!CAT[a.app]) return vivo && pago;
      return vivo || !ativo[a.app];
    });
  }
  var hojeISO = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  function data(s) { if (!s) return '—'; var p = String(s).slice(0, 10).split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }
  function dias(ate) { return Math.round((new Date(String(ate).slice(0, 10) + 'T12:00:00') - new Date(hojeISO + 'T12:00:00')) / 864e5); }
  function etiqueta(a) {
    var m = { pendente: ['Aguardando o Mercado Pago', 'al'], teste: ['Em teste', 'ok'], ativa: ['Ativa', 'ok'], paga: ['Paga', 'ok'], cancelada: ['Cancelada', ''], recusada: ['Não liberada', 'er'], expirada: ['Não concluída', ''] }[a.status] || [a.status, ''];
    if (a.forma === 'pix' && a.status === 'ativa' && a.pago_ate < hojeISO) m = ['Pix vencido', 'al'];
    if (a.forma === 'pix' && a.status === 'pendente') m = ['Aguardando o Pix', 'al'];
    if (a.status === 'teste' && a.teste_ate) m = ['Em teste até ' + data(a.teste_ate).slice(0, 5), 'ok']; // teste grátis de 7 dias (19/11/2026)
    return '<span class="conta-et ' + m[1] + '">' + esc(m[0]) + '</span>';
  }
  function barraTeste(a) {
    if (a.status !== 'teste' || !a.teste_ate) return '';
    var resta = Math.max(0, dias(a.teste_ate)), total = a.app === 'anshar' ? 30 : 7, usado = Math.min(100, Math.max(4, Math.round(((total - resta) / total) * 100)));
    return '<div class="conta-prazo"><div class="conta-prazo-txt"><b>' + (resta === 0 ? 'Último dia de teste' : resta === 1 ? 'Falta 1 dia de teste' : 'Faltam ' + resta + ' dias de teste') + '</b><span>até ' + data(a.teste_ate) + '</span></div>' +
      '<div class="conta-prazo-barra" role="progressbar" aria-label="Dias de teste usados" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + usado + '"><i style="width:' + usado + '%"></i></div></div>';
  }
  var TOKENS = {}, tokenMostrado = {};
  function produtoDe(a) { return a.app === 'anshar' ? a.produto : 'a-sis-' + a.app; } // o Anshar tem três planos: volta para o mesmo
  function anual(a) { return /-anual$/.test(String(a.produto || '')); }
  // tutorial em vídeo de cada sistema: por versão (Essencial, Completo, Avançado) quando existe; senão o geral do sistema
  var POR_VERSAO = ['agenda', 'crm', 'farmacia', 'financeiro', 'gestao', 'juridico', 'obras', 'oficina'], SO_VERSOES = ['ofixl', 'vetnature'];
  function tutorial(a) {
    // a.app vem como "gestao" ou já com a versão junto ("gestaoavancado", "agendaessencial")
    var m = String(a.app || '').match(/^([a-z]+?)(essencial|completo|avancado)?$/), base = m ? m[1] : '';
    if (!base || (APPS.indexOf(base) < 0 && SO_VERSOES.indexOf(base) < 0)) return '';
    var v = m[2] || normal((String(a.nome || '') + ' ' + String(a.produto || '')).match(/essencial|completo|avan[cç]ado/i) || '');
    if (v && POR_VERSAO.indexOf(base) >= 0) return 'video/versoes/' + base + '-' + v + '-tutorial';
    if (SO_VERSOES.indexOf(base) >= 0) return 'video/versoes/' + base + '-tutorial';
    return 'video/tutoriais/' + base;
  }
  // janela do vídeo: abre ao tocar na foto do sistema ou no link "Assista ao vídeo tutorial"
  var janela = null;
  function abrirTutorial(src, titulo) {
    if (!janela) {
      janela = document.createElement('dialog'); janela.className = 'conta-video'; janela.setAttribute('aria-label', 'Tutorial em vídeo');
      janela.innerHTML = '<div class="conta-video-cab"><b></b><button type="button" class="conta-video-x" aria-label="Fechar">×</button></div><video controls playsinline preload="metadata"></video>';
      document.body.appendChild(janela);
      janela.querySelector('.conta-video-x').addEventListener('click', function () { janela.close(); });
      janela.addEventListener('click', function (e) { if (e.target === janela) janela.close(); });
      janela.addEventListener('close', function () { janela.querySelector('video').pause(); });
    }
    var vd = janela.querySelector('video');
    janela.querySelector('b').textContent = 'Tutorial · ' + titulo;
    vd.poster = src + '.webp'; vd.src = src + '.mp4';
    janela.showModal(); vd.play().catch(function () {});
  }
  raiz.addEventListener('click', function (e) {
    var t = e.target.closest('[data-tutorial]'); if (!t) return;
    e.preventDefault(); abrirTutorial(t.getAttribute('data-tutorial'), t.getAttribute('data-titulo') || '');
  });
  function cartao(a) {
    var linhas = [];
    if (a.sem_cartao && a.status === 'teste') linhas.push('Sem cartão: nada é cobrado sozinho. Para continuar depois de ' + data(a.teste_ate) + ', escolha um plano.');
    else if (a.tipo === 'teste' && a.status === 'teste') linhas.push('Primeira cobrança de ' + reais(a.valor) + ' em ' + data(a.proxima_cobranca || a.teste_ate) + ', se você não cancelar antes.');
    if (a.brinde) { /* brinde do Completo ou do Avançado: o motivo já explica */ }
    else if (a.tipo !== 'compra' && a.status === 'ativa' && !Number(a.valor)) linhas.push('Cortesia da Blue Rose: sem cobrança.');
    else if (a.forma === 'pix' && a.status === 'ativa') linhas.push(reais(a.valor) + (anual(a) ? ' por ano' : ' por mês') + ' no Pix · ' + (a.pago_ate >= hojeISO ? 'pago até ' + data(a.pago_ate) + '. Sem cobrança automática: renove com um novo Pix.' : 'venceu em ' + data(a.pago_ate) + '. Pague um novo Pix para continuar usando.'));
    else if (a.forma === 'pix' && a.status === 'pendente') linhas.push('Pix de ' + reais(a.valor) + ' aguardando pagamento. O sistema libera assim que ele entrar.');
    else if (a.tipo !== 'compra' && a.status === 'ativa') linhas.push(reais(a.valor) + (anual(a) ? ' por ano (plano anual)' : ' por mês') + ' · próxima cobrança em ' + data(a.proxima_cobranca));
    if (a.status === 'cancelada' && !a.brinde) { var ate = [a.teste_ate, a.pago_ate].filter(Boolean).sort().pop(); linhas.push(!ate ? 'Sem novas cobranças.' : ate < hojeISO ? 'O acesso terminou em ' + data(ate) + '. Assine de novo para voltar a usar.' : 'Sem novas cobranças. O acesso continua até ' + data(ate) + '.'); }
    if (a.tipo === 'compra') linhas.push(a.status === 'paga' ? 'Entrada de ' + reais(a.valor) + ' paga. Em até 1 dia útil entramos em contato para a implantação.' : 'Entrada de ' + reais(a.valor) + '.');
    if (a.motivo) linhas.push(a.motivo);
    var fim = [a.teste_ate, a.pago_ate].filter(Boolean).sort().pop();
    var pode = a.app && (['teste', 'ativa', 'paga'].indexOf(a.status) >= 0 || (a.status === 'cancelada' && fim && fim >= hojeISO)); /* cancelada: só enquanto o período pago vale */
    var abrir = pode ? '<a class="btn btn-primary" href="' + appUrl(a.app) + '">Abrir o sistema <svg class="ico ico-move" aria-hidden="true"><use href="img/icones.svg#i-arrow-right"/></svg></a>' : '';
    var cancelar = !a.brinde && a.tipo !== 'compra' && ['teste', 'ativa'].indexOf(a.status) >= 0 ? '<button type="button" class="conta-link" data-cancelar="' + esc(a.id) + '">' + (a.status === 'teste' ? 'Cancelar o teste' : 'Cancelar a assinatura') + '</button>' : '';
    var assinar = a.app && a.tipo !== 'compra' && !(a.brinde && a.status === 'cancelada' && fim && fim >= hojeISO) && (a.status === 'recusada' || (a.status === 'cancelada' && (!fim || fim < hojeISO))) ? '<button type="button" class="btn btn-primary" data-assinar="' + esc(produtoDe(a)) + '">Assinar por ' + reais(a.valor) + (anual(a) && a.app === 'anshar' ? '/ano' : '/mês') + '</button>' : '';
    var foto = '', nomeSis = String(a.nome).replace(/ \((aluguel|assinatura|compra)\)$/, ''), vid = ''; // 18/11: vídeos tutoriais retirados
    /* Pix: renovar perto do vencimento, retomar um pendente, voltar depois de encerrada, ou trocar o cartão pelo Pix */
    var pixAbre = C.pixDisponivel() && a.app && a.tipo !== 'compra' && !a.brinde && Number(a.valor) > 0;
    var pixRenova = pixAbre && a.forma === 'pix' && (a.status === 'pendente' || (a.status === 'ativa' && dias(a.pago_ate) <= 7));
    var pixVolta = pixAbre && !!assinar;
    var pixTroca = pixAbre && a.forma !== 'pix' && (a.status === 'ativa' || a.status === 'teste');
    var pixBt = pixRenova || pixVolta ? '<button type="button" class="btn ' + (pixVolta ? 'btn-ghost' : 'btn-primary') + '" data-pix="' + esc(pixVolta ? produtoDe(a) : a.produto) + '" data-pix-nome="' + esc(nomeSis) + '">Pagar com Pix</button>'
      : pixTroca ? '<button type="button" class="conta-link" data-pix="' + esc(a.produto) + '" data-pix-nome="' + esc(nomeSis) + '" data-pix-troca>Prefere pagar por Pix?</button>' : '';
    if (a.sem_cartao && a.status === 'teste' && a.app === 'anshar') pixBt = '<a class="btn btn-ghost" href="anshar#precos">Escolher um plano</a>';
    var mini = vid ? '<button type="button" class="conta-mini" data-tutorial="' + vid + '" data-titulo="' + esc(nomeSis) + '" aria-label="Ver o tutorial do ' + esc(nomeSis) + '"><img src="' + vid + '.webp" alt="" width="640" height="400" loading="lazy"><span class="conta-mini-play" aria-hidden="true"></span></button>' : '';
    var apagado = ['cancelada', 'expirada', 'recusada'].indexOf(a.status) >= 0 ? ' conta-item-off' : '';
    /* token de dono: pedido uma vez, quando a empresa é criada no sistema */
    var tk = pode && TOKENS[a.app] && !tokenMostrado[a.app] ? TOKENS[a.app] : null; if (tk) tokenMostrado[a.app] = true;
    var token = tk ? '<div class="conta-token"><small>Token de dono</small><code>' + esc(tk.token) + '</code><span>' + (tk.ativado ? 'Já ativado em ' + data(tk.ativado) + '. Não precisa usar de novo.' : 'Use uma vez, ao criar a sua empresa no sistema. Não compartilhe: a equipe entra pelos convites.') + '</span></div>' : '';
    return '<article data-busca="' + esc(normal((a.nome || '') + ' ' + (CAT[a.app] ? CAT[a.app][0] : ''))) + '" class="conta-item' + (foto ? ' com-foto' : '') + apagado + '">' + foto + '<div class="conta-item-corpo"><div class="conta-item-cab"><div class="conta-item-titulo">' + mini + '<div><small>' + esc(a.brinde ? 'Brinde' : NOMES[a.tipo] || a.tipo) + ' · desde ' + data(a.criado) + '</small><h3>' + esc(nomeSis) + '</h3></div></div>' + etiqueta(a) + '</div>' +
      barraTeste(a) + (linhas.length ? '<p>' + linhas.map(esc).join('<br>') + '</p>' : '') + token + '<div class="conta-item-bt">' + abrir + assinar + pixBt + cancelar + '</div>' + (pode ? '<p class="conta-ajuda">' + '<a href="' + appUrl(a.app) + '?instalar=1">Instalar no computador ou no celular</a>: ganha ícone e abre em janela própria. Dúvida? Escreva para <a href="mailto:blueroseexpressoficial@gmail.com">blueroseexpressoficial@gmail.com</a>.</p>' : '') + '</div></article>';
  }
  var POUCOS = 4; // até aqui os sistemas aparecem abertos, sem pasta nem busca
  function mostrarResumo(l) {
    if (!resumo) return;
    var ativos = l.filter(function (a) { return ['teste', 'ativa', 'paga'].indexOf(a.status) >= 0; });
    var cobrancas = l.filter(function (a) { return a.tipo !== 'compra' && !a.sem_cartao && (a.status === 'ativa' || a.status === 'teste'); })
      .map(function (a) { return { quando: a.forma === 'pix' ? '' : a.proxima_cobranca || a.teste_ate, valor: a.valor }; }).filter(function (x) { return x.quando; })
      .sort(function (x, y) { return String(x.quando).localeCompare(String(y.quando)); });
    var mensal = l.filter(function (a) { return a.tipo !== 'compra' && a.status === 'ativa'; }).reduce(function (s, a) { return s + Number(a.valor || 0) / (anual(a) ? 12 : 1); }, 0);
    if (l.length <= POUCOS) { resumo.hidden = true; return; } // com poucos sistemas, o cartão de cada um já diz tudo
    resumo.innerHTML =
      '<div><small>Sistemas liberados</small><b>' + ativos.length + '</b><span>' + (l.filter(function (a) { return a.status === 'teste'; }).length ? l.filter(function (a) { return a.status === 'teste'; }).length + ' em teste grátis' : 'prontos para usar') + '</span></div>' +
      '<div><small>Próxima cobrança</small><b>' + (cobrancas[0] ? data(cobrancas[0].quando) : '—') + '</b><span>' + (cobrancas[0] ? reais(cobrancas[0].valor) : 'nenhuma agendada') + '</span></div>' +
      '<div><small>Total por mês</small><b>' + reais(mensal) + '</b><span>assinaturas ativas</span></div>';
    resumo.hidden = false;
  }
  function perfil(u) {
    var m = u.user_metadata || {}, nome = String(m.nome || m.full_name || m.name || '').trim(), primeiro = nome.split(' ')[0];
    document.getElementById('conta-email').textContent = u.email;
    if (primeiro) document.getElementById('conta-ola').textContent = 'Olá, ' + primeiro;
    var av = document.getElementById('conta-avatar');
    if (av) av.textContent = (primeiro || u.email || '?').charAt(0).toUpperCase();
  }
  // "Indique e ganhe": link único da conta, progresso e prêmio
  function indicacao() {
    var bloco = document.getElementById('indique'); if (!bloco || !document.getElementById('ind-link')) return;
    C.sb().then(function (c) { return c.rpc('nexo_minha_indicacao'); }).then(function (r) {
      var d = r && r.data; if (!d || !d.codigo) return;
      var link = 'https://bluerose-store.com/?indica=' + d.codigo, naRoda = d.confirmados % 3;
      document.getElementById('ind-link').value = link;
      document.getElementById('ind-zap').href = 'https://wa.me/?text=' + encodeURIComponent('Conheci os sistemas da Blue Rose e recomendo. Dá para ver a demonstração por este link: ' + link);
      document.getElementById('ind-barra').style.width = Math.round((naRoda / 3) * 100) + '%';
      document.getElementById('ind-texto').textContent = d.confirmados + (d.confirmados === 1 ? ' assinou' : ' assinaram') + ' · ' + naRoda + ' de 3 para o próximo mês grátis · ' + d.cadastrados + ' entraram pelo link';
      var dev = (d.devolvidos || [])[0], pr = document.getElementById('ind-premio'), txt = [];
      if (d.meses_guardados) txt.push(d.meses_guardados + (d.meses_guardados === 1 ? ' mês grátis guardado' : ' meses grátis guardados') + ': a sua próxima mensalidade paga volta para o cartão.');
      if (dev) txt.push('Último mês grátis: ' + reais(dev.valor) + ' devolvidos em ' + data(dev.quando) + '.');
      if (txt.length) { pr.hidden = false; pr.textContent = txt.join(' '); }
      bloco.hidden = false;
    }).catch(function () {});
  }
  document.addEventListener('click', function (e) {
    if (e.target.id !== 'ind-copiar') return;
    var el = document.getElementById('ind-link');
    (navigator.clipboard ? navigator.clipboard.writeText(el.value) : Promise.reject()).catch(function () { el.select(); document.execCommand('copy'); });
    e.target.textContent = 'Copiado'; setTimeout(function () { e.target.textContent = 'Copiar'; }, 1800);
  });
  // a última lista fica guardada neste aparelho: aparece na hora e é atualizada assim que o servidor responde
  var guardada = C.sessao && C.sessao(), CHAVE_CACHE = guardada ? 'br-conta-' + guardada.user.id : null;
  function lerCache() { try { return CHAVE_CACHE ? JSON.parse(localStorage.getItem(CHAVE_CACHE) || 'null') : null; } catch (e) { return null; } }
  // o token de dono nunca fica guardado no aparelho (só a lista de assinaturas)
  function gravarCache(j) { try { if (CHAVE_CACHE) localStorage.setItem(CHAVE_CACHE, JSON.stringify({ assinaturas: j.assinaturas || [] })); } catch (e) { /* sem armazenamento */ } }
  function carregar() {
    var cache = !volta && lerCache();
    if (cache && guardada) { perfil(guardada.user); document.body.classList.add('conta-logado'); mostrar(cache, true); }
    else raiz.innerHTML = '<div class="conta-carregando" aria-label="Carregando"><i></i><i></i></div>';
    C.exigirLogin('Entre para ver os seus testes, assinaturas e compras.').then(function (s) {
      perfil(s.user);
      document.body.classList.add('conta-logado');
      return C.chamar({ acao: 'status', id: volta || undefined });
    }).then(function (j) { gravarCache(j); mostrar(j, false); })
      .catch(function (x) {
        if (!cache) { raiz.innerHTML = '<div class="conta-aviso er">' + esc(x.message || 'Não foi possível carregar.') + '</div>'; return; }
        var av = raiz.querySelector('[data-aviso-cache]');
        if (av) { av.className = 'conta-aviso er'; av.innerHTML = 'Esta é a última lista salva neste aparelho: não deu para atualizar agora (' + esc(x.message || 'erro') + '). <button type="button" class="conta-link" data-recarregar>Tentar de novo</button> ou saia e entre de novo.'; }
      });
  }
  function mostrar(j, doCache) {
    {
      var todas = j.assinaturas || [], l = visiveis(todas), v = !doCache && volta && todas.filter(function (x) { return x.id === volta; })[0], aviso = '';
      TOKENS = j.tokens || {}; tokenMostrado = {};
      if (v) {
        // 21/12/2026: veio do cartão aberto dentro do app (base/pagar.js guardou a volta): mostra o caminho de volta e,
        // com o pagamento aprovado, devolve a pessoa ao app sozinha (no app instalado, o Mercado Pago volta para cá)
        var doApp = voltaDoApp(v.id), ok = ['teste', 'ativa', 'paga'].indexOf(v.status) >= 0;
        if (doApp) {
          try { localStorage.removeItem('br-volta-pagamento'); } catch (e) { /* segue */ }
          if (ok) setTimeout(function () { location.replace(doApp); }, 1800);
        }
        aviso = doApp ? (ok ? '<div class="conta-aviso ok">Pagamento confirmado. Obrigado! Voltando para o app… <a href="' + esc(doApp) + '">Voltar agora →</a></div>'
          : v.status === 'recusada' ? '<div class="conta-aviso er">' + esc(v.motivo || 'O pagamento não foi aprovado.') + ' <a href="' + esc(doApp) + '">Voltar para o app</a></div>'
          : '<div class="conta-aviso">Ainda não recebemos a confirmação do Mercado Pago. Ela chega em alguns minutos. <a href="' + esc(doApp) + '">Voltar para o app</a></div>') : '';
        if (!aviso) aviso = v.status === 'teste' ? '<div class="conta-aviso ok">Cartão cadastrado. O seu teste grátis está valendo até ' + data(v.teste_ate) + '. <a href="' + appUrl(v.app) + '">Abrir o sistema agora →</a></div>'
          : v.status === 'ativa' || v.status === 'paga' ? '<div class="conta-aviso ok">Pagamento confirmado. Obrigado!' + (v.app ? ' <a href="' + appUrl(v.app) + '">Abrir o sistema →</a>' : '') + '</div>'
          : v.status === 'recusada' ? '<div class="conta-aviso er">' + esc(v.motivo || 'Não foi possível liberar o teste.') + '</div>'
          : '<div class="conta-aviso">Ainda não recebemos a confirmação do Mercado Pago. Se você terminou o pagamento, ela chega em alguns minutos: atualize esta página.</div>';
        history.replaceState(null, '', 'conta');
      }
      mostrarResumo(l);
      meusApps = {}; l.forEach(function (x) { if (x.app && ['teste', 'ativa', 'paga', 'pendente'].indexOf(x.status) >= 0) meusApps[x.app] = 1; });
      if (!doCache) indicacao();
      raiz.innerHTML = aviso + (doCache ? '<div class="conta-aviso" data-aviso-cache>Atualizando a lista…</div>' : '') + (l.length > POUCOS ? busca() : '') + (l.length && l.length <= POUCOS ? l.map(cartao).join('') : l.length ? '<details class="conta-pasta" id="conta-pasta"' + (termo || pastaAberta() ? ' open' : '') + '><summary><span class="conta-pasta-ico" aria-hidden="true"></span><span class="conta-titulo">Sistemas</span><span class="conta-pasta-n">' + l.length + '</span></summary><div class="conta-pasta-corpo">' + l.map(cartao).join('') + '</div></details>' :
        '<div class="conta-vazio"><h3>Você ainda não tem um sistema</h3><p>Escolha um. O teste é grátis, e ele aparece aqui para você abrir quando quiser.</p>' + [['Anshar', 'Clientes, agenda, vendas, estoque e dinheiro da empresa.', '/anshar#precos', 'Testar 30 dias grátis'], ['Jano', 'Agenda de quem trabalha com hora marcada.', '/jano#precos', 'Testar 7 dias grátis'], ['Hersa', 'Aplicações, relatórios e cobrança de drone agrícola.', '/hersa#preco', 'Testar 7 dias grátis'], ['Auditor de Margem', 'Mostra em quais vendas do Mercado Livre e da Shopee você perde dinheiro.', '/auditor-margem/', 'Analisar uma planilha']].map(function (s) { return '<div class="conta-busca-item"><b>' + s[0] + '</b><span>' + s[1] + '</span><a class="btn btn-primary" href="' + s[2] + '">' + s[3] + '</a></div>'; }).join('') + '</div>');
      if (termo) filtrar();
    }
  }
  function pastaAberta() { try { return localStorage.getItem('conta-pasta-sistemas') === '1'; } catch (e) { return false; } }
  document.addEventListener('toggle', function (e) {
    if (e.target && e.target.id === 'conta-pasta') { try { localStorage.setItem('conta-pasta-sistemas', e.target.open ? '1' : '0'); } catch (x) { /* sem acesso */ } }
  }, true);
  document.addEventListener('input', function (e) {
    if (e.target && e.target.id === 'conta-q' && e.target.value) { var p = document.getElementById('conta-pasta'); if (p) p.open = true; }
  });
  function busca() {
    return '<div class="conta-busca"><label class="vh" for="conta-q">Procurar sistema</label><input id="conta-q" type="search" value="' + esc(termo) + '" placeholder="Procurar sistema pelo nome (ex.: Jano, Peplo, restaurante)" autocomplete="off"><div class="conta-busca-res" data-busca-res></div></div>';
  }
  // busca: compara com o começo das palavras (nome do sistema, ramo); sugestões de outros sistemas só com 2 letras ou mais
  var termo = '', meusApps = {};
  function bate(texto, q) { var n = normal(texto); return q.split(/\s+/).filter(Boolean).every(function (t) { return n.indexOf(t) >= 0; }); }
  function filtrar() {
    var q = normal(termo.trim()), vistos = 0;
    raiz.querySelectorAll('.conta-item').forEach(function (it) { var ok = !q || bate(it.getAttribute('data-busca') || '', q); it.style.display = ok ? '' : 'none'; if (ok) vistos++; /* o cartão tem display próprio: o atributo hidden não esconde */ });
    var tit = raiz.querySelector('.conta-titulo'); if (tit) tit.style.display = q && !vistos ? 'none' : '';
    var res = raiz.querySelector('[data-busca-res]'); if (!res) return;
    if (!q) { res.innerHTML = ''; return; }
    var outros = q.length < 2 ? [] : Object.keys(CAT).filter(function (k) { return !meusApps[k] && FORA_DE_VENDA.indexOf(k) < 0 && bate(CAT[k][0] + ' ' + CAT[k][1], q); });
    res.innerHTML = (vistos ? '' : '<p class="conta-busca-nada">Nenhum dos seus sistemas tem esse nome.</p>') + outros.map(function (k) { var pg = PAGINA[k] || 'veltria-' + k; return '<div class="conta-busca-item"><b>' + esc(CAT[k][0]) + '</b><span>' + 'Você ainda não tem este sistema.</span><a class="btn btn-primary" href="' + pg + '#precos">Ver e assinar</a></div>'; }).join('');
  }
  raiz.addEventListener('input', function (e) { if (e.target.id !== 'conta-q') return; termo = e.target.value; filtrar(); });
  raiz.addEventListener('click', function (e) {
    if (e.target.closest('[data-recarregar]')) { carregar(); return; }
    var c = e.target.closest('[data-cancelar]'), a = e.target.closest('[data-assinar]'), px = e.target.closest('[data-pix]');
    if (px) {
      C.pix(px.getAttribute('data-pix'), px.getAttribute('data-pix-nome'), px.hasAttribute('data-pix-troca')).then(function () {
        var dl = document.querySelector('dialog.conta-dlg');
        if (dl) { dl.addEventListener('pix-confirmado', carregar, { once: true }); dl.addEventListener('close', carregar, { once: true }); }
      });
      return;
    }
    if (c) {
      var emTeste = c.textContent.indexOf('teste') >= 0;
      if (!confirm(emTeste ? 'Cancelar o teste grátis? Nada será cobrado. O acesso continua até o último dia do teste.' : 'Cancelar? Não haverá novas cobranças. O acesso continua até o fim do período que já está valendo.')) return;
      c.disabled = true; c.textContent = 'Cancelando…';
      C.chamar({ acao: 'cancelar', id: c.getAttribute('data-cancelar') }).then(carregar).catch(function (x) { alert(x.message); c.disabled = false; });
    }
    if (a) { a.disabled = true; C.pagar(a.getAttribute('data-assinar')).catch(function (x) { alert(x.message); a.disabled = false; }); }
  });
  var fx = document.querySelector('[data-excluir]');
  if (fx) fx.addEventListener('submit', function (e) {
    e.preventDefault();
    var ex = fx.querySelector('[data-erro-ex]'), b = fx.querySelector('button');
    if (fx.ok.value.trim().toUpperCase() !== 'EXCLUIR') { ex.textContent = 'Digite EXCLUIR para confirmar.'; return; }
    if (!confirm('Excluir a sua conta e todos os dados agora? Não dá para desfazer.')) return;
    b.disabled = true; b.textContent = 'Excluindo…'; ex.textContent = '';
    C.chamar({ acao: 'excluir_conta', confirmar: 'EXCLUIR' }).then(function () {
      return C.sb().then(function (c) { return c.auth.signOut(); }).catch(function () {});
    }).then(function () {
      document.getElementById('conteudo').innerHTML = '<section class="wrap conta-topo"><div><span class="eyebrow">Minha conta</span><h1>Conta excluída</h1><p class="conta-sub">O seu login e os seus dados foram apagados. Obrigado por ter usado a Blue Rose.</p></div></section>';
    }).catch(function (x) { ex.textContent = x.message || 'Não foi possível excluir agora.'; b.disabled = false; b.textContent = 'Excluir minha conta'; });
  });
  document.getElementById('conta-sair').addEventListener('click', function () {
    C.sb().then(function (c) { return c.auth.signOut(); }).then(function () { location.href = './'; });
  });
  carregar();
})();
