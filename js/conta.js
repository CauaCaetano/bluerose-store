/*
 * Conta do cliente no site (Supabase Auth, a mesma dos sistemas em /app/).
 * Navegar não exige login. Comprar e assinar exigem:
 * BR_CONTA.exigirLogin() abre a janela de entrar/criar conta e devolve a sessão.
 * BR_CONTA.pagar(produto, { teste, emailMp }) cria o pagamento no servidor e leva ao Mercado Pago.
 * BR_CONTA.teste(app, nome, mensal, direto, produto) abre a janela do teste grátis (direto = false) ou da assinatura (direto = true).
 * Botões: data-assinar-app abre a assinatura direta (cartão ou Pix); data-teste abre o teste grátis de 7 dias com cartão no
 * Mercado Pago (sem teste de 10/11 a 19/11/2026; de volta em 19/11 no Jano, Arca, Peplo, Annona, Atria e Popina, só no mensal).
 * data-produto escolhe outro plano mensal do mesmo sistema (ex.: a-sis-atria-pro).
 */
// não abre dentro de página de outro site (clickjacking)
if (window.top !== window.self) { try { if (window.top.location.origin !== location.origin) throw 0; } catch (e) { window.top.location.href = location.href; } }
(function () {
  var CHAVE = 'nexo-sessao';
  var FUNC = (/(^|\.)bluerose-store\.com$/.test(location.hostname) ? 'https://yihnfzwtkqdfnwziutqa.supabase.co' : 'https://banco-desligado-no-teste.invalid') + '/functions/v1/nexo-pagamentos'; // teste nunca chama o pagamento real
  var raiz = (document.querySelector('script[src*="js/conta.js"]').getAttribute('src').split('js/conta.js')[0]) || '';
  var cliente = null;

  // contagem anônima dos passos da compra (só +1 por dia, sem cookie, sem identificador): mostra onde as pessoas param
  var contados = {};
  function passo(n) {
    if (contados[n] || navigator.webdriver || !/(^|\.)bluerose-store\.com$/.test(location.hostname)) return; contados[n] = 1;
    try { fetch('https://yihnfzwtkqdfnwziutqa.supabase.co/rest/v1/rpc/contar_pagina', { method: 'POST', keepalive: true, headers: { apikey: 'sb_publishable_nrMgwLCtiojWE-yWMeZK7g_iinpfY_5', Authorization: 'Bearer sb_publishable_nrMgwLCtiojWE-yWMeZK7g_iinpfY_5', 'Content-Type': 'application/json' }, body: JSON.stringify({ p_pagina: '/compra/' + n, p_origem: '' }) }).catch(function () {}); } catch (e) { /* sem rede: segue */ }
  }
  function sessaoGuardada() { try { var s = JSON.parse(localStorage.getItem(CHAVE) || 'null'); return s && s.user ? s : null; } catch (e) { return null; } }
  function carregar(src) { return new Promise(function (ok, falha) { if (document.querySelector('script[src="' + src + '"]')) return ok(); var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = falha; document.head.appendChild(s); }); }
  // pico de acessos ou banco fora do ar: nada fica girando para sempre; a pessoa recebe um aviso claro e pode tentar de novo
  var DEMORA = 'O servidor está demorando para responder (muita gente ao mesmo tempo ou instabilidade). Tente de novo em alguns minutos.';
  function comPrazo(promessa, ms) { return Promise.race([promessa, new Promise(function (ok, falha) { setTimeout(function () { var e = new Error(DEMORA); e.demora = true; falha(e); }, ms); })]); }
  function buscar(url, op, ms) {
    var ctl = window.AbortController ? new AbortController() : null, t = ctl && setTimeout(function () { ctl.abort(); }, ms || 20000);
    if (ctl) op.signal = ctl.signal;
    return fetch(url, op).then(function (r) { clearTimeout(t); return r; }, function (e) { clearTimeout(t); var x = new Error(e && e.name === 'AbortError' ? DEMORA : 'Sem conexão com o servidor agora. Confira a internet e tente de novo.'); x.demora = true; throw x; });
  }
  // uma conexão só, mesmo quando várias partes da página pedem ao mesmo tempo (lista, suporte, indicação)
  var clientePromessa = null;
  function sb() {
    if (cliente) return Promise.resolve(cliente);
    if (clientePromessa) return clientePromessa;
    return (clientePromessa = comPrazo(carregar(raiz + 'app/config.js').then(function () { return carregar(raiz + 'demos/sistemas/base/supabase.js'); }), 20000).then(function () {
      var c = window.NEXO_NUVEM;
      cliente = window.supabase.createClient(c.url, c.chave, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: CHAVE } });
      cliente.auth.onAuthStateChange(function () { marcarMenu(); });
      return cliente;
    }).catch(function (e) { clientePromessa = null; throw e; }));
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]; }); }
  function reais(n) { return 'R$ ' + Number(n).toLocaleString('pt-BR', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); }
  // Auditor de Margem, Piso Pro e Radar RJ não têm /app/<nome>/: abrem na página do próprio produto (09/12/2026)
  var FORA_APP = { 'auditor-margem': 'auditor-margem/', 'piso-pro': 'piso-frete-antt/pro/', 'radar-rj': 'radar-recuperacao-judicial/painel.html' };
  function foraApp(app) { return Object.prototype.hasOwnProperty.call(FORA_APP, app); }
  function urlApp(app) { return raiz + (foraApp(app) ? FORA_APP[app] : 'app/' + encodeURIComponent(app) + '/'); }

  // ------------------------------------------------ menu: "Entrar" ou "Minha conta"
  function marcarMenu() {
    var nav = document.querySelector('.nav-links'); if (!nav) return;
    var a = nav.querySelector('.nav-conta');
    if (!a) { a = document.createElement('a'); a.className = 'nav-conta'; a.href = raiz + 'conta'; var cta = nav.querySelector('.btn'); nav.insertBefore(a, cta || null); }
    var s = sessaoGuardada();
    a.textContent = s ? 'Minha conta' : 'Entrar';
    a.title = s ? s.user.email : 'Entrar ou criar conta';
  }

  // ------------------------------------------------ janela de entrar / criar conta
  var dlg = null;
  // senha que já apareceu em vazamentos (Have I Been Pwned): só os 5 primeiros caracteres do SHA-1 saem do aparelho; se o serviço falhar, deixa passar
  var SENHA_VAZADA = 'Essa senha já apareceu em vazamentos de dados na internet e é fácil de adivinhar. Escolha outra.';
  function senhaVazada(senha) {
    if (!window.crypto || !crypto.subtle || !window.fetch) return Promise.resolve(false);
    return crypto.subtle.digest('SHA-1', new TextEncoder().encode(senha)).then(function (buf) {
      var h = Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('').toUpperCase();
      return fetch('https://api.pwnedpasswords.com/range/' + h.slice(0, 5), { headers: { 'Add-Padding': 'true' } }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) {
        return t.split('\n').some(function (l) { var x = l.trim().split(':'); return x[0] === h.slice(5) && Number(x[1]) > 0; });
      });
    }).catch(function () { return false; });
  }
  function janela(html) {
    if (!dlg) {
      dlg = document.createElement('dialog'); dlg.className = 'conta-dlg'; dlg.setAttribute('aria-labelledby', 'conta-t');
      document.body.appendChild(dlg);
      dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
    }
    dlg.innerHTML = '<div class="conta-caixa"><button class="conta-x" type="button" aria-label="Fechar">×</button>' + html + '</div>';
    dlg.querySelector('.conta-x').onclick = function () { dlg.close(); };
    if (!dlg.open) dlg.showModal();
    var i = dlg.querySelector('input'); if (i) i.focus();
    return dlg;
  }
  var erroAuth = function (e) {
    var m = String((e && e.message) || e || '');
    if (/invalid login/i.test(m)) return 'E-mail ou senha incorretos.';
    if (/email not confirmed/i.test(m)) return 'Confirme o seu e-mail pelo link que enviamos antes de entrar.';
    if (/already registered|already been registered/i.test(m)) return 'Já existe uma conta com esse e-mail. Use "Já tenho conta" para entrar ou recuperar a senha.';
    if (/password/i.test(m)) return 'A senha precisa ter pelo menos 8 caracteres.';
    if (/rate limit|too many/i.test(m)) return 'Muitas tentativas seguidas. Espere um minuto e tente de novo.';
    if (e && e.demora) return m;
    if (/failed to fetch|networkerror|load failed|network request failed|fetch failed|timeout|AuthRetryableFetchError|50[234]/i.test(m + ' ' + ((e && e.name) || ''))) return 'O servidor está demorando para responder (muita gente ao mesmo tempo ou instabilidade). Tente de novo em alguns minutos.';
    return m || 'Algo deu errado. Tente de novo.';
  };
  // ------------------------------------------------ entrar com o Google (aparece só quando o Google está ligado no Supabase)
  var googleOk = null;
  function googleLigado() {
    if (googleOk) return googleOk;
    // a resposta fica guardada 12 h neste navegador: quem volta à tela de login não pergunta de novo ao servidor
    var GK = 'br-google-ligado', guardado = null;
    try { guardado = JSON.parse(localStorage.getItem(GK) || 'null'); } catch (e) { guardado = null; }
    if (guardado && Date.now() - guardado.t < 432e5) return (googleOk = Promise.resolve(!!guardado.ok));
    googleOk = sb().then(function () { var c = window.NEXO_NUVEM; return buscar(c.url + '/auth/v1/settings', { headers: { apikey: c.chave } }, 8000); })
      .then(function (r) { return r.json(); }).then(function (j) {
        var ok = !!(j.external && j.external.google);
        try { localStorage.setItem(GK, JSON.stringify({ ok: ok, t: Date.now() })); } catch (e) { /* sem armazenamento */ }
        return ok;
      }).catch(function () { googleOk = null; return false; });
    return googleOk;
  }
  function entrarGoogle(bt, erro) {
    bt.disabled = true; erro.textContent = ''; try { window.brMedir && window.brMedir('google'); } catch (x) { /* ok */ } 
    try { localStorage.setItem('nexo-volta', location.href); } catch (x) { /* ok */ }
    sb().then(function (c) { return c.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + '/app/', queryParams: { prompt: 'select_account' } } }); })
      .then(function (r) { if (r.error) throw r.error; }).catch(function (x) { erro.textContent = erroAuth(x); bt.disabled = false; });
  }
  var G = '<svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';

  function telaLogin(modo, motivo, resolver) {
    var t = { entrar: ['Entrar', 'Acesse a sua conta da Blue Rose.'], criar: ['Criar conta', 'Leva menos de um minuto.'], esqueci: ['Recuperar a senha', 'Enviamos um link para criar uma senha nova.'] }[modo];
    var doTeste = modo === 'criar' && /teste grátis/.test(motivo || ''); if (doTeste) t = ['Comece o seu teste grátis', t[1]];
    var d = janela('<span class="eyebrow">Sua conta</span><h3 id="conta-t">' + t[0] + '</h3>' + (motivo ? '<p class="conta-motivo">' + esc(motivo) + '</p>' : '<p class="conta-sub">' + t[1] + '</p>') +
      (modo !== 'esqueci' ? '<div class="conta-google" hidden><button type="button" class="btn conta-g">' + G + 'Continuar com o Google</button><p class="conta-ou"><span>ou com e-mail e senha</span></p></div>' : '') +
      '<form class="conta-form" novalidate>' + (modo === 'criar' ? '<label>Seu nome<input name="nome" autocomplete="name" required></label>' : '') +
      '<label>E-mail<input name="email" type="email" autocomplete="email" required></label>' +
      (modo !== 'esqueci' ? '<label>' + (modo === 'criar' ? 'Crie uma senha (8 letras ou números, no mínimo)' : 'Senha') + '<input name="senha" type="password" minlength="8" autocomplete="' + (modo === 'criar' ? 'new-password' : 'current-password') + '" required></label>' : '') +
      '<p class="conta-erro" role="alert"></p><button class="btn btn-primary" type="submit">' + (doTeste ? 'Criar conta e começar' : modo === 'criar' ? 'Criar conta' : modo === 'entrar' ? 'Entrar' : 'Enviar link') + '</button></form>' +
      '<p class="conta-links">' + (modo === 'entrar' ? '<a href="#" data-m="criar">Criar conta</a> · <a href="#" data-m="esqueci">Esqueci a senha</a>' : '<a href="#" data-m="entrar">Já tenho conta</a>') + '</p>');
    d.querySelectorAll('[data-m]').forEach(function (a) { a.onclick = function (e) { e.preventDefault(); telaLogin(a.getAttribute('data-m'), motivo, resolver); }; });
    var f = d.querySelector('form'), erro = d.querySelector('.conta-erro'), bt = f.querySelector('button');
    var gb = d.querySelector('.conta-google');
    if (gb) googleLigado().then(function (ok) { if (!ok) return; gb.hidden = false; gb.querySelector('button').onclick = function () { entrarGoogle(this, erro); }; });
    f.onsubmit = function (e) {
      e.preventDefault(); if (!f.reportValidity()) return;
      var v = { nome: f.nome && f.nome.value.trim(), email: f.email.value.trim(), senha: f.senha && f.senha.value };
      bt.disabled = true; erro.textContent = '';
      try { localStorage.setItem('nexo-volta', location.href); } catch (x) { /* ok */ }
      comPrazo(sb().then(function (c) {
        if (modo === 'entrar') return c.auth.signInWithPassword({ email: v.email, password: v.senha }).then(function (r) { if (r.error) throw r.error; marcarMenu(); dlg.close(); resolver(r.data.session); });
        if (modo === 'esqueci') return c.auth.resetPasswordForEmail(v.email, { redirectTo: location.origin + '/app/' }).then(function (r) { if (r.error) throw r.error; janela('<h3 id="conta-t">Confira o seu e-mail</h3><p class="conta-sub">Se existir uma conta com ' + esc(v.email) + ', o link para criar uma senha nova chega em instantes.</p>'); });
        return senhaVazada(v.senha).then(function (vazou) {
          if (vazou) { var e = new Error(SENHA_VAZADA); e.vazada = true; throw e; }
          return c.auth.signUp({ email: v.email, password: v.senha, options: { data: { nome: v.nome }, emailRedirectTo: location.origin + '/app/' } }).then(function (r) {
          if (r.error) throw r.error;
          // e-mail já cadastrado: com a confirmação ligada, o servidor não dá erro e devolve um usuário sem identidades (06/12)
          if (r.data.user && r.data.user.identities && r.data.user.identities.length === 0) { var ja = new Error('already registered'); throw ja; }
          passo('conta-2-criou');
          try { window.brMedir && window.brMedir('conta'); } catch (x) { /* ok */ } 
          if (r.data.session) { marcarMenu(); dlg.close(); return resolver(r.data.session); }
          janela('<span class="eyebrow">Quase lá</span><h3 id="conta-t">Confirme o seu e-mail</h3><p class="conta-sub">Enviamos um link para <b>' + esc(v.email) + '</b>. Abra o link <b>neste mesmo aparelho</b> e você volta para cá, já com a conta ativa' + (localStorage.getItem('br-teste-pendente') ? ' e o teste continua de onde parou' : '') + '.</p><p class="conta-sub">Não chegou? Veja a caixa de spam ou promoções.</p><p class="conta-sub"><button type="button" class="btn btn-ghost" data-reenviar>Reenviar o link</button></p>');
          var rb = document.querySelector('[data-reenviar]');
          if (rb) rb.onclick = function () {
            rb.disabled = true; rb.textContent = 'Enviando…';
            c.auth.resend({ type: 'signup', email: v.email, options: { emailRedirectTo: location.origin + '/app/' } }).then(function (x) {
              rb.textContent = x.error ? erroAuth(x.error) : 'Link reenviado. Confira o e-mail.';
              if (x.error) rb.disabled = false;
            }).catch(function (x) { rb.textContent = erroAuth(x); rb.disabled = false; });
          };
          });
        });
      }), 30000).catch(function (x) { erro.textContent = erroAuth(x); bt.disabled = false; });
    };
  }
  // programa de indicação: quem chegou por um link de indicação fica ligado a quem indicou (uma vez por conta)
  function registrarIndicacao(s) {
    try {
      var m = document.cookie.match(/(?:^|; )br_indica=([A-Z0-9]{6,16})/), chave = 'nexo-indicacao-' + s.user.id;
      if (!m || localStorage.getItem(chave) != null) return s;
      sb().then(function (c) { return c.rpc('nexo_registrar_indicacao', { p_codigo: m[1] }); }).then(function (r) { if (r && r.data && r.data !== 'login') localStorage.setItem(chave, r.data); }).catch(function () {});
    } catch (e) { /* segue sem indicação */ }
    return s;
  }
  function exigirLogin(motivo) {
    return sb().then(function (c) { return c.auth.getSession(); }).then(function (r) {
      if (r.data.session) return registrarIndicacao(r.data.session);
      passo('conta-1-janela');
      return new Promise(function (ok) { telaLogin('criar', motivo || 'Para continuar, entre ou crie a sua conta. É grátis e leva menos de um minuto.', ok); }).then(registrarIndicacao);
    });
  }

  // ------------------------------------------------ pagamento (servidor cria o link no Mercado Pago)
  function chamar(corpo) {
    return sb().then(function (c) { return c.auth.getSession(); }).then(function (r) {
      return buscar(FUNC, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (r.data.session ? r.data.session.access_token : '') }, body: JSON.stringify(corpo) }, 25000);
    }).then(function (r) { return r.json().catch(function () { return { erro: r.status >= 500 || r.status === 429 ? DEMORA : 'Erro ' + r.status }; }).then(function (j) { if (!r.ok) { var e = new Error(j.erro || 'Erro ' + r.status); e.dados = j; throw e; } return j; }); });
  }
  function pagar(produto, op) {
    op = op || {};
    return exigirLogin().then(function () { return chamar({ acao: 'iniciar', produto: produto, teste: !!op.teste, email_mp: op.emailMp || '' }); })
      .then(function (j) { passo(String(produto).replace(/^a-(sis-)?/, '') + '-3-pagamento'); location.href = j.link; return j; });
  }

  // ------------------------------------------------ Pix do Mercado Pago: QR Code na tela e liberação assim que o pagamento entra
  function pixDisponivel() { return /^pt-br/i.test(document.documentElement.lang || 'pt-BR'); } // fora do Brasil o pagamento é pelo PayPal
  var pixEspera = null;
  function pararPix() { if (pixEspera) { clearTimeout(pixEspera); pixEspera = null; } }
  function pix(produto, nome, troca) {
    pararPix();
    return exigirLogin('Para pagar por Pix, entre ou crie a sua conta.').then(function () {
      var d = janela('<span class="eyebrow">Pagamento por Pix</span><h3 id="conta-t">' + esc(nome) + '</h3><p class="conta-sub" role="status">Gerando o QR Code…</p>');
      return chamar({ acao: 'pix', produto: produto }).then(function (j) { mostrarPix(d, j, nome, troca); }).catch(function (x) {
        d.querySelector('.conta-sub').textContent = x.message || 'Não foi possível gerar o Pix agora. Tente de novo em alguns minutos.';
      });
    });
  }
  function mostrarPix(d, j, nome, troca) {
    var b64 = /^[A-Za-z0-9+/=]+$/.test(j.qr_base64 || '') ? j.qr_base64 : '';
    var hora = new Date(j.expira), val = isNaN(hora) ? '' : hora.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    janela('<span class="eyebrow">Pagamento por Pix</span><h3 id="conta-t">' + esc(nome) + '</h3>' +
      '<p class="conta-pix-valor">' + reais(j.valor) + '</p>' +
      (b64 ? '<img class="conta-pix-qr" width="220" height="220" alt="QR Code do Pix de ' + esc(reais(j.valor)) + '" src="data:image/png;base64,' + b64 + '">' : '') +
      '<p class="conta-pix-ajuda">Abra o app do seu banco, escolha Pix e leia o QR Code. No celular, copie o código abaixo e use o Pix copia e cola.</p>' +
      '<label class="conta-pix-cod">Pix copia e cola<textarea readonly rows="3" data-pix-cod>' + esc(j.qr_code) + '</textarea></label>' +
      '<button type="button" class="btn btn-primary conta-pix-copiar" data-pix-copiar>Copiar o código</button>' +
      '<p class="conta-pix-estado" role="status" data-pix-estado>Aguardando o pagamento…' + (val ? ' Este código vale até ' + esc(val) + '.' : '') + '</p>' +
      (troca ? '<p class="conta-pix-ajuda">Quando o Pix for confirmado, a cobrança no cartão deste sistema é cancelada e o novo período começa nesse dia.</p>' : '') +
      '<p class="conta-pix-ajuda">Sem cobrança automática: o acesso vale pelo período pago e você renova com um novo Pix em <a href="' + raiz + 'conta">Minha conta</a>.</p>');
    var campo = d.querySelector('[data-pix-cod]'), estado = d.querySelector('[data-pix-estado]'), bc = d.querySelector('[data-pix-copiar]');
    bc.onclick = function () {
      campo.select();
      var feito = function () { bc.textContent = 'Código copiado'; setTimeout(function () { bc.textContent = 'Copiar o código'; }, 2500); };
      if (navigator.clipboard) navigator.clipboard.writeText(j.qr_code).then(feito, function () { document.execCommand('copy'); feito(); });
      else { document.execCommand('copy'); feito(); }
    };
    var tentativas = 0;
    (function conferir() {
      pixEspera = setTimeout(function () {
        if (!d.open || tentativas++ > 360) return;
        chamar({ acao: 'pix_conferir', id: j.id }).then(function (r) {
          if (!d.open) return;
          if (r.status !== 'ativa' || String(r.pago_ate || '') === String(j.pago_ate || '')) return conferir();
          acessoCache = null;
          estado.className = 'conta-pix-estado ok';
          estado.innerHTML = 'Pagamento confirmado. Obrigado! <a href="' + esc(urlApp(r.app)) + '">Abrir o sistema</a>';
          d.dispatchEvent(new CustomEvent('pix-confirmado'));
        }).catch(conferir);
      }, 5000);
    })();
    d.addEventListener('close', pararPix, { once: true });
  }

  // ------------------------------------------------ teste grátis de 7 dias, com o cartão cadastrado no Mercado Pago
  // sistemas que a pessoa já pode abrir (teste valendo, assinatura, compra ou cortesia): lido uma vez por página
  var acessoCache = null;
  function hojeBR() { return new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10); }
  function acessos() {
    if (!acessoCache) acessoCache = chamar({ acao: 'status' }).then(function (j) {
      var h = hojeBR(), m = {};
      (j.assinaturas || []).forEach(function (a) {
        var fim = [a.teste_ate, a.pago_ate].filter(Boolean).sort().pop();
        if (a.app && (['ativa', 'paga'].indexOf(a.status) >= 0 || (a.status === 'teste' && a.teste_ate >= h) || (a.status === 'cancelada' && fim && fim >= h))) {
          m[a.app] = a.status === 'teste' ? 'teste' : 'assinado';
          if (a.sem_cartao && a.status === 'teste') { m[a.app + ':semcartao'] = true; return; } // teste sem cartão (Anshar): pode assinar qualquer plano, inclusive o mesmo
          m[a.app + ':' + a.produto] = true; // plano exato, para os sistemas de vários planos
          if (/-pro(-anual)?$/.test(a.produto || '')) m[a.app + ':pro'] = true; // plano Pro (Atria, desde 12/11/2026)
        }
      });
      return m;
    }).catch(function () { acessoCache = null; return {}; });
    return acessoCache;
  }
  function assinarDireto(app, emailMp, produto) { return chamar({ acao: 'iniciar', produto: produto || 'a-sis-' + app, email_mp: emailMp || '' }).then(function (j) { passo(app + '-3-pagamento'); location.href = j.link; }); }
  // a oferta de lançamento (50% nos 3 primeiros meses) foi encerrada em 17/10/2026
  function vagas() { return Promise.resolve(0); }
  // produto: plano diferente do básico do sistema (data-produto, ex.: a-sis-atria-pro). Quem já tem o Básico pode mudar para o Pro.
  // sistemas com vários planos (18/12/2026): quem já tem um plano pode mudar para outro pela página do sistema
  function variosPlanos(app) { return app === 'anshar'; }
  // 24/12/2026: no Anshar o teste é de 30 dias e não pede cartão (função ans_teste_comecar no banco). Nada é cobrado sozinho no fim.
  function semCartao(app) { return app === 'anshar'; }
  function comecarSemCartao(produto) {
    return sb().then(function (c) { return comPrazo(Promise.resolve(c.rpc('ans_teste_comecar', { p_produto: produto })), 25000); }).then(function (r) {
      if (!r.error) return r.data;
      var conhecido = r.error.code === 'P0001' || r.error.code === '28000'; // mensagens escritas por nós no banco; o resto é falha técnica
      var e = new Error(conhecido ? r.error.message : 'Não deu para começar o teste agora. Tente de novo em alguns minutos.');
      e.dados = { sem_teste: r.error.hint === 'sem_teste' }; throw e;
    });
  }
  function teste(app, nome, mensal, direto, produto) {
    passo(app + '-1-clicou-' + (direto ? 'assinar' : 'testar'));
    var pro = /-pro(-anual)?$/.test(produto || ''), anual = /-anual$/.test(produto || '');
    // guarda o pedido: quem confirma o e-mail ou entra com o Google volta para esta página e o teste abre sozinho (06/12/2026)
    try { localStorage.setItem('br-teste-pendente', JSON.stringify({ app: app, nome: nome, mensal: mensal, direto: !!direto, produto: produto || '', t: Date.now() })); } catch (x) { /* ok */ }
    return exigirLogin((direto ? 'Para assinar o ' : 'Para começar o teste grátis do ') + nome + ', entre ou crie a sua conta.' + (direto ? '' : semCartao(app) ? ' O teste não pede cartão.' : !mensal ? '' : ' No passo seguinte você cadastra o cartão no Mercado Pago: nada é cobrado nos 7 dias e, se não cancelar, a assinatura de ' + reais(mensal) + '/mês começa no 8º dia.')).then(function (s) {
      try { localStorage.removeItem('br-teste-pendente'); } catch (x) { /* ok */ }
      return Promise.all([s, acessos(), vagas()]);
    }).then(function (sm) {
      var s = sm[0], n = sm[2];
      // os produtos com página própria conferem o acesso no banco antes de chamar esta janela: aqui nunca redirecionam (Pix vencido ainda aparece como 'ativa')
      var muda = variosPlanos(app) && !!sm[1][app] && !sm[1][app + ':' + produto];
      var testando = !!sm[1][app + ':semcartao'];
      if (testando && !direto) { location.href = urlApp(app); return; }
      if (testando) muda = false; // ainda não paga nada: é a primeira assinatura, não uma troca
      if (muda) direto = true; // quem já usa não tem outro teste: muda de plano na hora
      if (variosPlanos(app) ? sm[1][app] && !muda && !testando : sm[1][app] && !anual && !foraApp(app) && (!pro || sm[1][app + ':pro'])) { location.href = urlApp(app); return; }
      var metade = Math.round(mensal * 50) / 100;
      var oferta = n > 0 ? '<li class="conta-oferta"><b>Oferta de lançamento:</b> ' + reais(metade) + '/mês nos 3 primeiros meses, depois ' + reais(mensal) + '/mês. Restam ' + n + (n === 1 ? ' vaga' : ' vagas') + '.</li>' : '';
      var d = janela('<span class="eyebrow">' + (direto ? (muda ? 'Mudar de plano' : pro && sm[1][app] ? 'Mudar para o Pro' : 'Assinatura') : 'Teste grátis de ' + (semCartao(app) ? 30 : 7) + ' dias') + '</span><h3 id="conta-t">' + esc(nome) + '</h3>' + (direto ?
        '<ul class="conta-lista">' + oferta + '<li>Assinatura de <b>' + (anual ? reais(mensal) + '/ano</b> no cartão, cobrada uma vez por ano, pelo Mercado Pago. Se você já tem o plano mensal, ele é cancelado quando o anual começa.' : reais(n > 0 ? metade : mensal) + '/mês</b> no cartão, pelo Mercado Pago. Sem fidelidade.') + '</li>' + (testando ? '<li>O período pago conta de hoje. Se preferir, use o teste até o último dia e assine depois: tudo o que você cadastrou continua.</li>' : '') + (muda ? '<li>O plano novo começa no pagamento e o atual é encerrado, sem cobrança em dobro. Os dias que faltavam do plano atual não viram desconto. Tudo o que você cadastrou continua.</li>' : '') + '<li>O sistema fica liberado assim que o pagamento é confirmado.</li><li>Cancele quando quiser em <a href="' + raiz + 'conta">Minha conta</a>.</li></ul>' :
        semCartao(app) ? '<ul class="conta-lista"><li>Use com os dados da sua empresa por <b>30 dias grátis</b>, sem cadastrar cartão.</li><li>No fim, você escolhe um plano, no Pix ou no cartão, ou para de usar. <b>Nada é cobrado sozinho.</b></li><li>Se parar, os seus dados ficam guardados por 90 dias. Para continuar neste plano, são ' + reais(mensal) + '/mês.</li><li>Um teste grátis por pessoa, para quem nunca assinou este sistema.</li></ul>' :
        '<ul class="conta-lista"><li>Use com os dados da sua empresa por <b>7 dias grátis</b>.</li><li>Para começar, <b>cadastre o cartão no Mercado Pago</b>. Nada é cobrado antes do 8º dia.</li><li>Se não cancelar, a assinatura de ' + reais(mensal) + '/mês começa no 8º dia, com tudo o que você cadastrou. Cancele quando quiser em <a href="' + raiz + 'conta">Minha conta</a>: cancelando no teste, nada é cobrado.</li><li>Avisamos por e-mail 2 dias antes do fim do teste.</li><li>Um teste grátis por pessoa, para quem nunca assinou este sistema.</li></ul>') +
        '<form class="conta-form" novalidate>' + (direto || !semCartao(app) ? '<label>E-mail da sua conta do Mercado Pago<input name="mp" type="email" value="' + esc(s.user.email) + '" required><small>' + (direto ? 'A assinatura fica na conta do Mercado Pago com este e-mail.' : 'O cartão do teste fica na conta do Mercado Pago com este e-mail. Não tem conta lá? Ela é criada na hora, de graça, no próximo passo.') + '</small></label>' : '') +
        '<label class="conta-aceite"><input type="checkbox" name="ok" required> <span>Tenho 18 anos ou mais. Li e aceito os <a href="' + raiz + 'termos" target="_blank" rel="noopener">Termos de Serviço</a>' + (direto ? (anual ? ' e, no cartão, a cobrança anual' : ' e, no cartão, a cobrança mensal') : semCartao(app) ? '' : ' e a cobrança mensal depois dos 7 dias, se eu não cancelar') + '.</span></label>' +
        '<p class="conta-erro" role="alert"></p><button class="btn btn-primary" type="submit">' + (direto ? 'Assinar agora' : 'Começar o teste grátis') + '</button>' +
        (direto ? (pixDisponivel() ? '<button type="button" class="btn btn-ghost" data-pix>Pagar com Pix</button><small class="conta-pix-nota">No Pix não há cobrança automática: o acesso vale pelo período pago e você renova com um novo Pix.</small>' : '') : '<button type="button" class="conta-link conta-direto" data-direto>' + (pixDisponivel() ? 'Prefiro assinar agora, no cartão ou no Pix' : 'Prefiro assinar agora') + '</button>') + '</form>');
      var f = d.querySelector('form'), erro = d.querySelector('.conta-erro'), bt = f.querySelector('button');
      f.onsubmit = function (e) {
        e.preventDefault(); if (!f.reportValidity()) return;
        bt.disabled = true; bt.textContent = direto || !semCartao(app) ? 'Abrindo o Mercado Pago…' : 'Preparando o seu teste…'; erro.textContent = '';
        (!direto && semCartao(app) ? comecarSemCartao(produto).then(function () { acessoCache = null; passo(app + '-3-teste-comecou'); try { window.brPixel && window.brPixel('StartTrial', { content_name: nome, value: mensal, currency: 'BRL' }); } catch (x) { /* ok */ } setTimeout(function () { location.href = urlApp(app); }, window.fbq ? 400 : 0); })
          : direto ? assinarDireto(app, f.mp.value.trim(), produto)
          : chamar({ acao: 'iniciar', produto: produto || 'a-sis-' + app, teste: true, email_mp: f.mp.value.trim() }).then(function (j) { passo(app + '-3-teste-cartao'); try { window.brMedir && window.brMedir('cartao'); } catch (x) { /* ok */ } try { window.brPixel && window.brPixel('StartTrial', { content_name: nome, value: mensal, currency: 'BRL', predicted_ltv: mensal * 6 }); } catch (x) { /* ok */ } setTimeout(function () { location.href = j.link; }, window.fbq ? 400 : 0); })
        ).catch(function (x) {
          bt.disabled = false; bt.textContent = direto ? 'Assinar agora' : 'Começar o teste grátis';
          if (x.dados && x.dados.sem_teste) {
            erro.innerHTML = esc(x.message) + ' <a href="#" data-assinar>Assinar agora</a>';
            erro.querySelector('[data-assinar]').onclick = function (ev) { ev.preventDefault(); d.close ? d.close() : null; teste(app, nome, mensal, true, produto); };
          } else erro.textContent = x.message;
        });
      };
      var bp = f.querySelector('[data-pix]');
      if (bp) bp.onclick = function () {
        erro.textContent = '';
        if (!f.ok.checked) { erro.textContent = 'Marque a caixa de aceite dos Termos para continuar.'; f.ok.focus(); return; }
        pix(produto || 'a-sis-' + app, nome, false);
      };
      var bd = f.querySelector('[data-direto]');
      if (bd) bd.onclick = function () { if (d.close) d.close(); teste(app, nome, mensal, true, produto); };
    });
  }

  // botões "Pague aqui" (data-assinar-app) vão à assinatura; "Testar 7 dias grátis" (data-teste) abre o teste grátis com cartão (19/11/2026)
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-teste],[data-assinar-app]'); if (!b) return;
    e.preventDefault();
    var ehTeste = !b.hasAttribute('data-assinar-app');
    teste(b.getAttribute('data-assinar-app') || b.getAttribute('data-teste'), b.getAttribute('data-teste-nome') || 'sistema', Number(b.getAttribute('data-teste-mensal')) || 0, !ehTeste, b.getAttribute('data-produto') || '');
  });

  // páginas dos sistemas: quem já tem o sistema vê "Abrir o sistema" no lugar do "Pague aqui"; o "Testar 7 dias grátis" some
  function ajustarBotoes() {
    var bts = [].slice.call(document.querySelectorAll('a.btn[data-assinar-app], a.btn[data-teste], button[data-teste]')); if (!bts.length) return;
    if (!sessaoGuardada()) return;
    acessos().then(function (m) {
      bts.forEach(function (b) {
        var app = b.getAttribute('data-assinar-app') || b.getAttribute('data-teste'); if (!m[app]) return;
        if (m[app + ':semcartao'] && b.hasAttribute('data-assinar-app')) return; // em teste sem cartão: os botões de assinar continuam
        if (variosPlanos(app) && b.hasAttribute('data-assinar-app') && !m[app + ':' + b.getAttribute('data-produto')]) { if (!/-anual$/.test(b.getAttribute('data-produto') || '')) b.textContent = 'Mudar para este'; return; }
        if (!b.hasAttribute('data-assinar-app') && (b.tagName === 'BUTTON' || document.querySelector('[data-assinar-app="' + app + '"]'))) { (b.closest('.pl-teste') || b).style.display = 'none'; return; }
        b.removeAttribute('data-assinar-app'); b.removeAttribute('data-teste'); b.href = urlApp(app); b.textContent = 'Abrir o sistema';
        var cta = b.closest('.np-cta'); if (!cta) return;
        var sec = cta.closest('.np-final'), h = sec && sec.querySelector('h2');
        if (h) h.textContent = m[app] === 'teste' ? 'O seu teste está valendo.' : 'O seu sistema está pronto.';
      });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ajustarBotoes); else ajustarBotoes();

  // volta do e-mail de confirmação ou do Google: se havia um teste pedido nesta página nas últimas 24 h, abre de novo
  function retomarTeste() {
    var p = null; try { p = JSON.parse(localStorage.getItem('br-teste-pendente') || 'null'); } catch (x) { p = null; }
    if (!p || !p.app || Date.now() - p.t > 864e5) { try { localStorage.removeItem('br-teste-pendente'); } catch (x) { /* ok */ } return; }
    if (!sessaoGuardada() || !document.querySelector('[data-teste="' + p.app + '"],[data-assinar-app="' + p.app + '"]')) return;
    try { localStorage.removeItem('br-teste-pendente'); } catch (x) { /* ok */ }
    teste(p.app, p.nome || 'sistema', Number(p.mensal) || 0, !!p.direto, p.produto || '');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(retomarTeste, 400); }); else setTimeout(retomarTeste, 400);
  // link vindo da demonstração (pagina#testar): abre o cadastro do teste desta página
  function testarPeloLink() {
    if (location.hash !== '#testar') return;
    var b = document.querySelector('button[data-teste]'); if (!b) return;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (x) { /* ok */ }
    b.click();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(testarPeloLink, 600); }); else setTimeout(testarPeloLink, 600);

  // programa de afiliados: conta a visita do link, uma vez por sessão (só um número, sem guardar quem clicou)
  try {
    var pIndica = new URLSearchParams(location.search), codIndica = pIndica.get('indica') || pIndica.get('ref');
    if (codIndica && /^[A-Za-z0-9]{8}$/.test(codIndica) && !sessionStorage.getItem('br-visita-' + codIndica)) {
      sessionStorage.setItem('br-visita-' + codIndica, '1');
      // direto no banco, sem baixar a biblioteca do Supabase (link mandado para muita gente ao mesmo tempo não pesa a página)
      var CHAVE_PUB = 'sb_publishable_nrMgwLCtiojWE-yWMeZK7g_iinpfY_5', BANCO = FUNC.split('/functions/')[0];
      buscar(BANCO + '/rest/v1/rpc/nexo_afiliado_clique', { method: 'POST', keepalive: true, credentials: 'omit', headers: { apikey: CHAVE_PUB, Authorization: 'Bearer ' + CHAVE_PUB, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_codigo: codIndica }) }, 10000).catch(function () {});
    }
  } catch (e) { /* segue sem contar */ }

  window.BR_CONTA = { sb: sb, exigirLogin: exigirLogin, pagar: pagar, teste: teste, pix: pix, pixDisponivel: pixDisponivel, chamar: chamar, sessao: sessaoGuardada, janela: janela, esc: esc, reais: reais };
  marcarMenu();
})();
