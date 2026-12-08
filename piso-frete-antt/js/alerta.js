/* Cadastro do aviso "quando a ANTT publicar novo piso". Tabela frete_antt_leads: so INSERT, chave publica (anon).
 * Consentimento explicito (caixa desmarcada por padrao); confirmacao por e-mail (double opt-in) e link de descadastro em todo envio. */
(function () {
  'use strict';
  var BASE = 'https://yihnfzwtkqdfnwziutqa.supabase.co/rest/v1/';
  var CHAVE = 'sb_publishable_nrMgwLCtiojWE-yWMeZK7g_iinpfY_5'; // chave publica (anon)
  var form = document.getElementById('form-lead');
  if (!form) return;
  var st = document.getElementById('lead-st');
  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var f = ev.target, email = f.email.value.trim();
    st.className = 'pf-lead-st';
    if (f.site.value) { st.className = 'pf-lead-st ok'; st.textContent = 'Pronto.'; return; } // campo-isca preenchido por robo
    if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email) || email.length < 6 || email.length > 120) { st.className = 'pf-lead-st erro'; st.textContent = 'Confira o e-mail.'; return; }
    if (!f.alerta.checked) { st.className = 'pf-lead-st erro'; st.textContent = 'Marque a caixa para autorizar o aviso por e-mail.'; return; }
    var corpo = { email: email, quer_alerta: true, interesse: f.interesse ? (f.interesse.value || null) : null, origem: 'frete-antt' };
    var b = f.querySelector('button'); b.disabled = true; st.textContent = 'Enviando…';
    fetch(BASE + 'frete_antt_leads', {
      method: 'POST',
      headers: { apikey: CHAVE, Authorization: 'Bearer ' + CHAVE, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify(corpo)
    }).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      st.className = 'pf-lead-st ok'; st.textContent = 'Anotado. Você vai receber um e-mail pedindo para confirmar o aviso; sem a confirmação, nada é enviado.'; f.reset();
    }).catch(function () { st.className = 'pf-lead-st erro'; st.textContent = 'Não consegui registrar agora. Tente de novo em instantes.'; })
      .then(function () { b.disabled = false; });
  });
})();
