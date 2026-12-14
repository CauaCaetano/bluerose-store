// Formulário da Trutina: grava o pedido na fila do site (mesma tabela leads_site do formulário principal).
// Não envia arquivo: o cliente recebe um e-mail para mandar os papéis.
(function () {
  'use strict';
  var form = document.getElementById('tr-form');
  if (!form) return;
  var erro = document.getElementById('tr-erro'), status = document.getElementById('tr-status');
  var botao = form.querySelector('button[type="submit"]');
  var VERSAO_TERMOS = '2026-10-14';
  var v = function (n) { return String(new FormData(form).get(n) || '').trim(); };

  function origem() {
    try {
      var ck = document.cookie.match(/(?:^|; )br_origem=([^;]*)/);
      if (ck && window.brConsentimento && window.brConsentimento('marketing')) {
        var o = JSON.parse(decodeURIComponent(ck[1]));
        return ['campanha', o.s, o.m, o.c].filter(Boolean).join('-').toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 60);
      }
    } catch (e) { /* sem cookie de origem */ }
    return null;
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    erro.textContent = ''; status.textContent = '';
    if (v('site_empresa')) return; // armadilha para robôs
    var contato = v('contato'), temArroba = contato.indexOf('@') > 0 && /\.\w{2,}$/.test(contato);
    var digitos = contato.replace(/\D/g, '');
    var msg = '';
    if (v('nome').length < 2) msg = 'Diga seu nome.';
    else if (!temArroba && (digitos.length < 10 || digitos.length > 13)) msg = 'Informe um e-mail válido ou um WhatsApp com DDD.';
    else if (v('local').length < 2) msg = 'Diga a cidade ou o armazém onde entregou a safra.';
    else if (!form.elements.aceite.checked) msg = 'Confirme que concorda com a Política de Privacidade e os Termos.';
    if (msg) { erro.textContent = msg; return; }

    var L = window.BR_LEADS;
    if (!L || !L.url || !L.chave) { erro.textContent = 'Não foi possível enviar agora. Use o WhatsApp logo abaixo.'; return; }
    botao.disabled = true; status.textContent = 'Enviando…';
    var ctl = window.AbortController ? new AbortController() : null;
    if (ctl) setTimeout(function () { ctl.abort(); }, 15000);
    var corpo = {
      nome: v('nome').slice(0, 120),
      negocio: v('local').slice(0, 160),
      whatsapp: temArroba ? null : contato.slice(0, 30),
      interesses: ['Trutina'],
      mensagem: ('Pedido de conferência de safra (Trutina). ' + (temArroba ? 'E-mail: ' + contato + '. ' : '') + 'Cidade ou armazém: ' + v('local') + '. Mandar por e-mail o link ou as instruções para enviar os papéis.').slice(0, 2000),
      origem: origem(),
      pagina: location.pathname.slice(0, 200),
      idioma: 'pt-BR',
      aceite_termos: true,
      versao_termos: VERSAO_TERMOS
    };
    fetch(L.url.replace(/\/$/, '') + '/rest/v1/leads_site', {
      method: 'POST', signal: ctl ? ctl.signal : undefined,
      headers: { apikey: L.chave, Authorization: 'Bearer ' + L.chave, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify(corpo)
    }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); })
      .then(function () {
        status.textContent = temArroba
          ? 'Recebido. Você vai receber um e-mail para mandar os papéis.'
          : 'Recebido. Você vai receber uma mensagem para mandar os papéis.';
        form.reset();
      })
      .catch(function () { erro.textContent = 'Não consegui enviar agora. Tente de novo ou use o WhatsApp logo abaixo.'; status.textContent = ''; })
      .then(function () { botao.disabled = false; });
  });
})();
