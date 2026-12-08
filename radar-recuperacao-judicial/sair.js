(function () {
  'use strict';
  var BASE = 'https://yihnfzwtkqdfnwziutqa.supabase.co/rest/v1/';
  var CHAVE = 'sb_publishable_nrMgwLCtiojWE-yWMeZK7g_iinpfY_5'; // chave publica (anon)
  var $ = function (id) { return document.getElementById(id); };
  var token = (new URLSearchParams(location.search).get('t') || '').trim();
  var ok = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token);

  function msg(cls, txt) { var s = $('status'); s.className = 'status ' + cls; s.textContent = txt; }

  function confirmar() {
    var b = $('confirmar'); b.disabled = true; msg('', 'Processando…');
    fetch(BASE + 'rpc/radar_rj_descadastrar', {
      method: 'POST',
      headers: { apikey: CHAVE, Authorization: 'Bearer ' + CHAVE, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_token: token })
    })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) {
        b.hidden = true;
        $('texto').textContent = '';
        msg('ok', j === true ? 'Pronto. Você não vai mais receber e-mails do Radar RJ.' : 'Este link já foi usado ou não é mais válido. Nenhum e-mail novo será enviado.');
      })
      .catch(function () { b.disabled = false; msg('erro', 'Não consegui descadastrar agora. Tente de novo em instantes.'); });
  }

  if (!ok) { $('confirmar').hidden = true; $('texto').textContent = ''; msg('erro', 'Link inválido. Use o link de descadastro do e-mail.'); return; }
  $('confirmar').addEventListener('click', confirmar);
})();
