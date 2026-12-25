/*
 * Blue Rose · bloco "Plano" / "Minha assinatura" dentro das Configurações de cada sistema (Jano, Arca, Peplo, Annona, Atria, Popina).
 * Bloco compartilhado: só a assinatura. O resto das Configurações é de cada sistema, com o visual dele.
 *
 *   BRAssinatura.montar(elemento, { app: 'peplo', nome: 'Peplo', mensal: 59, anual: 566, pagina: 'peplo.html', titulo: 'h2', rotulo: 'Seu plano', push: false })
 *     push: true inscreve o aparelho no Web Push (aviso com o app fechado). Só ligue em sistema cujo sw.js trata 'push' (hoje: Jano).
 *   BRAssinatura.aviso({ app, depoisDe: elemento, href: '#assinatura', icone, nome })   faixa "Seu plano vence em X dias" (+ notificação)
 *
 * - Demonstração (sem ?conta): plano de exemplo; Pix, cartão e Cancelar só simulam ("Na demonstração nada é cobrado").
 * - Conta (?conta=<app>, base/conta-nuvem.js expõe window.veltriaNuvem): pergunta ao servidor (nexo-pagamentos, ação status)
 *   as assinaturas DESTE login. Se uma delas é deste sistema, quem está logado é o dono da assinatura: Pix, cartão e Cancelar
 *   funcionam. Senão (convidado da equipe), vê o plano e a situação da empresa, com os botões desligados e o aviso
 *   "Só quem assinou (e-mail mascarado) pode pagar ou cancelar".
 *   Desde 21/12/2026 o pagamento é aqui mesmo (base/pagar.js): Pagar com Pix mostra o QR Code e o copia e cola no bloco e
 *   confere a cada 5 s (pix_conferir); Pagar com cartão abre o Mercado Pago e guarda a volta para app/<id>/ (conta-pagina.js
 *   devolve a pessoa ao app). "Avisar quando o plano vencer" pede a permissão de notificação (só nesse botão).
 *   O servidor também só cancela assinatura do próprio login (filtra por usuario), então o botão desligado não é a única trava.
 * As cores vêm das variáveis --ass-* de cada sistema (ver assinatura.css).
 */
