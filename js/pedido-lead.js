/*
 * Formulário de pedido das páginas de serviço (crediário, fiado, lista de espera do ReportPDF).
 * Grava na mesma tabela leads_site do formulário de contato da home, com a mesma chave pública
 * (js/leads-config.js). Fora do site oficial o endereço é desligado: valida, mas não grava nada.
 * Marcação: <form data-pedido="nome-do-pedido"> com campos nome, whatsapp, email, mensagem, aceite.
 */
(function () {
  var form = document.querySelector('[data-pedido]');
  if (!form) return;
  var EN = (document.documentElement.lang || '').indexOf('en') === 0;
  var M = EN ? {
    nome: 'Enter your name.', contato: 'Enter an email address or a phone number.', email: 'Check the email address.',
    wa: 'Check the phone number (with country and area code).', aceite: 'Please confirm you agree to the Privacy Policy.',
    enviando: 'Sending…', ok: 'Done. You are on the list. We will email you when there is news.',
    falhou: 'Could not send right now. Please email us using the link below.'
  } : {
    nome: 'Diga seu nome.', contato: 'Informe um WhatsApp ou um e-mail para a gente responder.', email: 'Confira o e-mail.',
    wa: 'Confira o WhatsApp (com DDD).', aceite: 'Confirme que concorda com a Política de Privacidade e os Termos.',
    enviando: 'Enviando…', ok: 'Recebido! Seu pedido já está com a gente. Você recebe a resposta, com o link de pagamento quando for o caso, em até 24 h úteis.',
    falhou: 'Não deu para enviar agora. Tente de novo daqui a pouco ou use o WhatsApp logo abaixo.'
  };
  var VERSAO_TERMOS = '2026-10-14';
  var LEADS = window.BR_LEADS && window.BR_LEADS.url && window.BR_LEADS.chave ? window.BR_LEADS : null;
  var status = form.querySelector('[data-status]');
  var botao = form.querySelector('button[type="submit"]');
  var val = function (n) { var d = new FormData(form).get(n); return String(d || '').trim(); };
  var erro = function (n, t) {
    var c = form.querySelector('[data-campo="' + n + '"]'); if (!c) return !t;
    var e = c.querySelector('.erro');
    if (t) { c.setAttribute('data-invalido', ''); e.textContent = t; } else { c.removeAttribute('data-invalido'); e.textContent = ''; }
    return !t;
  };
  var validar = function () {
    var email = val('email'), dig = val('whatsapp').replace(/\D/g, '');
    var ok1 = erro('nome', val('nome').length < 2 ? M.nome : '');
    var ok2 = erro('whatsapp', dig && (dig.length < 10 || dig.length > 15) ? M.wa : '');
    var ok3 = erro('email', email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? M.email : '');
    var ok4 = true;
    if (ok2 && ok3 && !dig && !email) { ok4 = erro('email', M.contato); }
    var ac = form.querySelector('[name="aceite"]');
    var ok5 = !ac || erro('aceite', ac.checked ? '' : M.aceite);
    var ordem = [['nome', ok1], ['whatsapp', ok2], ['email', ok3 && ok4], ['aceite', ok5]];
    for (var i = 0; i < ordem.length; i++) if (!ordem[i][1]) { form.querySelector('[name="' + ordem[i][0] + '"]').focus(); break; }
    return ok1 && ok2 && ok3 && ok4 && ok5;
  };
  form.querySelectorAll('input, textarea, select').forEach(function (el) {
    el.addEventListener(el.type === 'checkbox' || el.tagName === 'SELECT' ? 'change' : 'input', function () {
      var c = el.closest('[data-campo]'); if (c && c.hasAttribute('data-invalido')) erro(c.dataset.campo, '');
    });
  });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (val('site_empresa')) return;
    if (!validar()) return;
    var pacote = val('pacote');
    var partes = [
      'Pedido: ' + (form.getAttribute('data-pedido-texto') || form.getAttribute('data-pedido')) + (pacote ? ' — ' + pacote : ''),
      val('email') ? 'E-mail: ' + val('email') : '',
      val('mensagem') ? 'Recado: ' + val('mensagem') : ''
    ].filter(Boolean).join('\n');
    botao.disabled = true; status.textContent = M.enviando;
    var ctl = window.AbortController ? new AbortController() : null;
    if (ctl) setTimeout(function () { ctl.abort(); }, 15000);
    fetch(LEADS.url.replace(/\/$/, '') + '/rest/v1/leads_site', {
      method: 'POST', signal: ctl ? ctl.signal : undefined,
      headers: { apikey: LEADS.chave, Authorization: 'Bearer ' + LEADS.chave, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({
        nome: val('nome').slice(0, 120), negocio: val('negocio').slice(0, 160) || null,
        whatsapp: val('whatsapp').slice(0, 30) || null, interesses: pacote ? [pacote.slice(0, 80)] : [],
        mensagem: partes.slice(0, 2000), origem: ('pedido-' + form.getAttribute('data-pedido')).toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 60),
        pagina: location.pathname.slice(0, 200), idioma: EN ? 'en' : 'pt-BR',
        aceite_termos: true, versao_termos: VERSAO_TERMOS
      })
    }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); status.textContent = M.ok; form.reset(); })
      .catch(function () { status.textContent = M.falhou; })
      .then(function () { botao.disabled = false; });
  });
})();
