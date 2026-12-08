/* Confirma (double opt-in) ou cancela o aviso de piso novo. Exige clique, para scanners de e-mail nao confirmarem sozinhos. */
(function () {
  'use strict';
  var BASE = 'https://yihnfzwtkqdfnwziutqa.supabase.co/rest/v1/rpc/';
  var CHAVE = 'sb_publishable_nrMgwLCtiojWE-yWMeZK7g_iinpfY_5'; // chave publica (anon)
  var q = new URLSearchParams(location.search), a = q.get('a'), t = q.get('t') || '';
  var $ = function (id) { return document.getElementById(id); };
  var ok = /^[0-9a-f-]{36}$/i.test(t) && (a === 'confirmar' || a === 'sair');
  var btn = $('acao'), st = $('status');
  if (!ok) { $('texto').textContent = 'Link inválido ou incompleto. Use o link do e-mail que você recebeu.'; return; }
  var conf = a === 'confirmar';
  $('titulo').textContent = conf ? 'Confirmar aviso de novo piso' : 'Sair da lista de avisos';
  $('texto').textContent = conf ? 'Clique para confirmar que você quer receber um e-mail quando a ANTT publicar novo piso mínimo de frete.' : 'Clique para parar de receber avisos de novo piso mínimo de frete.';
  btn.textContent = conf ? 'Confirmar meu e-mail' : 'Parar de receber'; btn.hidden = false;
  btn.addEventListener('click', function () {
    btn.disabled = true; st.className = 'pf-lead-st'; st.textContent = 'Enviando…';
    fetch(BASE + (conf ? 'frete_antt_confirmar' : 'frete_antt_descadastrar'), {
      method: 'POST',
      headers: { apikey: CHAVE, Authorization: 'Bearer ' + CHAVE, 'Content-Type': 'application/json' },
      body: JSON.stringify({ t: t })
    }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (v) {
      if (v === true) { st.className = 'pf-lead-st ok'; st.textContent = conf ? 'Confirmado. Você será avisado quando sair portaria nova.' : 'Pronto. Você não receberá mais avisos.'; btn.hidden = true; }
      else { st.className = 'pf-lead-st erro'; st.textContent = 'Link não encontrado ou expirado.'; btn.disabled = false; }
    }).catch(function () { st.className = 'pf-lead-st erro'; st.textContent = 'Não consegui agora. Tente de novo em instantes.'; btn.disabled = false; });
  });
})();