(function () {
  'use strict';
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]; }); };
  var reais = function (v) { return Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); };
  var data = function (s) { if (!s) return ''; var p = String(s).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : ''; };
  var hojeISO = function () { return new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10); };
  var maisDias = function (n) { return new Date(Date.now() - 3 * 3600e3 + n * 864e5).toISOString().slice(0, 10); };
  // e-mail mascarado: "carla.souza@gmail.com" vira "ca•••@gmail.com"
  function mascara(email) {
    var e = String(email || ''), i = e.indexOf('@'); if (i < 1) return '';
    return e.slice(0, Math.min(2, i)) + '•••' + e.slice(i);
  }
  function emConta() { return !!new URLSearchParams(location.search).get('conta') && !!window.veltriaNuvem; }
  var RAIZ = (function () { try { return new URL('../../../', document.currentScript.src).href; } catch (e) { return '../../../'; } })();
  function raiz() { return (window.veltriaNuvem && window.veltriaNuvem.raiz) || RAIZ; }

  var BASE = (function () { try { return new URL('./', document.currentScript.src).href; } catch (e) { return ''; } })();
  // base/pagar.js (Pix na tela, cartão, avisos): já vem carregado no Jano; nos outros sistemas é buscado na primeira vez
  var pagarP = null;
  function comPagar() {
    if (window.BRPagar) return Promise.resolve(window.BRPagar);
    if (!pagarP) pagarP = new Promise(function (ok, falha) { var s = document.createElement('script'); s.src = BASE + 'pagar.js?v=3'; s.onload = function () { ok(window.BRPagar); }; s.onerror = function () { pagarP = null; falha(new Error('Não deu para abrir o pagamento agora. Confira a internet e tente de novo.')); }; document.head.appendChild(s); });
    return pagarP;
  }
  // uma pergunta ao servidor por abertura do app, dividida entre o bloco "Plano" e a faixa de vencimento
  var statusP = {};
  function status(app, novo) {
    if (novo || !statusP[app]) statusP[app] = window.veltriaNuvem.pagamentos({ acao: 'status' }).catch(function (e) { statusP[app] = null; throw e; });
    return statusP[app];
  }

  var ROTULO = { teste: ['Em teste', 'ok'], ativa: ['Ativa', 'ok'], paga: ['Paga', 'ok'], pendente: ['Esperando o pagamento', 'atn'], cancelada: ['Cancelada', 'off'], recusada: ['Não liberada', 'erro'], expirada: ['Não concluída', 'off'] };
  var anual = function (a) { return /-anual$/.test(String(a.produto || '')); };

  // a assinatura deste sistema que vale mais agora (ativa > teste > pendente > cancelada mais nova)
  function escolher(lista, app) {
    var l = (lista || []).filter(function (a) { return a.app === app && a.tipo !== 'compra'; });
    var ordem = ['ativa', 'paga', 'teste', 'pendente', 'cancelada', 'recusada', 'expirada'];
    l.sort(function (x, y) { return ordem.indexOf(x.status) - ordem.indexOf(y.status) || String(y.criado || '').localeCompare(String(x.criado || '')); });
    return l[0] || null;
  }

  function linha(dt, dd) { return '<div><dt>' + esc(dt) + '</dt><dd>' + dd + '</dd></div>'; }

  // ------------------------------------------------------------ desenho
  function desenhar(el, o, v) {
    // v: { modo, dono, rotulo:[texto,classe], plano, valor, situacao, vence, pagamento, nota, pagar:{pode, cartao}, cancelar:{pode, porque}, aviso, avisar }
    var H = o.titulo || 'h2', tid = 'br-ass-t-' + (o.app || 'x');
    var dis = function (pode) { return pode ? '' : ' disabled aria-disabled="true"'; };
    var pode = !!(v.dono && v.pagar && v.pagar.pode);
    var bts = '<button type="button" class="br-ass-bt cheio" data-br-ass="pix"' + dis(pode) + '>Pagar com Pix</button>' +
      '<button type="button" class="br-ass-bt" data-br-ass="cartao"' + dis(pode) + '>' + esc((v.pagar && v.pagar.cartao) || 'Pagar com cartão') + '</button>' +
      '<button type="button" class="br-ass-bt perigo" data-br-ass="cancelar"' + dis(v.dono && v.cancelar.pode) + '>Cancelar</button>';
    el.innerHTML = '<section class="br-ass" data-modo="' + v.modo + '" data-dono="' + (v.dono ? '1' : '0') + '" aria-labelledby="' + tid + '">' +
      '<div class="br-ass-cab"><' + H + ' id="' + tid + '" class="br-ass-t">' + esc(o.rotulo || 'Minha assinatura') + '</' + H + '>' + (v.rotulo ? '<span class="br-ass-et ' + v.rotulo[1] + '">' + esc(v.rotulo[0]) + '</span>' : '') + '</div>' +
      '<dl class="br-ass-dados">' + linha('Plano', esc(v.plano)) + linha('Valor', esc(v.valor)) + linha('Situação', esc(v.situacao)) + (v.vence ? linha(v.vence[0], esc(v.vence[1])) : '') + linha('Pagamento', esc(v.pagamento)) + '</dl>' +
      (v.nota ? '<p class="br-ass-nota">' + v.nota + '</p>' : '') +
      '<div class="br-ass-bts">' + bts + '</div>' +
      '<div class="br-ass-pagar" data-br-ass-pagar></div>' +
      (v.aviso ? '<p class="br-ass-aviso" data-br-ass-aviso>' + v.aviso + '</p>' : '') +
      (v.dono && !v.cancelar.pode && v.cancelar.porque ? '<p class="br-ass-mudo">' + esc(v.cancelar.porque) + '</p>' : '') +
      (v.avisar ? '<div class="br-ass-avisar" data-br-ass-avisar>' + v.avisar + '</div>' : '') +
      '<div class="br-ass-msg" role="status" aria-live="polite" data-br-ass-msg></div>' +
      '</section>';
  }

  function msg(el, html, tipo) { var m = el.querySelector('[data-br-ass-msg]'); if (m) { m.className = 'br-ass-msg' + (tipo ? ' ' + tipo : ''); m.innerHTML = html; } }

  // confirmação dentro do bloco (sem janela do navegador, que some dentro de app instalado)
  function confirmar(el, texto, sim, aoSim) {
    msg(el, '<div class="br-ass-conf" role="alertdialog" aria-labelledby="br-ass-conf-t"><p id="br-ass-conf-t"><b>' + esc(texto[0]) + '</b></p><p>' + esc(texto[1]) + '</p>' +
      '<div class="br-ass-bts"><button type="button" class="br-ass-bt perigo" data-br-conf="sim">' + esc(sim) + '</button><button type="button" class="br-ass-bt" data-br-conf="nao">Voltar</button></div></div>');
    var c = el.querySelector('.br-ass-conf');
    c.querySelector('[data-br-conf="nao"]').focus();
    c.addEventListener('click', function (e) {
      var b = e.target.closest('[data-br-conf]'); if (!b) return;
      if (b.dataset.brConf === 'nao') { msg(el, ''); var bc = el.querySelector('[data-br-ass="cancelar"]'); if (bc) bc.focus(); return; }
      aoSim(b);
    });
  }

  // "Avisar quando o plano vencer": a permissão só é pedida neste botão, nunca sozinha ao abrir
  function textoAvisar(o) {
    var P = window.BRPagar, st = P ? P.avisos.estado() : (('Notification' in window) ? Notification.permission : 'sem');
    var fechado = !!(o && o.push && P && P.avisos.podePush && P.avisos.podePush());
    var quando = fechado ? 'mesmo com o app fechado' : 'quando você abrir o app';
    if (st === 'sem') return '';
    if (st === 'granted') return '<p class="br-ass-mudo"><b>Avisos ligados neste aparelho.</b> Perto do vencimento (3 dias antes, no dia e depois), o celular mostra um aviso, ' + quando + '.</p>';
    if (st === 'denied') return '<p class="br-ass-mudo">Os avisos deste app estão bloqueados no aparelho. Para ligar, abra as configurações do navegador ou do celular, procure Notificações e libere este site.</p>';
    return '<button type="button" class="br-ass-bt" data-br-ass="avisar">Avisar quando o plano vencer</button><p class="br-ass-mudo">O celular avisa 3 dias antes, no dia e depois do vencimento, ' + quando + '.</p>';
  }

  // Web Push (21/12/2026): com a permissão dada, inscreve este aparelho no servidor (nexo_push_inscrever) para o aviso
  // chegar com o app fechado (edge function nexo-push-aviso, todo dia às 9h). Só no modo conta e só nos sistemas com
  // montar({ push: true }) (o Jano, que trata o push no sw.js). A chave abaixo é a PÚBLICA (a privada fica no servidor).
  var PUSH_CHAVE = 'BNt5U-JxyNGPf-jnqTEMxmprdJaewGCHF6Q7doM8BTd7tF6jA-6zER_htGRQr7Qv3zbnRfEZnEeuxhFsbOF00KA';
  var pushFeito = {};
  function inscreverPush(o, P) {
    if (!o || !o.push || !emConta() || !window.veltriaCliente || pushFeito[o.app] || !P || !P.avisos.inscrever) return Promise.resolve(false);
    pushFeito[o.app] = true;
    return P.avisos.inscrever(PUSH_CHAVE, function (s) {
      return window.veltriaCliente().then(function (sb) { return sb.rpc('nexo_push_inscrever', { p_app: o.app, p_endpoint: s.endpoint, p_p256dh: s.p256dh, p_auth: s.auth }); })
        .then(function (r) { if (r && r.error) throw r.error; });
    }).then(function (ok) { if (!ok) pushFeito[o.app] = false; return ok; });
  }

  // ------------------------------------------------------------ demonstração
  function demo(el, o) {
    var estado = { cancelada: false }, ate = maisDias(18);
    // 25/12/2026: cliente de verdade que abriu a demonstração sem perceber tem daqui o caminho para pagar na conta dele
    var jaCliente = o.app ? ' <a class="br-ass-link" href="' + esc(RAIZ + 'app/' + o.app + '/') + '" target="_top">Já sou cliente: entrar e pagar</a>' : '';
    var pinta = function () {
      desenhar(el, o, {
        modo: 'demo', dono: true,
        rotulo: estado.cancelada ? ['Cancelada (simulação)', 'off'] : ['Ativa · exemplo', 'ok'],
        plano: o.nome + ' · plano mensal', valor: reais(o.mensal) + ' por mês' + (o.anual ? ' (ou ' + reais(o.anual) + ' por ano)' : ''),
        situacao: estado.cancelada ? 'Sem novas cobranças' : 'Ativa (exemplo)',
        vence: [estado.cancelada ? 'Acesso até' : 'Pago até', data(ate)],
        pagamento: 'Pix (exemplo)',
        nota: 'Na demonstração nada é cobrado. Na sua conta, aqui aparecem o seu plano, o vencimento e a forma de pagamento de verdade.',
        pagar: { pode: true }, cancelar: { pode: !estado.cancelada, porque: estado.cancelada ? 'Simulação: a assinatura de exemplo já está cancelada.' : '' },
        aviso: o.pagina ? '<a class="br-ass-link" href="' + esc(RAIZ + o.pagina + '#precos') + '" target="_top">Quero assinar o ' + esc(o.nome) + '</a>' : ''
      });
    };
    pinta();
    el.addEventListener('click', function (e) {
      var b = e.target.closest('[data-br-ass]'); if (!b || b.disabled || el.dataset.brAssModo !== 'demo') return;
      e.preventDefault();
      if (b.dataset.brAss === 'pix') { msg(el, 'Simulação: na sua conta, <b>Pagar com Pix</b> mostra aqui o QR Code e o código copia e cola, e o app libera sozinho quando o Pix entra. Na demonstração nada é cobrado.' + jaCliente, 'ok'); return; }
      if (b.dataset.brAss === 'cartao') { msg(el, 'Simulação: na sua conta, <b>Pagar com cartão</b> abre o Mercado Pago para a assinatura com renovação automática. Na demonstração nada é cobrado.' + jaCliente, 'ok'); return; }
      if (b.dataset.brAss !== 'cancelar') return;
      confirmar(el, ['Cancelar a assinatura?', 'Não haverá novas cobranças. O acesso continua até ' + data(ate) + '. (Simulação: na demonstração nada é cobrado nem cancelado.)'], 'Sim, cancelar', function () {
        estado.cancelada = true; pinta(); msg(el, 'Simulação: assinatura cancelada. Na demonstração nada é cobrado.', 'ok');
      });
    });
  }

  // ------------------------------------------------------------ conta (?conta=)
  function conta(el, o, novo) {
    var N = window.veltriaNuvem, sel = null, donoEmail = '', pixAberto = null;
    el.innerHTML = '<section class="br-ass" data-modo="conta" aria-busy="true"><div class="br-ass-cab"><' + (o.titulo || 'h2') + ' class="br-ass-t">' + esc(o.rotulo || 'Minha assinatura') + '</' + (o.titulo || 'h2') + '></div><p class="br-ass-mudo">Carregando o plano…</p></section>';
    var daEmpresa = function (aviso) {
      // convidado (ou login sem assinatura deste sistema): o que a empresa tem, sem botões
      var pl = N.plano(), ate = N.ate(), ativo = pl === 'ativo', vence = ate && String(ate) >= hojeISO();
      desenhar(el, o, {
        modo: 'conta', dono: false,
        rotulo: ativo ? ['Ativa', 'ok'] : pl === 'teste' && vence ? ['Em dia', 'ok'] : ['Vencida', 'erro'],
        plano: o.nome + ' · assinatura da empresa',
        valor: reais(o.mensal) + ' por mês' + (o.anual ? ' (ou ' + reais(o.anual) + ' por ano)' : ''),
        situacao: ativo ? 'Ativa' : vence ? 'Liberada' : 'Vencida',
        vence: ate ? [vence || ativo ? 'Em dia até' : 'Venceu em', data(ate)] : null,
        pagamento: 'Só quem assinou vê',
        pagar: { pode: false }, cancelar: { pode: false }, aviso: aviso
      });
    };
    Promise.all([
      status(o.app, novo).catch(function (e) { return { erro: e }; }),
      N.dono().catch(function () { return null; })
    ]).then(function (r) {
      var st = r[0] || {}, d = r[1]; donoEmail = d && d.email ? d.email : '';
      if (st.erro) { daEmpresa('Não foi possível carregar o plano agora. <button type="button" class="br-ass-link" data-br-ass="recarregar">Tentar de novo</button>'); return; }
      sel = escolher(st.assinaturas, o.app);
      if (!sel) {
        var quem = donoEmail ? ' (' + esc(mascara(donoEmail)) + ')' : '';
        daEmpresa('Só quem assinou' + quem + ' pode pagar ou cancelar.' + (N.donoDaEmpresa ? ' Entre com o login que fez a assinatura ou veja em <a class="br-ass-link" href="' + esc(N.raiz + 'conta.html') + '" target="_top">Minha conta</a>.' : ''));
        return;
      }
      pintaDono();
      comPagar().then(function (P) {
        var a = el.querySelector('[data-br-ass-avisar]'); if (a) a.innerHTML = textoAvisar(o);
        if (P.avisos.estado() === 'granted') inscreverPush(o, P); // quem já tinha ligado os avisos: inscreve (ou renova) o aparelho sem perguntar de novo
      }).catch(function () {});
    });
    function pintaDono(extra) {
      if (pixAberto) { pixAberto.parar(); pixAberto = null; }
      var a = sel, rot = ROTULO[a.status] || [a.status, ''], fim = [a.teste_ate, a.pago_ate].filter(Boolean).sort().pop();
      var pix = a.forma === 'pix', brinde = !!a.brinde, gratis = !brinde && !Number(a.valor), h = hojeISO();
      if (pix && a.status === 'ativa' && a.pago_ate && a.pago_ate < h) rot = ['Pix vencido', 'erro'];
      else if (pix && a.status === 'ativa' && a.pago_ate && a.pago_ate <= maisDias(3)) rot = [a.pago_ate === h ? 'Vence hoje' : 'Vence em breve', 'atn'];
      if (a.status === 'teste' && a.teste_ate) rot = ['Em teste até ' + data(a.teste_ate).slice(0, 5), 'ok']; // teste grátis de 7 dias (19/11/2026)
      var sit = a.status === 'teste' ? 'Teste grátis' + (a.proxima_cobranca ? ' · primeira cobrança em ' + data(a.proxima_cobranca) : '')
        : a.status === 'ativa' ? (pix ? (a.pago_ate >= h ? 'Em dia' : 'Vencida: pague para continuar') : 'Ativa' + (a.proxima_cobranca ? ' · próxima cobrança em ' + data(a.proxima_cobranca) : ''))
        : a.status === 'cancelada' ? 'Cancelada · ' + (fim && fim >= h ? 'sem novas cobranças' : 'acesso encerrado')
        : a.status === 'pendente' ? 'Esperando o pagamento'
        : rot[0];
      var vence = a.status === 'teste' ? ['Teste até', data(a.teste_ate)]
        : a.status === 'cancelada' ? (fim ? [fim >= h ? 'Acesso até' : 'Acesso acabou em', data(fim)] : null)
        : a.pago_ate ? [a.pago_ate >= h ? 'Pago até' : 'Venceu em', data(a.pago_ate)] : null;
      var podeCancelar = !brinde && ['teste', 'ativa', 'pendente'].indexOf(a.status) >= 0;
      var cartaoAtivo = !pix && ['ativa', 'teste'].indexOf(a.status) >= 0;
      desenhar(el, o, {
        modo: 'conta', dono: true, rotulo: rot,
        plano: String(a.nome || o.nome).replace(/ \((aluguel|assinatura|anual)\)/g, '') + (anual(a) ? ' · plano anual' : ' · plano mensal'),
        valor: brinde ? 'Brinde (sem cobrança)' : gratis ? 'Cortesia (sem cobrança)' : reais(a.valor) + (anual(a) ? ' por ano' : ' por mês'),
        situacao: sit, vence: vence,
        pagamento: brinde || gratis ? 'Sem cobrança' : pix ? 'Pix (você paga a cada período)' : 'Cartão pelo Mercado Pago (renova sozinho)',
        nota: (pix ? 'No Pix não há cobrança automática: pague um novo Pix até o vencimento. Prefere não se preocupar? Assine no cartão e a renovação é automática.' : cartaoAtivo && !gratis && !brinde ? 'No cartão a assinatura renova sozinha. Se preferir, pague por Pix: quando o Pix entra, a cobrança no cartão é encerrada.' : 'Pague por Pix ou cartão aqui mesmo, sem sair do app.') + (a.motivo ? '<br>' + esc(a.motivo) : ''),
        pagar: { pode: !brinde && !gratis, cartao: cartaoAtivo ? 'Trocar o cartão' : 'Pagar com cartão' },
        cancelar: { pode: podeCancelar, porque: brinde ? 'Este plano é brinde de outra assinatura: não tem cobrança e acaba junto com ela.' : a.status === 'cancelada' ? 'Esta assinatura já está cancelada.' : '' },
        avisar: window.BRPagar || ('Notification' in window) ? textoAvisar(o) : ''
      });
      if (extra) msg(el, extra[0], extra[1]);
    }
    function produto() { return sel && sel.produto && /^a-sis-/.test(sel.produto) ? sel.produto : 'a-sis-' + o.app; }
    var area = function () { return el.querySelector('[data-br-ass-pagar]'); };
    function abrirPix(b) {
      b.disabled = true; msg(el, '');
      comPagar().then(function (P) {
        if (pixAberto) pixAberto.parar();
        pixAberto = P.pix(area(), {
          chamar: N.pagamentos, produto: produto(), seguirFora: true,
          aoPagar: function (r) {
            pixAberto = null;
            sel = Object.assign({}, sel, { status: 'ativa', forma: 'pix', pago_ate: r.pago_ate, proxima_cobranca: r.pago_ate, motivo: null });
            statusP[o.app] = null;
            pintaDono(['Pagamento confirmado. Obrigado! Seu plano está pago até ' + esc(data(r.pago_ate)) + '.', 'ok']);
            aviso(faixaOp[o.app] || { app: o.app }, true);
          }
        });
        try { area().scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) { /* segue */ }
        setTimeout(function () { b.disabled = false; }, 4000);
      }).catch(function (x) { b.disabled = false; msg(el, esc(x.message), 'erro'); });
    }
    function abrirCartao(b) {
      if (pixAberto) { pixAberto.parar(); pixAberto = null; }
      msg(el, '');
      var valor = Number(sel.valor_cheio) || Number(sel.valor) || (anual(sel) ? o.anual : o.mensal);
      var periodo = anual(sel) ? 'por ano' : 'por mês';
      var ar = area();
      ar.innerHTML = '<form class="br-ass-cartao" novalidate><p>' + (b.textContent === 'Trocar o cartão' ? 'A assinatura passa para o novo cartão' : 'Assinatura no cartão') + ', com renovação automática pelo Mercado Pago: <b>' + esc(reais(valor)) + ' ' + periodo + '</b>. A cobrança antiga deste sistema é encerrada quando a nova começar, sem cobrança em dobro. Sem fidelidade.</p>' +
        '<label>E-mail da sua conta do Mercado Pago<input type="email" name="mp" required autocomplete="email"></label>' +
        '<label class="br-ass-check"><input type="checkbox" name="ok" required><span>Autorizo a cobrança automática de ' + esc(reais(valor)) + ' ' + periodo + ' no cartão e aceito os <a class="br-ass-link" href="' + esc(raiz() + 'termos.html') + '" target="_blank" rel="noopener">Termos de Serviço</a>.</span></label>' +
        '<p class="br-ass-erro" role="alert" data-erro></p><button class="br-ass-bt cheio">Abrir o Mercado Pago</button>' +
        '<p class="br-ass-mudo">Depois de pagar no Mercado Pago, você volta para o app.</p></form>';
      var f = ar.querySelector('form');
      N.eu().then(function (u) { if (u && u.email && !f.mp.value) f.mp.value = u.email; }).catch(function () {});
      f.mp.focus();
      f.onsubmit = function (e) {
        e.preventDefault(); if (!f.reportValidity()) return;
        var bt = f.querySelector('button'); bt.disabled = true; bt.textContent = 'Abrindo o Mercado Pago…';
        comPagar().then(function (P) {
          return P.cartao({ chamar: N.pagamentos, produto: produto(), emailMp: f.mp.value.trim(), volta: raiz() + 'app/' + o.app + '/' });
        }).catch(function (x) { bt.disabled = false; bt.textContent = 'Abrir o Mercado Pago'; f.querySelector('[data-erro]').textContent = x.message; });
      };
    }
    function pedirAvisos(b) {
      b.disabled = true;
      comPagar().then(function (P) {
        return P.avisos.pedir().then(function (r) {
          var a = el.querySelector('[data-br-ass-avisar]'); if (a) a.innerHTML = textoAvisar(o);
          if (r === 'granted') inscreverPush(o, P);
          if (r === 'granted') P.avisos.mostrar('Avisos do plano ligados', 'Vamos avisar aqui quando o plano do ' + o.nome + ' estiver perto de vencer.', { tag: 'br-plano-' + o.app, icone: (faixaOp[o.app] || {}).icone });
        });
      }).catch(function () { b.disabled = false; });
    }
    el.addEventListener('click', function (e) {
      var b = e.target.closest('[data-br-ass]'); if (!b || el.dataset.brAssModo !== 'conta') return;
      if (b.dataset.brAss === 'recarregar') { e.preventDefault(); conta(el, o, true); return; }
      if (b.disabled || !sel) { e.preventDefault(); return; }
      if (b.dataset.brAss === 'pix') { e.preventDefault(); abrirPix(b); return; }
      if (b.dataset.brAss === 'cartao') { e.preventDefault(); abrirCartao(b); return; }
      if (b.dataset.brAss === 'avisar') { e.preventDefault(); pedirAvisos(b); return; }
      if (b.dataset.brAss !== 'cancelar') return;
      e.preventDefault();
      var fim = sel.status === 'teste' ? sel.teste_ate : sel.pago_ate;
      confirmar(el, [sel.status === 'teste' ? 'Cancelar o teste?' : 'Cancelar a assinatura?', (sel.status === 'teste' ? 'Nada será cobrado.' : 'Não haverá novas cobranças.') + (fim ? ' O acesso continua até ' + data(fim) + '.' : ' O acesso continua até o fim do período que já está valendo.') + ' Para voltar depois, é só pagar de novo aqui.'], 'Sim, cancelar', function (bs) {
        bs.disabled = true; bs.textContent = 'Cancelando…';
        var eraTeste = sel.status === 'teste';
        N.pagamentos({ acao: 'cancelar', id: sel.id }).then(function (r) {
          sel = Object.assign({}, sel, { status: sel.status === 'pendente' ? 'expirada' : 'cancelada' });
          statusP[o.app] = null;
          pintaDono([(eraTeste ? 'Teste cancelado. Nada será cobrado' : 'Assinatura cancelada. Não haverá novas cobranças') + (r && r.ate ? '; o acesso continua até ' + esc(data(r.ate)) : '') + '.', 'ok']);
          aviso(faixaOp[o.app] || { app: o.app }, true);
        }).catch(function (x) { msg(el, esc(x && x.message ? x.message : 'Não foi possível cancelar agora. Tente de novo.'), 'erro'); });
      });
    });
  }

  // ------------------------------------------------------------ faixa e aviso de vencimento (só no modo conta, só para quem assinou)
  // BRAssinatura.aviso({ app, depoisDe: elemento, href: '#assinatura', icone, nome })
  // De 3 dias antes até depois de vencer: faixa no alto do app e, se a pessoa ligou os avisos, uma notificação por dia.
  var faixaOp = {};
  function aviso(op, novo) {
    op = op || {};
    if (!op.app) return Promise.resolve(null);
    faixaOp[op.app] = Object.assign({}, faixaOp[op.app] || {}, op);
    op = faixaOp[op.app];
    if (!emConta() || window.top !== window.self) return Promise.resolve(null);
    return Promise.all([status(op.app, novo), comPagar()]).then(function (r) {
      var sel = escolher((r[0] || {}).assinaturas, op.app), P = r[1];
      var velha = document.querySelector('[data-br-faixa="' + op.app + '"]'); if (velha) velha.remove();
      var v = P.vencimento(sel);
      if (!v || v.dias > 3) return null;
      var txt = v.cancelada ? (v.dias > 0 ? 'Seu plano foi cancelado e termina em ' + v.dias + (v.dias === 1 ? ' dia' : ' dias') + '. Pague de novo para não parar.' : v.dias === 0 ? 'Seu plano foi cancelado e termina hoje. Pague de novo para não parar.' : 'Seu plano terminou em ' + P.dataBR(v.fim) + '. Pague para continuar usando.') : P.textoVence(v.dias, v.fim);
      var f = document.createElement('div');
      f.className = 'br-ass-faixa' + (v.dias <= 0 ? ' urgente' : ''); f.setAttribute('role', 'status'); f.dataset.brFaixa = op.app;
      f.innerHTML = '<span>' + esc(txt) + '</span><a class="br-ass-faixa-bt" href="' + esc(op.href || '#assinatura') + '">Pagar agora</a>';
      if (op.depoisDe && op.depoisDe.parentNode) op.depoisDe.parentNode.insertBefore(f, op.depoisDe.nextSibling); else document.body.insertBefore(f, document.body.firstChild);
      // notificação do sistema: no máximo uma por dia, só com a permissão dada no botão "Avisar quando o plano vencer"
      var marca = 'br-aviso-plano-' + op.app, hoje = P.hoje(), ja = '';
      try { ja = localStorage.getItem(marca) || ''; } catch (e) { /* segue */ }
      if (ja !== hoje && P.avisos.estado() === 'granted') {
        P.avisos.mostrar((op.nome || 'Seu plano') + ': plano', txt, { tag: 'br-plano-' + op.app, url: location.href.split('#')[0] + (op.href || '#assinatura'), icone: op.icone })
          .then(function (ok) { if (ok) try { localStorage.setItem(marca, hoje); } catch (e) { /* segue */ } });
      }
      return v;
    }).catch(function () { return null; });
  }

  function montar(el, o) {
    if (!el) return;
    o = o || {};
    var V = (window.VELTRIA_VERSOES || {})[o.app] || {};
    o.nome = o.nome || V.nome || 'Sistema'; o.mensal = o.mensal != null ? o.mensal : V.mensal || 0; o.anual = o.anual != null ? o.anual : V.anual || 0; o.pagina = o.pagina || V.pagina || '';
    if (el.dataset.brAssModo) { var novo = el.cloneNode(false); el.parentNode.replaceChild(novo, el); el = novo; } // montar de novo (tela redesenhada) sem juntar ouvintes
    el.dataset.brAssModo = emConta() ? 'conta' : 'demo';
    if (el.dataset.brAssModo === 'conta') conta(el, o); else demo(el, o);
    return el;
  }

  // perfil da conta para as telas de Configurações: e-mail do login (só leitura), papel, trocar senha e sair
  function contaAtual() {
    if (!emConta()) return Promise.resolve({ modo: 'demo', email: 'voce@exemplo.com.br', papel: 'dono' });
    var N = window.veltriaNuvem;
    return N.eu().then(function (u) { return { modo: 'conta', email: (u && u.email) || '', papel: N.papel(), trocarSenha: N.trocarSenha, sair: N.sair }; })
      .catch(function () { return { modo: 'conta', email: '', papel: N.papel(), trocarSenha: N.trocarSenha, sair: N.sair }; });
  }

  window.BRAssinatura = { montar: montar, conta: contaAtual, emConta: emConta, mascara: mascara, raiz: raiz, aviso: aviso };
})();
